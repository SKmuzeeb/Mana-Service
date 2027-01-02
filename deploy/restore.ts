// Turns a backup into a database on this computer, to look into it or to prove that it works: node deploy/restore.ts "<file>" <new database name>
// It never touches a server on the internet: only the local database of `npm run db:start`, and only a name that is not in use.
import { createReadStream } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { root } from './settings.ts';

const [file, name] = process.argv.slice(2);
if (!file || !/^[a-z][a-z0-9_]{2,40}$/.test(name ?? '')) { console.error('Usage: node deploy/restore.ts "<backup file>" <new database name>'); process.exit(2); }
process.loadEnvFile(join(root, 'server/.env'));
const pg = createRequire(join(root, 'server/package.json'))('pg'), at = new URL(process.env.DATABASE_URL!);
if (!['localhost', '127.0.0.1'].includes(at.hostname)) { console.error('server/.env does not point at a local database'); process.exit(1); }
const first = new pg.Client({ connectionString: at.href }); await first.connect(); await first.query(`CREATE DATABASE ${name}`); await first.end();
at.pathname = `/${name}`;
execFileSync(process.execPath, [join(root, 'server/scripts/migrate.ts')], { stdio: 'inherit', env: { ...process.env, DATABASE_URL: at.href } });
const db = new pg.Client({ connectionString: at.href }); await db.connect();
await db.query('BEGIN'); await db.query('SET LOCAL session_replication_role = replica'); // rows come in any order, and triggers have already done their work
const cols = new Map<string, string[]>(), count: Record<string, number> = {};
for (const t of (await db.query(`SELECT quote_ident(table_name) t, array_agg(column_name::text) c FROM information_schema.columns WHERE table_schema = 'public' AND is_generated = 'NEVER' GROUP BY 1`)).rows) { cols.set(t.t, t.c); count[t.t] = 0; await db.query(`DELETE FROM ${t.t}`); }
let end: Record<string, number> | undefined, seq: Record<string, string> = {};
for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) {
  const x = JSON.parse(line);
  if (x.end) { end = x.end; continue; }
  if (x.seq) { seq = x.seq; continue; }
  if (!x.t) continue;
  const known = cols.get(x.t); if (!known) throw new Error(`The table ${x.t} is not known to this version`);
  const c = known.filter((k) => k in x.r).map((k) => `"${k}"`).join(', '); // columns that are newer than the backup get their usual value
  // The database reads the row itself, so that long numbers stay exact.
  await db.query(`INSERT INTO ${x.t} (${c}) OVERRIDING SYSTEM VALUE SELECT ${c} FROM jsonb_populate_record(NULL::${x.t}, ($1::jsonb)->'r')`, [line]); count[x.t]!++;
}
if (!end) throw new Error('This backup is not complete');
for (const [t, n] of Object.entries(end)) if (count[t] !== n) throw new Error(`${t}: ${count[t]} rows instead of ${n}`);
for (const [n, v] of Object.entries(seq)) await db.query('SELECT setval($1, $2::bigint)', [n, v]); // the next booking and bill numbers go on from there
await db.query('COMMIT'); await db.end();
console.log(`Restored ${Object.values(count).reduce((a, b) => a + b, 0)} rows into the local database ${name}. Every table has the number of rows it had.`);
