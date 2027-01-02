// Builds the Android apps for one environment and saves them in its database (QA's in Dev's), where the QR codes find them:  npm run apps:upload dev | qa | prod
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS_IN, envFrom, root, settings } from './settings.ts';

const env = envFrom(process.argv[2]);
if (!process.argv.includes('--built')) execFileSync(process.execPath, [join(root, 'mobile/build-apps.ts'), '--stage', env], { stdio: 'inherit' });
Object.assign(process.env, settings(APPS_IN[env] ?? env));
const { saveFile } = await import('../server/src/lib/storage.ts'), { pool } = await import('../server/src/db.ts');
pool.on('connect', (c) => void c.query('SET statement_timeout = 600000')); // sending 30 MB takes a while from home
for (const [name, type] of [['customer.apk', 'application/vnd.android.package-archive'], ['provider.apk', 'application/vnd.android.package-archive'], ['stall.apk', 'application/vnd.android.package-archive'], ['apps.json', 'application/json']] as const) { // the list goes last, when all files are there
  await saveFile(`apps/${APPS_IN[env] ? `${env}/` : ''}${name}`, type, readFileSync(join(root, 'server/apps', env, name)));
  await pool.query('VACUUM files').catch((e: Error) => console.warn('The space of the old app was not freed:', e.message)); // the next one then goes where the old one was, and the small database does not fill up
}
await pool.end();
console.log(`${env}: all apps are ready to download`);
