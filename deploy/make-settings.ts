// Makes deploy/private/<env>.json: every setting of the three environments. Keeps values that already exist, so it is safe to run again.
// Input: deploy/private/db.json (one database login per environment) and deploy/private/ca.pem (the database server's certificate).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, 'private'), read = (f: string) => readFileSync(join(dir, f), 'utf8');
const db = JSON.parse(read('db.json')), [host, admin, google] = process.argv.slice(2);
if (!host || !admin) throw new Error('Usage: node deploy/make-settings.ts <db-host:port> <admin-email> [google-client-id]');
for (const env of ['dev', 'qa', 'prod']) {
  const file = join(dir, `${env}.json`), had = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const { user, password, database } = db[env];
  writeFileSync(file, JSON.stringify({
    JWT_SECRET: randomBytes(48).toString('base64url'),
    ENCRYPTION_KEY: randomBytes(32).toString('hex'), // losing it makes stored bank and identity numbers unreadable
    SEED_ADMIN_PASSWORD: `${randomBytes(12).toString('base64url')}7a`,
    // Test codes are shown on the page in dev and QA. Production emails them: add MAIL_USER, MAIL_PASSWORD and MAIL_FROM.
    ...(env === 'prod' ? {} : { RESET_CODES: 'console' }),
    ...had,
    DATABASE_URL: `postgres://${user}:${password}@${host}/${database}`, DATABASE_CA: read('ca.pem').trim(), DB_POOL_MAX: '2', DB_LIMIT_MB: env === 'prod' ? '700' : '150',
    SEED_ADMIN_EMAIL: admin, ALERT_EMAIL: admin, ...(google ? { GOOGLE_CLIENT_ID: google } : {}),
  }, null, 2), { mode: 0o600 });
}
console.log('Settings are ready in deploy/private');
