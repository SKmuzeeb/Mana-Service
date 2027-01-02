// Gives the pipeline what it needs to sign and send the apps:  npm run pipeline:keys  (once, and again after a key changes)
// They become encrypted GitHub secrets that only the dev, qa and prod branches can use. Nothing is printed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS, APPS_IN, root, type Env } from './settings.ts';

const shared = ['android/signing/mana.p12', 'android/signing/signing.properties', 'deploy/private/firebase.json'];
for (const env of Object.keys(APPS) as Env[]) {
  const names = env === 'prod' ? [...shared, 'deploy/private/firebase-key.json'] : shared, at = APPS_IN[env];
  const input = JSON.stringify({
    files: Object.fromEntries(names.map((n) => [n, readFileSync(join(root, n)).toString('base64')])),
    ...(at ? { appSettings: readFileSync(join(root, `deploy/private/${at}.json`), 'utf8') } : {}), // QA's apps are kept in Dev's database
  });
  execFileSync('gh', ['secret', 'set', 'APP_KEYS', '--env', env], { cwd: root, input, stdio: ['pipe', 'inherit', 'inherit'] });
}
console.log('Done. From now on the pipeline makes and sends the apps by itself.');
