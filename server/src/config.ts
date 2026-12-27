import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const envFile = join(import.meta.dirname, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const parsed = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Where this copy runs. Test SMS codes are never allowed in prod. */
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
  SMS_PROVIDER: z.enum(['', 'console', 'msg91']).default(''),
  SMS_DAILY_LIMIT: z.coerce.number().int().min(1).default(500),
  MSG91_AUTH_KEY: z.string().default(''),
  MSG91_TEMPLATE_ID: z.string().default(''),
  /** How a code for a forgotten password travels. Empty: the way of SMS_PROVIDER, and without that people call the office. Signing up never uses this. */
  RESET_CODES: z.enum(['', 'console', 'whatsapp']).default(''),
  /** WhatsApp Cloud API of Meta: the id of the sending number, a permanent token, and the approved "Authentication" template. */
  WHATSAPP_PHONE_ID: z.string().regex(/^\d*$/, 'must be the number id from Meta, digits only').default(''),
  WHATSAPP_TOKEN: z.string().default(''),
  WHATSAPP_TEMPLATE: z.string().default('password_code'),
  WHATSAPP_LANGUAGE: z.string().default('en'),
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
  DB_LIMIT_MB: z.coerce.number().int().min(0).default(0),
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'must be 64 hex characters'),
  TRUST_PROXY: z.coerce.number().default(0),
  SEED_ADMIN_EMAIL: z.string().default(''),
  SEED_ADMIN_PASSWORD: z.string().default(''),
}).transform((e) => ({ ...e, APP_ENV: e.APP_ENV || (e.NODE_ENV === 'production' ? 'prod' as const : 'local' as const) })).superRefine((e, c) => {
  if (e.APP_ENV === 'prod' && e.SMS_PROVIDER === 'console') c.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'must not be console in production, because it shows codes to anyone' });
  if (e.APP_ENV === 'prod' && e.RESET_CODES === 'console') c.addIssue({ code: 'custom', path: ['RESET_CODES'], message: 'must not be console in production, because anyone could then open any account' });
  if (e.RESET_CODES === 'whatsapp') for (const k of ['WHATSAPP_PHONE_ID', 'WHATSAPP_TOKEN'] as const) if (!e[k]) c.addIssue({ code: 'custom', path: [k], message: 'is required when RESET_CODES is whatsapp' });
  if (e.APP_ENV === 'prod' && !e.SMS_PROVIDER && !e.GOOGLE_CLIENT_ID) c.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'or GOOGLE_CLIENT_ID is needed in production, because sign-up depends on one of them' });
  if (e.CASHFREE_APP_ID && (e.CASHFREE_ENV === 'production') !== (e.APP_ENV === 'prod')) c.addIssue({ code: 'custom', path: ['CASHFREE_ENV'], message: 'must be production in prod and sandbox everywhere else, so test money never counts as real and tests never charge anyone' });
  if (e.SMS_PROVIDER === 'msg91') for (const k of ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] as const) if (!e[k]) c.addIssue({ code: 'custom', path: [k], message: 'is required when SMS_PROVIDER is msg91' });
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
