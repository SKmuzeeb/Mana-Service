import { seed } from '../src/lib/seed.ts';
import { pool } from '../src/db.ts';
await seed();
console.log('Essential data is in place.');
await pool.end();
