// The Android apps: what is built, where to get it, and the addresses behind the QR codes.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { config } from '../config.ts';
import { notFound } from '../errors.ts';
import { route } from '../http.ts';
import { logger } from '../logger.ts';
import { APPS, siteUrls, type AppName } from '../lib/addresses.ts';
import { getSettings } from '../lib/settings.ts';
import { appFile, appPieces } from '../lib/storage.ts';

interface Build { version: string; versionCode: number; bytes: number; builtAt: string; opens: string }
/** Dev's database also keeps the apps of QA, and QA sends people there. */
const of = z.object({ of: z.enum(['qa']).optional() }), at = (o: string | undefined, file: string) => (o ? `${o}/${file}` : file);
/** Written by `npm run apps`. */
const builds = async (o?: string): Promise<Partial<Record<AppName, Build>>> => {
  if (!config.APPS_AT) return JSON.parse((await appFile(at(o, 'apps.json')))?.toString() ?? '{}');
  try {
    const all = await Promise.all(APPS.map(async (app) => { const r = await fetch(`${config.APPS_AT}/api/v1/public/apps/${app}?of=${config.APP_ENV}`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`answered ${r.status}`); return [app, ((await r.json()) as { data: { build: Build | null } }).data.build ?? undefined] as const; }));
    return Object.fromEntries(all);
  } catch (e) { logger.warn({ err: e }, 'The place that keeps our apps did not answer'); return {}; }
};
const named = (s: string | undefined): AppName => { if (!APPS.includes(s as AppName)) throw notFound('App'); return s as AppName; };
const stores = async () => { const s = await getSettings(); return { customer: s.customerStoreUrl, provider: s.providerStoreUrl, stall: '' }; };

route('get', '/public/apps/:app', { tag: 'Public', summary: 'Version, size and store link of an Android app', query: of }, async ({ params, query: q }) => {
  const app = named(params.app), b = (await builds(q.of))[app];
  return { storeUrl: (await stores())[app], build: b ? { version: b.version, versionCode: b.versionCode, bytes: b.bytes, builtAt: b.builtAt } : null };
});
route('get', '/public/apps/:app/download', { tag: 'Public', summary: 'Download an Android app', query: of }, async ({ params, query: q, req, res }) => {
  const app = named(params.app);
  if (config.APPS_AT) return void res.redirect(302, `${config.APPS_AT}/api/v1/public/apps/${app}/download?of=${config.APP_ENV}`);
  const apk = (await builds(q.of))[app] && (await appPieces(at(q.of, `${app}.apk`)));
  if (!apk) throw notFound('App');
  res.set({ 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': `attachment; filename="${{ customer: 'shaan.apk', provider: 'shaan-provider.apk', stall: 'stallresto.apk' }[app]}"`, 'Content-Length': String(apk.bytes), 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return void res.end();
  await pipeline(Readable.from(apk.pieces, { objectMode: false }), res).catch((e) => { logger.warn({ err: e, app }, 'An app download stopped early'); res.destroy(); });
});
route('get', '/admin/apps', { tag: 'Settings', summary: 'All Android apps with the addresses for their QR codes', auth: 'admin', perm: 'settings.manage' }, async () => {
  const [urls, built, store] = [await siteUrls(), await builds(), await stores()];
  return APPS.map((app) => ({ app, page: `${urls[app]}/app`, site: urls[app], local: !urls[app].startsWith('https://'), storeUrl: store[app], build: built[app] ?? null }));
});
