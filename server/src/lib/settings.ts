import { z } from 'zod';
import { rows } from '../db.ts';

const storeUrl = z.union([z.literal(''), z.url({ protocol: /^https$/, hostname: /^play\.google\.com$/, error: 'Paste the link from Google Play. It starts with https://play.google.com/' })]).default('');
const waitDays = z.number('Enter a number of days').int('Enter whole days').min(1, 'Enter 1 or more').max(365, 'Enter 365 or less').default(1);
export const settingsSchema = z.object({
  businessName: z.string().trim().min(1, 'Business name is required').max(80),
  tagline: z.string().trim().max(120),
  supportPhone: z.string().trim().max(20),
  supportEmail: z.union([z.literal(''), z.email('Enter a valid email address')]),
  address: z.string().trim().max(300),
  customerStoreUrl: storeUrl,
  providerStoreUrl: storeUrl,
  paymentsEnabled: z.boolean(),
  acceptNewProviders: z.boolean(),
  requireIdentityForApproval: z.boolean(),
  /** Rupees. A provider cannot withdraw less at once. */
  minWithdrawal: z.number('Enter an amount').min(1, 'Enter 1 or more').max(100_000).default(100),
  /** Whole days that earned money stays before it can be taken out. With 1, what came in up to last midnight can go today. */
  providerWaitDays: waitDays,
  ownerWaitDays: waitDays,
  /** Printed on bills. Empty for a business without GST. */
  gstin: z.string().trim().toUpperCase().pipe(z.union([z.literal(''), z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter the 15 characters of your GST number, or leave this empty')])).default(''),
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings: Settings = {
  businessName: 'Homiwell', tagline: 'Local Services. Made Easy.', supportPhone: '', supportEmail: '', address: '', customerStoreUrl: '', providerStoreUrl: '',
  paymentsEnabled: true, acceptNewProviders: true, requireIdentityForApproval: false, minWithdrawal: 100, providerWaitDays: 1, ownerWaitDays: 1, gstin: '',
};
export async function getSettings(): Promise<Settings> {
  const stored = await rows('SELECT key, value FROM settings');
  return { ...defaultSettings, ...Object.fromEntries(stored.map((r) => [r.key, r.value])) };
}
