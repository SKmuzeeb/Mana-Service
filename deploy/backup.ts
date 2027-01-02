// Copies one environment's whole database to this computer: node deploy/backup.ts <dev|qa|prod>
// The copy holds personal data. It stays in deploy/private, which git ignores. deploy/restore.ts turns it back into a database.
import { createWriteStream, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { envFrom, root, settings } from './settings.ts';

const KEEP = 14;
const pg = createRequire(join(root, 'server/package.json'))('pg');
const env = envFrom(process.argv[2]), s = settings(env), dir = join(root, 'deploy/private/backups');
mkdirSync(dir, { recursive: true });
const db = new pg.Client({ connectionString: s.DATABASE_URL, ...(s.DATABASE_CA ? { ssl: { ca: s.DATABASE_CA.replaceAll('\\n', '\n') } } : {}), connectionTimeoutMillis: 20_000 });
await db.connect();
// One moment in time for all tables, and no way to change anything.
await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
const tables = (await db.query(`SELECT quote_ident(relname) name FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace ORDER BY relname`)).rows.map((r: { name: string }) => r.name);
const count: Record<string, number> = {};
/**
 * The apps and photos are up to 20 MB each. The free database has little memory, and turning many of them into text at once
 * once made it run out, so they are read one by one in small pieces. The lines look the same as those of other tables.
 */
const PIECE = 1024 * 1024;
async function* files() {
  for (const f of (await db.query(`SELECT name, octet_length(data) bytes, (to_jsonb(x) - 'data')::text rest FROM (SELECT name, type, created_at FROM files) x JOIN (SELECT name, data FROM files) d USING (name) ORDER BY name`)).rows as { name: string; bytes: number; rest: string }[]) {
    yield `{"t":"files","r":{"data": "\\\\x`;
    let got = 0;
    for (let at = 1; at <= f.bytes; at += PIECE) {
      const piece: Buffer = (await db.query('SELECT substring(data FROM $2::int FOR $3::int) piece FROM files WHERE name = $1', [f.name, at, PIECE])).rows[0].piece;
      got += piece.length; yield piece.toString('hex');
    }
    if (got !== f.bytes) throw new Error(`${f.name}: ${got} bytes instead of ${f.bytes}`);
    yield `", ${f.rest.slice(1)}}\n`; count.files!++;
  }
}
async function* lines() {
  yield `${JSON.stringify({ homiwell: 1, env, at: new Date().toISOString() })}\n`;
  for (const t of tables) {
    count[t] = 0;
    if (t === 'files') { yield* files(); continue; }
    await db.query(`DECLARE c CURSOR FOR SELECT to_jsonb(x)::text row FROM ${t} x`);
    for (;;) {
      const { rows } = await db.query('FETCH 200 FROM c');
      if (!rows.length) break;
      count[t] += rows.length;
      yield rows.map((r: { row: string }) => `{"t":${JSON.stringify(t)},"r":${r.row}}\n`).join('');
    }
    await db.query('CLOSE c');
  }
  yield `${JSON.stringify({ seq: Object.fromEntries((await db.query(`SELECT quote_ident(sequencename) n, last_value::text v FROM pg_sequences WHERE schemaname = 'public' AND last_value IS NOT NULL`)).rows.map((r: { n: string; v: string }) => [r.n, r.v])) })}\n`;
  yield `${JSON.stringify({ end: count })}\n`; // a copy without this line was cut off
}
const stamp = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 16).replace('T', ' ').replace(':', ''), file = join(dir, `${env} ${stamp}.jsonl.gz`);
await pipeline(Readable.from(lines()), createGzip(), createWriteStream(`${file}.part`, { mode: 0o600 }));
renameSync(`${file}.part`, file);
await db.end();
for (const old of readdirSync(dir).filter((f) => f.startsWith(`${env} `) && f.endsWith('.jsonl.gz')).sort().slice(0, -KEEP)) rmSync(join(dir, old));
console.log(`Saved ${Object.values(count).reduce((a, b) => a + b, 0)} rows of ${tables.length} tables (${(statSync(file).size / 1e6).toFixed(1)} MB) to ${file}`);
