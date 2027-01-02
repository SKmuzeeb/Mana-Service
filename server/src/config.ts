import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const envFile = join(import.meta.dirname, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const parsed = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Where this copy runs. Test codes are never allowed in prod. */
  APP_ENV: z.enum(['', 'local', 'dev', 'qa', 'prod']).default(''),
  PORT: z.coerce.number().default(4000),
  LOG_LEVEL: z.string().default('info'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  SITE_HOST: z.string().default(''),
  PROVIDER_HOST: z.string().default(''),
  SITE_URL: z.union([z.literal(''), z.url()]).default('').transform((s) => s.replace(/\/$/, '')),
  PROVIDER_URL: z.union([z.literal(''), z.url()]).default('').transform((s) => s.replace(/\/$/, '')),
  SITE_PORT: z.coerce.number().default(4001),
  PROVIDER_PORT: z.coerce.number().default(4002),
  /** Codes for a forgotten password go by email once a mailbox is set below. `console` is for tests: it shows the code on the page. */
  RESET_CODES: z.enum(['', 'console']).default(''),
  /** Cashfree Payouts, a product of its own with its own keys and its own money. The key is the public one from its page for two-factor authentication. */
  CASHFREE_PAYOUT_ID: z.string().trim().default(''),
  CASHFREE_PAYOUT_SECRET: z.string().trim().default(''),
  CASHFREE_PAYOUT_KEY: z.string().default('').transform((s) => s.replaceAll('\\n', '\n').trim()),
  /** The mailbox that sends the codes. MAIL_FROM may be another address of the same mailbox. */
  MAIL_HOST: z.string().default('smtp.gmail.com'),
  MAIL_PORT: z.coerce.number().int().default(465),
  MAIL_USER: z.string().trim().default(''),
  MAIL_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().trim().default(''),
  /** Most codes in 24 hours, over all accounts, so that abuse cannot use up what the mailbox may send. */
  MAIL_DAILY_LIMIT: z.coerce.number().int().min(1).default(200),
  GOOGLE_CLIENT_ID: z.string().default(''),
  /** Online payments. Without both keys, customers simply do not see the pay button. */
  CASHFREE_APP_ID: z.string().default(''),
  CASHFREE_SECRET_KEY: z.string().default(''),
  CASHFREE_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  /** Rings the provider app on locked phones: Firebase's service account key, as base64. */
  FIREBASE_KEY: z.string().default(''),
  /** One address for all three websites: customers at /, providers at /work, admin at /admin. */
  ONE_ADDRESS: z.enum(['', 'true']).default(''),
  DATABASE_CA: z.string().default('').transform((s) => s.replaceAll('\\n', '\n')),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(15),
  /** The address of the environment that keeps our Android apps, when they are not in our own database. QA's are in Dev's. */
  APPS_AT: z.string().default(''),
  DB_LIMIT_MB: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'must be 64 hex characters'),
  TRUST_PROXY: z.coerce.number().default(0),
  SEED_ADMIN_EMAIL: z.string().default(''),
  SEED_ADMIN_PASSWORD: z.string().default(''),
}).transform((e) => ({ ...e, APP_ENV: e.APP_ENV || (e.NODE_ENV === 'production' ? 'prod' as const : 'local' as const) })).superRefine((e, c) => {
  if (e.APP_ENV === 'prod' && e.RESET_CODES === 'console') c.addIssue({ code: 'custom', path: ['RESET_CODES'], message: 'must not be console in production, because anyone could then open any account' });
  if (e.CASHFREE_APP_ID && (e.CASHFREE_ENV === 'production') !== (e.APP_ENV === 'prod')) c.addIssue({ code: 'custom', path: ['CASHFREE_ENV'], message: 'must be production in prod and sandbox everywhere else, so test money never counts as real and tests never charge anyone' });
}).safeParse({ ...process.env, PORT: process.env.X_ZOHO_CATALYST_LISTEN_PORT ?? process.env.PORT }) /* Zoho Catalyst chooses the port */;

if (!parsed.success) {
  console.error('Invalid configuration. Run `npm run setup`, or check server/.env:');
  for (const i of parsed.error.issues) console.error(`  ${i.path.join('.')}: ${i.message}`);
  process.exit(1);
}
const env = parsed.data;
export const config = {
  ...env,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  databaseUrl: env.NODE_ENV === 'test' ? env.TEST_DATABASE_URL! : env.DATABASE_URL,
  webOrigins: env.WEB_ORIGIN.split(',').map((s) => s.trim().replace(/\/$/, '')),
  appsDir: join(import.meta.dirname, env.NODE_ENV === 'test' ? '../uploads/test-apps' : '../apps'),
  accessTokenMinutes: 15,
  refreshTokenDays: 14,
};
