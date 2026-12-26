// Runs a project-local PostgreSQL in server/.pgdata so development needs no system install.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { connect } from 'node:net';
import pg from 'pg';

process.loadEnvFile(join(import.meta.dirname, '../.env'));
const url = new URL(process.env.DATABASE_URL!);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
  console.log('DATABASE_URL points at a remote server; no local database started.');
  process.exit(0);
}
const port = Number(url.port || 5432);
const busy = await new Promise<boolean>((done) => {
  const s = connect(port, '127.0.0.1', () => { s.destroy(); done(true); });
  s.on('error', () => done(false));
});
if (busy) {
  const probe = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  try { await probe.connect(); await probe.end(); } catch (e) {
    console.error(`Port ${port} is taken but the project database does not answer (${(e as Error).message}). Stop whatever uses that port, or change it in server/.env.`);
    process.exit(1);
  }
  console.log(`A database is already listening on port ${port}; using it.`);
  setInterval(() => {}, 1 << 30); // stay alive so `concurrently -k` does not stop the app
} else {
  const dir = join(import.meta.dirname, '../.pgdata');
  const server = new EmbeddedPostgres({
    databaseDir: dir, port, user: url.username, password: decodeURIComponent(url.password), persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    // Async I/O workers can outlive a killed server on Windows and keep holding the port.
    postgresFlags: ['-c', 'io_method=sync'], onLog: () => {}, onError: (e) => e && console.error(String(e).trim()),
  });
  if (!existsSync(join(dir, 'PG_VERSION'))) await server.initialise();
  await server.start();
  const client = server.getPgClient();
  await client.connect();
  for (const name of [url.pathname.slice(1), new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)]) {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replaceAll('"', '')}"`);
  }
  await client.end();
  console.log(`PostgreSQL ready on port ${port}`);
  const stop = async () => { await server.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
