// Uploaded images and the Android apps, in the `files` table. On this computer, apps made by `npm run apps` are read from server/apps.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RequestHandler } from 'express';
import { config } from '../config.ts';
import { one, pool } from '../db.ts';

export const saveFile = (name: string, type: string, data: Buffer) =>
  pool.query('INSERT INTO files (name, type, data) VALUES ($1, $2, $3) ON CONFLICT (name) DO UPDATE SET type = excluded.type, data = excluded.data, created_at = now()', [name, type, data]);
/** A file made by `npm run apps`: apps.json or an .apk. */
export const appFile = async (name: string): Promise<Buffer | null> =>
  (config.APP_ENV === 'local' ? readFile(join(config.appsDir, name)).catch(() => null) : ((await one('SELECT data FROM files WHERE name = $1', [`apps/${name}`]))?.data ?? null));

/** Names never change their content, so browsers keep images for a year and rarely ask again. */
export const images: RequestHandler = async (q, r) => {
  const name = q.path.slice(1);
  const f = q.method === 'GET' && /^[a-f0-9-]{36}\.webp$/.test(name) ? await one('SELECT type, data FROM files WHERE name = $1', [name]) : undefined;
  if (!f) return void r.status(404).end();
  r.set({ 'Content-Type': f.type, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(f.data);
};
