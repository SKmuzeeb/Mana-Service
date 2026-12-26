import { migrate } from '../src/lib/migrate.ts';
import { pool } from '../src/db.ts';
const applied = await migrate();
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
await pool.end();
