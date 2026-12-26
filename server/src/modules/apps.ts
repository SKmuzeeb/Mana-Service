// The Android apps: what is built, where to get it, and the addresses behind the QR codes.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';
import { notFound } from '../errors.ts';
import { route } from '../http.ts';
import { APPS, siteUrls, type AppName } from '../lib/addresses.ts';
import { getSettings } from '../lib/settings.ts';

interface Build { version: string; versionCode: number; bytes: number; builtAt: string; opens: string }
/** Written by `npm run apps`. */
const builds = async (): Promise<Partial<Record<AppName, Build>>> => JSON.parse(await readFile(join(config.appsDir, 'apps.json'), 'utf8').catch(() => '{}'));
const named = (s: string | undefined): AppName => { if (!APPS.includes(s as AppName)) throw notFound('App'); return s as AppName; };
const stores = async () => { const s = await getSettings(); return { customer: s.customerStoreUrl, provider: s.providerStoreUrl }; };

route('get', '/public/apps/:app', { tag: 'Public', summary: 'Version, size and store link of an Android app' }, async ({ params }) => {
  const app = named(params.app), b = (await builds())[app];
  return { storeUrl: (await stores())[app], build: b ? { version: b.version, bytes: b.bytes, builtAt: b.builtAt } : null };
});
route('get', '/public/apps/:app/download', { tag: 'Public', summary: 'Download an Android app' }, async ({ params, res }) => {
  const app = named(params.app);
  if (!(await builds())[app]) throw notFound('App');
  await new Promise<void>((done, fail) => res.download(join(config.appsDir, `${app}.apk`), app === 'customer' ? 'mana-services.apk' : 'mana-provider.apk', { headers: { 'Cache-Control': 'no-cache' } }, (e) => (e && !res.headersSent ? fail(notFound('App')) : done())));
});
route('get', '/admin/apps', { tag: 'Settings', summary: 'Both Android apps with the addresses for their QR codes', auth: 'admin', perm: 'settings.manage' }, async () => {
  const [urls, built, store] = [await siteUrls(), await builds(), await stores()];
  return APPS.map((app) => ({ app, page: `${urls[app]}/app`, site: urls[app], local: !urls[app].startsWith('https://'), storeUrl: store[app], build: built[app] ?? null }));
});
