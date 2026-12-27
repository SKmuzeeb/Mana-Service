import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { config } from './config.ts';

pg.types.setTypeParser(1700, Number);          // numeric
pg.types.setTypeParser(20, Number);            // bigint
pg.types.setTypeParser(1082, (v) => v);        // date stays 'YYYY-MM-DD'
pg.types.setTypeParser(1083, (v) => v.slice(0, 5)); // time as 'HH:MM'

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: config.DB_POOL_MAX,
  ...(config.DATABASE_CA ? { ssl: { ca: config.DATABASE_CA } } : {}),
  connectionTimeoutMillis: 10_000,
  // Business dates are Indian dates, whatever the server's own clock says.
  options: '-c TimeZone=Asia/Kolkata -c statement_timeout=20000 -c idle_session_timeout=300000',
});

export type Row = Record<string, any>;
export type Db = { query: (text: string, values?: unknown[]) => Promise<pg.QueryResult<any>> };

/** The open transaction, if any. Queries that name no connection join it, so a request never waits for a second one from a small pool. */
const open = new AsyncLocalStorage<Db>();
const on = (db: Db) => (db === pool ? open.getStore() ?? pool : db);

export const rows = async <T = Row>(sql: string, values: unknown[] = [], db: Db = pool): Promise<T[]> => (await on(db).query(sql, values)).rows;
export const one = async <T = Row>(sql: string, values: unknown[] = [], db: Db = pool): Promise<T | undefined> => (await on(db).query(sql, values)).rows[0];

export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const outer = open.getStore();
  if (outer) return fn(outer);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await open.run(client, () => fn(client));
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const ident = (s: string) => {
  const name = snake(s);
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`Unsafe identifier: ${name}`);
  return `"${name}"`;
};
const entries = (data: Row) => Object.entries(data).filter(([, v]) => v !== undefined);

/** INSERT from a camelCase object. Values are always parameterised; keys come from validated schemas. */
export async function insert(table: string, data: Row, db: Db = pool, suffix = 'RETURNING *'): Promise<Row> {
  const e = entries(data);
  const sql = `INSERT INTO ${ident(table)} (${e.map(([k]) => ident(k)).join(', ')}) VALUES (${e.map((_, i) => `$${i + 1}`).join(', ')}) ${suffix}`;
  return (await on(db).query(sql, e.map(([, v]) => v))).rows[0];
}
export async function update(table: string, id: string, data: Row, db: Db = pool, key = 'id'): Promise<Row | undefined> {
  const e = entries(data);
  if (!e.length) return one(`SELECT * FROM ${ident(table)} WHERE ${ident(key)} = $1`, [id], db);
  const sql = `UPDATE ${ident(table)} SET ${e.map(([k], i) => `${ident(k)} = $${i + 2}`).join(', ')} WHERE ${ident(key)} = $1 RETURNING *`;
  return (await on(db).query(sql, [id, ...e.map(([, v]) => v)])).rows[0];
}

/** Collects WHERE conditions with numbered parameters. `?` is replaced by the bound value. */
export class Where {
  values: unknown[] = [];
  private parts: string[] = [];
  add(sql: string, ...vals: unknown[]) {
    let i = 0;
    this.parts.push(sql.replace(/\?/g, () => this.param(vals[i++])));
    return this;
  }
  when(cond: unknown, sql: string, ...vals: unknown[]) { return cond ? this.add(sql, ...vals) : this; }
  search(term: string | undefined, ...cols: string[]) {
    if (!term) return this;
    const p = this.param(`%${term.replace(/[\\%_]/g, '\\$&')}%`);
    this.parts.push(`(${cols.map((c) => `${c} ILIKE ${p}`).join(' OR ')})`);
    return this;
  }
  param(v: unknown) { this.values.push(v); return `$${this.values.length}`; }
  get sql() { return this.parts.length ? `WHERE ${this.parts.join(' AND ')}` : ''; }
}
