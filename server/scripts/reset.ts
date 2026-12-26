// Empties the database and seeds only what the app needs to run. Development only.
import { rm } from 'node:fs/promises';
import { config } from '../src/config.ts';
import { pool } from '../src/db.ts';
import { migrate } from '../src/lib/migrate.ts';
import { seed } from '../src/lib/seed.ts';
if (config.isProd || !/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) { console.error('Refusing to reset: this is not a local development database.'); process.exit(1); }
await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
await rm(config.uploadDir, { recursive: true, force: true });
await migrate();
await seed();
console.log('Database is empty apart from essential data.');
await pool.end();
