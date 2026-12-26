import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const envFile = join(import.meta.dirname, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const parsed = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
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
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'must be 64 hex characters'),
  TRUST_PROXY: z.coerce.number().default(0),
  SEED_ADMIN_EMAIL: z.string().default(''),
  SEED_ADMIN_PASSWORD: z.string().default(''),
}).superRefine((e, c) => {
  if (e.NODE_ENV === 'production' && (e.SMS_PROVIDER === '' || e.SMS_PROVIDER === 'console')) c.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'must be a real provider in production, because sign-up depends on it' });
  if (e.SMS_PROVIDER === 'msg91') for (const k of ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID'] as const) if (!e[k]) c.addIssue({ code: 'custom', path: [k], message: 'is required when SMS_PROVIDER is msg91' });
}).safeParse(process.env);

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
  webOrigins: env.WEB_ORIGIN.split(',').map((s) => s.trim()),
  uploadDir: join(import.meta.dirname, env.NODE_ENV === 'test' ? '../uploads/test' : '../uploads'),
  appsDir: join(import.meta.dirname, env.NODE_ENV === 'test' ? '../uploads/test-apps' : '../apps'),
  accessTokenMinutes: 15,
  refreshTokenDays: 14,
};
