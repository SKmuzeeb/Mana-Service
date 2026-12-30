// The Android apps: what is built, where to get it, and the addresses behind the QR codes.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { notFound } from '../errors.ts';
import { route } from '../http.ts';
import { logger } from '../logger.ts';
import { APPS, siteUrls, type AppName } from '../lib/addresses.ts';
import { getSettings } from '../lib/settings.ts';
import { appFile, appPieces } from '../lib/storage.ts';

interface Build { version: string; versionCode: number; bytes: number; builtAt: string; opens: string }
/** Written by `npm run apps`. */
const builds = async (): Promise<Partial<Record<AppName, Build>>> => JSON.parse((await appFile('apps.json'))?.toString() ?? '{}');
const named = (s: string | undefined): AppName => { if (!APPS.includes(s as AppName)) throw notFound('App'); return s as AppName; };
const stores = async () => { const s = await getSettings(); return { customer: s.customerStoreUrl, provider: s.providerStoreUrl, stall: '' }; };

route('get', '/public/apps/:app', { tag: 'Public', summary: 'Version, size and store link of an Android app' }, async ({ params }) => {
  const app = named(params.app), b = (await builds())[app];
  return { storeUrl: (await stores())[app], build: b ? { version: b.version, versionCode: b.versionCode, bytes: b.bytes, builtAt: b.builtAt } : null };
});
route('get', '/public/apps/:app/download', { tag: 'Public', summary: 'Download an Android app' }, async ({ params, req, res }) => {
  const app = named(params.app), apk = (await builds())[app] && (await appPieces(`${app}.apk`));
  if (!apk) throw notFound('App');
  res.set({ 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': `attachment; filename="${{ customer: 'homiwell.apk', provider: 'homiwell-provider.apk', stall: 'stallresto.apk' }[app]}"`, 'Content-Length': String(apk.bytes), 'Cache-Control': 'no-cache' });
  if (req.method === 'HEAD') return void res.end();
  await pipeline(Readable.from(apk.pieces, { objectMode: false }), res).catch((e) => { logger.warn({ err: e, app }, 'An app download stopped early'); res.destroy(); });
});
route('get', '/admin/apps', { tag: 'Settings', summary: 'All Android apps with the addresses for their QR codes', auth: 'admin', perm: 'settings.manage' }, async () => {
  const [urls, built, store] = [await siteUrls(), await builds(), await stores()];
  return APPS.map((app) => ({ app, page: `${urls[app]}/app`, site: urls[app], local: !urls[app].startsWith('https://'), storeUrl: store[app], build: built[app] ?? null }));
});
