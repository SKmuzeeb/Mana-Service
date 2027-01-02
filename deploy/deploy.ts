// Puts this code on one environment:  npm run deploy:dev | deploy:qa | deploy:prod
// Database first, then the program on Zoho Catalyst, then a check that it answers.
// Sign-in: `catalyst login` once on this computer, or CATALYST_TOKEN in the pipeline.
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADDRESSES, APPS, envFrom, ORG, PROJECT, root, settings } from './settings.ts';

if (process.env.CI && !process.env.CATALYST_TOKEN) { console.error('The GitHub secret CATALYST_TOKEN is missing. Run `catalyst token:generate` and save the token there. Nothing was changed.'); process.exit(1); }
const env = envFrom(process.argv[2]), values = settings(env), app = APPS[env];
if (!process.argv.includes('--skip-build')) execFileSync(process.execPath, [join(root, 'deploy/build.ts')], { stdio: 'inherit' });
console.log(`${env}: updating the database`);
for (const step of ['migrate', 'seed']) execFileSync(process.execPath, [join(root, `server/scripts/${step}.ts`)], { stdio: 'inherit', env: { ...process.env, ...values } });

// The running program never needs the first admin password, so it is not sent.
const { SEED_ADMIN_PASSWORD: _p, SEED_ADMIN_EMAIL: _e, ALERT_EMAIL: _a, ...sent } = values;
const out = join(root, 'deploy/out');
// The settings travel inside the package, not as Catalyst variables: promoting to Catalyst Production copies the package but no variables.
writeFileSync(join(out, 'app/settings.json'), JSON.stringify({ ...sent, BUILD: process.env.GITHUB_SHA ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() }), { mode: 0o600 });
writeFileSync(join(out, 'app/start.mjs'), "import { readFileSync } from 'node:fs';\nObject.assign(process.env, JSON.parse(readFileSync(new URL('settings.json', import.meta.url), 'utf8')));\nawait import('./server.mjs');\n");
writeFileSync(join(out, 'app-config.json'), JSON.stringify({ command: 'node start.mjs', build_path: './app', stack: 'node24', env_variables: {}, memory: 256, scripts: {} }, null, 2), { mode: 0o600 });
writeFileSync(join(out, 'catalyst.json'), JSON.stringify({ appsail: [{ source: '.', name: app }] }));
const win = process.platform === 'win32';
const args = ['deploy', '--only', `appsail:${app}`, '--project', PROJECT, '--org', ORG, '--non-interactive', ...(process.env.CATALYST_TOKEN ? ['--token', process.env.CATALYST_TOKEN, '--dc', 'in'] : [])];
console.log(`${env}: sending the program to Catalyst`);
const r = spawnSync(win ? 'catalyst.cmd' : 'catalyst', args, { cwd: out, stdio: 'inherit', shell: win });
if (r.status !== 0) process.exit(r.status ?? 1);

const at = ADDRESSES[env];
if (!at) { console.log('Put the address shown above in deploy/addresses.json, then deploy once more.'); process.exit(); }
for (let i = 0; i < 24; i++) {
  const ok = await fetch(`${at}/health`, { signal: AbortSignal.timeout(20_000) }).then((h) => h.ok, () => false);
  if (ok) { console.log(`${env} is running\n  Customers  ${at}\n  Providers  ${at}/work\n  Admin      ${at}/admin`); process.exit(); }
  await new Promise((w) => setTimeout(w, 5000));
}
console.error(`${env} does not answer at ${at}/health. Look at the AppSail logs in the Catalyst console.`);
process.exit(1);
