import { z } from 'zod';
import { rows } from '../db.ts';

const storeUrl = z.union([z.literal(''), z.url({ protocol: /^https$/, hostname: /^play\.google\.com$/, error: 'Paste the link from Google Play. It starts with https://play.google.com/' })]).default('');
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
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings: Settings = {
  businessName: 'Homiwell', tagline: 'Local Services. Made Easy.', supportPhone: '', supportEmail: '', address: '', customerStoreUrl: '', providerStoreUrl: '',
  paymentsEnabled: true, acceptNewProviders: true, requireIdentityForApproval: false, minWithdrawal: 100,
};
export async function getSettings(): Promise<Settings> {
  const stored = await rows('SELECT key, value FROM settings');
  return { ...defaultSettings, ...Object.fromEntries(stored.map((r) => [r.key, r.value])) };
}
