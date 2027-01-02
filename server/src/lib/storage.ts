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

const PIECE = 1024 * 1024;
/** An app in small pieces, so that the download starts at once. One read of the whole file takes longer than the host waits for an answer. */
export async function appPieces(name: string): Promise<{ bytes: number; pieces: AsyncGenerator<Buffer> } | null> {
  if (config.APP_ENV === 'local') {
    const f = await appFile(name);
    return f && { bytes: f.length, pieces: (async function* () { yield f; })() };
  }
  const key = `apps/${name}`, f = await one('SELECT octet_length(data) bytes, created_at::text made FROM files WHERE name = $1', [key]);
  if (!f) return null;
  return { bytes: f.bytes, pieces: (async function* () {
    for (let at = 1; at <= f.bytes; at += PIECE) {
      const p = await one('SELECT substring(data FROM $2::int FOR $3::int) piece FROM files WHERE name = $1 AND created_at::text = $4', [key, at, PIECE, f.made]);
      if (!p) throw new Error(`${name} was replaced during a download`); // half of each would not install
      yield p.piece as Buffer;
    }
  })() };
}

/** Names never change their content, so browsers keep images for a year and rarely ask again. */
export const images: RequestHandler = async (q, r) => {
  const name = q.path.slice(1);
  const f = q.method === 'GET' && /^[a-f0-9-]{36}\.(webp|jpg|png)$/.test(name) ? await one('SELECT type, data FROM files WHERE name = $1', [name]) : undefined;
  if (!f) return void r.status(404).end();
  r.set({ 'Content-Type': f.type, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(f.data);
};
