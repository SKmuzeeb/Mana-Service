// Makes deploy/out/app: the API and the three websites as one small Node.js program for Zoho Catalyst AppSail (Linux, x64).
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { rolldown } from 'rolldown';
import { root } from './settings.ts';

const out = join(import.meta.dirname, 'out/app');
mkdirSync(out, { recursive: true });
for (const f of readdirSync(out)) rmSync(join(out, f), { recursive: true, force: true });
// Built apart from the normal `dist` folders, because here all three share one address.
for (const site of ['web', 'site', 'provider']) execSync(`npx vite build --outDir "${join(out, site, 'dist')}" --emptyOutDir --logLevel warn`, { cwd: join(root, site), stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production', ONE_ADDRESS: 'true' } });
for (const p of ['server/migrations', 'server/data', 'shared/i18n']) cpSync(join(root, p), join(out, p), { recursive: true });
// These hold native code or read their own files, so they stay as packages.
const native = ['sharp', 'argon2', 'swagger-ui-express'];
const bundle = await rolldown({
  input: join(root, 'server/src/index.ts'), platform: 'node', external: native,
  // One file has one location, but our code finds its data next to each source file. Give each its old place back.
  plugins: [{ name: 'places', transform: (code, id) => (code.includes('import.meta.dirname') && id.includes('server') ? code.replaceAll('import.meta.dirname', `(import.meta.dirname + '/${relative(root, dirname(id)).replaceAll('\\', '/')}')`) : null) }],
});
await bundle.write({ file: join(out, 'server.mjs'), format: 'esm', codeSplitting: false });
const { dependencies } = JSON.parse(readFileSync(join(root, 'server/package.json'), 'utf8'));
writeFileSync(join(out, 'package.json'), JSON.stringify({ name: 'seva-connect', version: '1.0.0', private: true, type: 'module', dependencies: Object.fromEntries(native.map((n) => [n, dependencies[n]])) }, null, 2));
execSync('npm install --omit=dev --ignore-scripts --no-audit --no-fund --no-package-lock --os=linux --cpu=x64 --libc=glibc', { cwd: out, stdio: 'inherit' });
const modules = join(out, 'node_modules'), ui = join(modules, 'swagger-ui-dist');
for (const p of readdirSync(join(modules, 'argon2/prebuilds'))) if (p !== 'linux-x64') rmSync(join(modules, 'argon2/prebuilds', p), { recursive: true });
for (const f of readdirSync(ui)) if (f.endsWith('.map') || /^swagger-ui(-es-bundle.*)?\.js$/.test(f)) rmSync(join(ui, f));
console.log('Built deploy/out/app');
