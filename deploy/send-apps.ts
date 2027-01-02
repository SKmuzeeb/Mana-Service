// Used by the pipeline (.github/workflows/apps.yml): makes the apps of one environment and sends them. They also go to Google Play's testers.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DOMAIN, envFrom, root, settings } from './settings.ts';

const env = envFrom(process.argv[2]);
if (!process.env.APP_KEYS) { console.log('::warning::The apps were not made, because this environment has no APP_KEYS yet. Run `npm run pipeline:keys` once on the office computer.'); process.exit(); }
const { files, appSettings, inPlay } = JSON.parse(process.env.APP_KEYS) as { files: Record<string, string>; appSettings?: string; inPlay: boolean };
for (const [name, body] of Object.entries(files)) { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), Buffer.from(body, 'base64'), { mode: 0o600 }); }

// People must not get an app that is newer than the server behind it. Production's new version is switched on by hand, in the Catalyst console.
if (env === 'prod') for (let n = 0; ; n++) {
  const live = await fetch(`${DOMAIN.prod}/health`, { signal: AbortSignal.timeout(20_000) }).then((r) => r.json() as Promise<{ build?: string }>).then((h) => h.build, () => undefined);
  if (live === process.env.GITHUB_SHA) break;
  if (n === 300) { console.error('Production still runs the old version after 5 hours. Switch the new one on in Catalyst, then press "Re-run failed jobs" here. No app was sent.'); process.exit(1); }
  if (!n) console.log('::notice::Waiting until the new version is switched on in Catalyst (Settings > Environments > Production)');
  await new Promise((ok) => setTimeout(ok, 60_000));
}

const { DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY } = settings(env);
const { APP_KEYS: _k, ...rest } = process.env, given = { ...rest, DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY, ...(appSettings ? { APP_SETTINGS: appSettings } : {}) };
const run = (...args: string[]) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: given });
run('deploy/apps.ts', env);
if (env !== 'prod' && !inPlay) { console.log(`::notice::The ${env} apps are not in Google Play yet, so only the QR code downloads were updated`); process.exit(); }
run('mobile/build-apps.ts', '--store', env); run('deploy/play.ts', env);
