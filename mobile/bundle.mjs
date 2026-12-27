// Puts all screens of both apps into one file, in android/app/js. With --fast it is also compiled for phones.
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dirname, to = join(here, 'android/app/js'), file = join(to, 'assets/index.android.bundle'), run = (cmd, args) => execFileSync(cmd, args, { cwd: here, stdio: 'inherit' });
rmSync(to, { recursive: true, force: true });
for (const d of ['assets', 'res']) mkdirSync(join(to, d), { recursive: true });
run(process.execPath, [join(here, 'node_modules/react-native/cli.js'), 'bundle', '--platform', 'android', '--dev', 'false', '--entry-file', 'index.js', '--bundle-output', file, '--assets-dest', join(to, 'res'), '--reset-cache', ...(process.argv.includes('--fast') ? ['--minify', 'false'] : [])]);
if (process.argv.includes('--fast')) {
  run(join(here, 'node_modules/hermes-compiler/hermesc/linux64-bin/hermesc'), ['-emit-binary', '-O', '-w', '-max-diagnostic-width=80', '-out', `${file}.hbc`, file]);
  renameSync(`${file}.hbc`, file);
}
