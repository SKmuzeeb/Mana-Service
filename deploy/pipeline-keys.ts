// Gives the pipeline what it needs to sign and send the apps:  npm run pipeline:keys  (once, and again after a key or setting changes)
// They become encrypted GitHub secrets that only the dev, qa and prod branches can use. Nothing is printed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS, APPS_IN, root, type Env } from './settings.ts';

const names = ['android/signing/mana.p12', 'android/signing/signing.properties', 'deploy/private/firebase.json', 'deploy/private/firebase-key.json'], read = (n: string) => readFileSync(join(root, n), 'utf8');
const save = (name: string, env: Env, input: string) => execFileSync('gh', ['secret', 'set', name, '--env', env], { cwd: root, input, stdio: ['pipe', 'inherit', 'inherit'] });
for (const env of Object.keys(APPS) as Env[]) {
  const at = APPS_IN[env];
  save('APP_SETTINGS', env, read(`deploy/private/${env}.json`)); // the pipeline must not put older settings online than the ones used here
  save('APP_KEYS', env, JSON.stringify({
    files: Object.fromEntries(names.map((n) => [n, readFileSync(join(root, n)).toString('base64')])),
    ...(at ? { appSettings: read(`deploy/private/${at}.json`) } : {}), // QA's apps are kept in Dev's database
  }));
}
console.log('Done. From now on the pipeline makes and sends the apps by itself.');
