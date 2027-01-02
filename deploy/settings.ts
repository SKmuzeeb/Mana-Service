// The settings of one environment: the GitHub secret APP_SETTINGS, or deploy/private/<env>.json on this computer. Never printed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Zoho Catalyst: one AppSail service per environment, all in one project. */
export const APPS = { dev: 'seva-dev', qa: 'seva-qa', prod: 'seva' };
export type Env = keyof typeof APPS;
/** Our own domain. It leads to the promoted copy of production. */
export const DOMAIN: Partial<Record<Env, string>> = { prod: 'https://homiwell.techenzo.com' };
/** The address before the company was renamed. It still works. */
const BEFORE: Partial<Record<Env, string>> = { prod: 'https://sevaconnect.techenzo.com' };
/** Dev's database keeps the Android apps of QA too, so that QA's holds only its data. Production keeps its own. */
export const APPS_IN: Partial<Record<Env, Env>> = { qa: 'dev' };
export const PROJECT = process.env.CATALYST_PROJECT_ID || '102781000000369001', ORG = process.env.CATALYST_ORG_ID || '60094972413';
export const root = join(import.meta.dirname, '..');
/** Known after the first deployment of each environment. */
export const ADDRESSES: Record<Env, string> = JSON.parse(readFileSync(join(import.meta.dirname, 'addresses.json'), 'utf8'));

export function envFrom(arg: string | undefined): Env {
  if (!arg || !Object.hasOwn(APPS, arg)) { console.error('Say which environment: dev, qa or prod'); process.exit(2); }
  return arg as Env;
}
export function settings(env: Env): Record<string, string> {
  const saved = JSON.parse(process.env.APP_SETTINGS?.trim() || readFileSync(join(import.meta.dirname, `private/${env}.json`), 'utf8'));
  if (!new URL(saved.DATABASE_URL).pathname.endsWith(`_${env}`)) throw new Error(`These settings point at the database of another environment, not ${env}`);
  const at = ADDRESSES[env], open = DOMAIN[env] ?? at;
  return {
    RESET_CODES: '', MAIL_USER: '', MAIL_PASSWORD: '', ...saved, // an empty value stops server/.env of this computer from filling it in
    NODE_ENV: 'production', APP_ENV: env, ONE_ADDRESS: 'true', TRUST_PROXY: '1',
    ...(APPS_IN[env] ? { APPS_AT: ADDRESSES[APPS_IN[env]] } : {}),
    ...(at ? { WEB_ORIGIN: [...new Set([at, at.replace('.development.', '.'), open, BEFORE[env] ?? open])].join(','), /* the second is its promoted copy */ SITE_URL: open, PROVIDER_URL: `${open}/work` } : {}),
  };
}
