// Sends the two Google Play files to the testers, without a browser: `npm run apps:testers` after `npm run apps:store prod`. Put dev or qa behind both for those apps.
// Production's go to closed testing. Dev and QA are apps of their own, and go to internal testing, which Google does not review first.
// Google's own key for Shaan (deploy/private/firebase-key.json) may only release to testing in Play Console, never to the public.
// `--check` uploads nothing and only shows what the testers have now.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..'), env = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'prod';
if (!['dev', 'qa', 'prod'].includes(env)) { console.error('Say which environment: dev, qa or prod'); process.exit(2); }
const TRACK = env === 'prod' ? 'alpha' : 'internal', tail = env === 'prod' ? '' : `.${env}`;
const key = JSON.parse(readFileSync(join(root, 'deploy/private/firebase-key.json'), 'utf8')) as { client_email: string; private_key: string };
const version = /versionName "([^"]+)"/.exec(readFileSync(join(root, 'mobile/android/app/build.gradle'), 'utf8'))![1]!;
const notes = readFileSync(join(root, 'deploy/play-notes.txt'), 'utf8').trim();
if (notes.length > 500) { console.error('deploy/play-notes.txt is too long: Google Play takes 500 letters.'); process.exit(1); }

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
const signed = `${claim}.${createSign('RSA-SHA256').update(claim).sign(key.private_key, 'base64url')}`;
const { access_token } = await call<{ access_token: string }>('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }) });

for (const [app, id] of [['customer', `com.homiwell.app${tail}`], ['provider', `com.homiwell.provider${tail}`]] as const) {
  const at = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${id}/edits`, auth = { authorization: `Bearer ${access_token}` }, json = { ...auth, 'content-type': 'application/json' };
  const edit = await call<{ id: string }>(at, { method: 'POST', headers: json, body: '{}' });
  if (process.argv.includes('--check')) {
    console.log(app, JSON.stringify(await call(`${at}/${edit.id}/tracks/${TRACK}`, { headers: auth })));
    await fetch(`${at}/${edit.id}`, { method: 'DELETE', headers: auth });
    continue;
  }
  const file = readFileSync(join(root, `mobile/android/app/build/outputs/bundle/${app}Release/app-${app}-release.aab`));
  const { versionCode } = await call<{ versionCode: number }>(`https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${id}/edits/${edit.id}/bundles?uploadType=media`, { method: 'POST', headers: { ...auth, 'content-type': 'application/octet-stream' }, body: file });
  await call(`${at}/${edit.id}/tracks/${TRACK}`, { method: 'PUT', headers: json, body: JSON.stringify({ track: TRACK, releases: [{ name: `${versionCode} (${version})`, versionCodes: [String(versionCode)], status: 'completed', releaseNotes: [{ language: 'en-GB', text: notes }] }] }) });
  await call(`${at}/${edit.id}:commit`, { method: 'POST', headers: auth });
  console.log(`${app}: ${version} (${versionCode}) is sent to the testers`);
}

async function call<T = unknown>(url: string, init: RequestInit): Promise<T> {
  const r = await fetch(url, init), text = await r.text();
  if (!r.ok) { console.error(`Google said no (${r.status}): ${text.slice(0, 600)}`); process.exit(1); }
  return JSON.parse(text) as T;
}
