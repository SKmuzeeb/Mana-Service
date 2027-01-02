// Builds the three signed Android apps and puts them where the API serves them. Run with `npm run apps`.
// Google Play gets the customer and the provider app only; StallResto stays a direct download for now.
// For a deployed environment: `npm run apps:upload prod` builds them for its address and saves them there. `--store prod` (or dev, qa) makes the Google Play files. `--trial` lets GitHub check that they build, with a throwaway key.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../server/src/config.ts';
import { ADDRESSES, envFrom } from '../deploy/settings.ts';
import { APPS, siteUrls } from '../server/src/lib/addresses.ts';

const mobile = import.meta.dirname, here = join(mobile, 'android'), win = process.platform === 'win32', signing = join(mobile, '../android/signing'); // the key stays where it always was
const sdk = [process.env.ANDROID_HOME, 'C:/Android/Sdk', join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk'), join(homedir(), 'Android/Sdk'), join(homedir(), 'Library/Android/sdk')].find((p) => p && existsSync(join(p, 'platforms')));
if (!sdk) { console.error('The Android SDK was not found. Open Android Studio once, or set ANDROID_HOME.'); process.exit(1); }
writeFileSync(join(here, 'local.properties'), `sdk.dir=${sdk.replaceAll('\\', '/').replace(':', '\\:')}\n`);

// Every update must be signed with the same key, or phones refuse it. It is made once and never replaced.
if (!existsSync(join(signing, 'signing.properties'))) {
  if (process.env.CI && !process.argv.includes('--trial')) { console.error('The signing key is missing. Run `npm run pipeline:keys` on the office computer once.'); process.exit(1); }
  mkdirSync(signing, { recursive: true });
  const password = randomBytes(24).toString('hex');
  execFileSync(process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/keytool') : 'keytool', ['-genkeypair', '-keystore', join(signing, 'mana.p12'), '-storetype', 'PKCS12', '-alias', 'mana', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10950', '-dname', 'CN=Mana Services', '-storepass:env', 'MANA_KEY'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, MANA_KEY: password } });
  writeFileSync(join(signing, 'signing.properties'), `storeFile=mana.p12\nalias=mana\npassword=${password}\n`, { mode: 0o600 });
  console.log('Made a signing key in android/signing. Back that folder up: without it, installed apps can never be updated.');
}

const at = process.argv.findIndex((a) => a === '--stage' || a === '--store'), stage = at > 0 && process.argv[at + 1] ? envFrom(process.argv[at + 1]) : undefined;
const urls = stage ? { customer: ADDRESSES[stage], provider: `${ADDRESSES[stage]}/work`, stall: `${ADDRESSES[stage]}/stallresto` } : await siteUrls(), buildNumber = Math.floor(Date.now() / 60_000);
const store = process.argv.includes('--store');
for (const app of APPS) {
  if (store && !urls[app].startsWith('https://')) { console.error('Google Play needs the real websites. Run: npm run apps:store -- prod'); process.exit(1); }
  console.log(`${app}: opens ${urls[app]}`);
}
// The connection to Firebase, kept out of the public code. Both apps still work without it, but cannot ring on a locked phone.
const fcmFile = join(mobile, '../deploy/private/firebase.json');
const fcm = existsSync(fcmFile) ? (JSON.parse(readFileSync(fcmFile, 'utf8')) as { project: string; apiKey: string; sender: string; customer: string; provider: string; stall?: string; storeCustomer?: string; storeProvider?: string; storeDevCustomer?: string; storeDevProvider?: string; storeQaCustomer?: string; storeQaProvider?: string }) : null;
if (fcm && !fcm.stall) console.warn('StallResto is not registered in Firebase yet, so it rings only while it is open. Put its app id in deploy/private/firebase.json as "stall".');
if (!fcm) console.warn('deploy/private/firebase.json is missing, so these apps cannot ring on a locked phone.');
// The copies in Google Play have their own app ids, so Firebase knows them separately.
const tag = stage === 'dev' ? 'storeDev' : stage === 'qa' ? 'storeQa' : 'store', inStore = { customer: fcm?.[`${tag}Customer`], provider: fcm?.[`${tag}Provider`] };
if (fcm && store && tag !== 'store' && !(inStore.customer && inStore.provider)) console.warn(`The Google Play copies of ${stage} are not registered in Firebase yet, so they ring only while they are open.`);
if (fcm && store && tag === 'store' && !(inStore.customer && inStore.provider)) { console.error('Register com.homiwell.app and com.homiwell.provider in Firebase, and put their app ids in deploy/private/firebase.json as "storeCustomer" and "storeProvider".'); process.exit(1); }
const push = fcm ? [`-PfcmProject=${fcm.project}`, `-PfcmApiKey=${fcm.apiKey}`, `-PfcmSender=${fcm.sender}`, `-PfcmApp_customer=${store ? inStore.customer ?? '' : fcm.customer}`, `-PfcmApp_provider=${store ? inStore.provider ?? '' : fcm.provider}`, ...(fcm.stall ? [`-PfcmApp_stall=${fcm.stall}`] : [])] : [];
await appCode(!!stage);
const tasks = store ? ['bundleCustomerRelease', 'bundleProviderRelease'] : ['assembleCustomerRelease', 'assembleProviderRelease', 'assembleStallRelease'];
const r = spawnSync(win ? 'cmd.exe' : join(here, 'gradlew'), [...(win ? ['/c', join(here, 'gradlew.bat')] : []), ...tasks, `-PcustomerUrl=${urls.customer}`, `-PproviderUrl=${urls.provider}`, `-PstallUrl=${urls.stall}`, `-PbuildNumber=${buildNumber}`, `-Pstage=${stage === 'prod' ? '' : stage ?? 'dev'}`, ...(store ? ['-Pstore=yes'] : []), ...push, ...(process.argv.includes('--emulator') ? ['-PreactNativeArchitectures=x86_64,arm64-v8a'] : []), '--console=plain', '-q'], { cwd: here, stdio: 'inherit' });
if (r.status) process.exit(r.status);
if (store) { for (const app of APPS.filter((a) => a !== 'stall')) console.log(`Upload to Google Play: mobile/android/app/build/outputs/bundle/${app}Release/app-${app}-release.aab`); process.exit(); }

const out = stage ? join(config.appsDir, stage) : config.appsDir;
mkdirSync(out, { recursive: true });
const version = /versionName "([^"]+)"/.exec(readFileSync(join(here, 'app/build.gradle'), 'utf8'))![1]!;
const made = Object.fromEntries(APPS.map((app) => {
  const to = join(out, `${app}.apk`);
  copyFileSync(join(here, `app/build/outputs/apk/${app}/release/app-${app}-release.apk`), to);
  return [app, { version, versionCode: buildNumber, bytes: statSync(to).size, builtAt: new Date().toISOString(), opens: urls[app] }];
}));
writeFileSync(join(out, 'apps.json'), JSON.stringify(made, null, 2));
for (const app of APPS) console.log(`Built ${app}.apk, ${(made[app]!.bytes / 1024 / 1024).toFixed(1)} MB`);

/** The app's own code goes into every app. GitHub turns it into the form that phones start fastest (.github/workflows/app-code.yml), because Windows may block that tool here. Without it, for trying things out, the app starts a little slower. */
async function appCode(release: boolean) {
  const to = join(here, 'app/js');
  rmSync(to, { recursive: true, force: true });
  if (!release || process.env.CI) { execFileSync(process.execPath, [join(mobile, 'bundle.mjs'), ...(process.env.CI ? ['--fast'] : [])], { stdio: 'inherit' }); return; } // GitHub itself can use the tool
  const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { cwd: join(mobile, '..'), encoding: 'utf8' }).trim();
  if (run('git', ['status', '--porcelain', 'mobile', 'shared'])) { console.error('Commit and push the changes in mobile/ and shared/ first.'); process.exit(1); }
  const sha = run('git', ['rev-parse', 'HEAD']);
  for (let n = 0; ; n++) {
    const [r] = JSON.parse(run('gh', ['run', 'list', '--workflow', 'app-code.yml', '--commit', sha, '--limit', '1', '--json', 'databaseId,status,conclusion'])) as { databaseId: number; status: string; conclusion: string }[];
    if (r?.status === 'completed') {
      if (r.conclusion !== 'success') { console.error(`GitHub could not prepare the app code: run ${r.databaseId}`); process.exit(1); }
      const tmp = mkdtempSync(join(tmpdir(), 'app-code-'));
      run('gh', ['run', 'download', String(r.databaseId), '-n', 'app-code', '-D', tmp]); cpSync(tmp, to, { recursive: true }); rmSync(tmp, { recursive: true, force: true });
      return;
    }
    if (n > 80) { console.error('GitHub has not prepared the app code yet. Push this commit, then try again.'); process.exit(1); }
    if (!n) console.log('Waiting for GitHub to prepare the app code');
    await new Promise((ok) => setTimeout(ok, 10_000));
  }
}
