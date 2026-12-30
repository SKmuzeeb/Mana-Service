// The host in front of us now and then passes on an empty "200" in place of our answer. The apps and websites then send the same request again with the same X-Try,
// and get the answer that was lost. Nothing is done twice.
import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';

interface Said { status: number; body: unknown; cookies: string[] }
const KEEP = 2 * 60_000, MOST = 1000, LARGEST = 200_000;
const kept = new Map<string, { at: number; said: Promise<Said | null> }>();

export const again: RequestHandler = (q, r, next) => {
  const id = q.get('x-try');
  if (q.method === 'GET' || !id || !/^[\w-]{16,64}$/.test(id)) return next();
  // Bound to who asks and what they ask, so an answer never reaches anyone else.
  const key = createHash('sha256').update(JSON.stringify([id, q.method, q.originalUrl, q.get('authorization') ?? '', q.get('cookie') ?? '', q.body ?? null])).digest('base64');
  const before = kept.get(key);
  if (before && Date.now() - before.at < KEEP) {
    void before.said.then((x) => {
      if (!x) return next();
      if (x.cookies.length) r.set('Set-Cookie', x.cookies);
      r.set('X-Again', '1').status(x.status);
      if (x.body === undefined) r.end(); else r.json(x.body);
    });
    return;
  }
  for (const [k, v] of kept) { if (kept.size < MOST && Date.now() - v.at < KEEP) break; kept.delete(k); }
  let body: unknown, size = 0;
  const json = r.json.bind(r);
  r.json = (b) => { body = b; return json(b); };
  kept.set(key, { at: Date.now(), said: new Promise((done) => {
    r.once('close', () => {
      try { size = body === undefined ? 0 : JSON.stringify(body).length; } catch { size = Infinity; }
      const x = r.writableFinished && r.statusCode < 500 && r.statusCode !== 429 && size <= LARGEST ? { status: r.statusCode, body, cookies: [r.getHeader('set-cookie') ?? []].flat().map(String) } : null;
      if (!x) kept.delete(key);
      done(x);
    });
  }) });
  next();
};
