// One-time setup: writes server/.env with fresh random secrets.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const file = join(import.meta.dirname, '../.env');
if (existsSync(file)) {
  console.log('server/.env already exists; left unchanged.');
} else {
  const db = randomBytes(12).toString('hex');
  const env = readFileSync(join(import.meta.dirname, '../.env.example'), 'utf8')
    .replaceAll('change-me', db)
    .replace('JWT_SECRET=', `JWT_SECRET=${randomBytes(32).toString('hex')}`)
    .replace('ENCRYPTION_KEY=', `ENCRYPTION_KEY=${randomBytes(32).toString('hex')}`)
    .replace('SEED_ADMIN_PASSWORD=', `SEED_ADMIN_PASSWORD=Mana-${randomBytes(6).toString('base64url')}7`);
  writeFileSync(file, env, { mode: 0o600 });
  console.log('Created server/.env. Your admin sign-in is under SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.');
}
