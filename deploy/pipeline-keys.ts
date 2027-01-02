// Gives the pipeline what it needs to sign and send the apps:  npm run pipeline:keys  (once, and again after a key or setting changes)
// They become encrypted GitHub secrets that only the dev, qa and prod branches can use. Nothing is printed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS, APPS_IN, root, type Env } from './settings.ts';

const shared = ['android/signing/mana.p12', 'android/signing/signing.properties', 'deploy/private/firebase.json'], read = (n: string) => readFileSync(join(root, n), 'utf8');
/** The environments whose apps exist in Play Console. Add dev and qa here after making their apps there. */
const IN_PLAY: Env[] = ['prod'];
const save = (name: string, env: Env, input: string) => execFileSync('gh', ['secret', 'set', name, '--env', env], { cwd: root, input, stdio: ['pipe', 'inherit', 'inherit'] });
for (const env of Object.keys(APPS) as Env[]) {
  const names = IN_PLAY.includes(env) ? [...shared, 'deploy/private/firebase-key.json'] : shared, at = APPS_IN[env];
  save('APP_SETTINGS', env, read(`deploy/private/${env}.json`)); // the pipeline must not put older settings online than the ones used here
  save('APP_KEYS', env, JSON.stringify({
    inPlay: IN_PLAY.includes(env),
    files: Object.fromEntries(names.map((n) => [n, readFileSync(join(root, n)).toString('base64')])),
    ...(at ? { appSettings: read(`deploy/private/${at}.json`) } : {}), // QA's apps are kept in Dev's database
  }));
}
console.log('Done. From now on the pipeline makes and sends the apps by itself.');
