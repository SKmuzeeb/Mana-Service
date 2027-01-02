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
  /** Rupees in a customer's wallet for each friend who comes with their code. 0 switches inviting off. */
  inviteReward: z.number('Enter an amount').min(0, 'Enter 0 or more').max(10_000, 'Enter 10,000 or less').default(50),
  /** When the friend counts: once they have an account with a phone number, or once their first booking is done and paid. */
  inviteWhen: z.enum(['join', 'booking']).default('join'),
  /** One customer is paid for this many friends at most. */
  inviteMax: z.number('Enter a number').int('Enter a whole number').min(1, 'Enter 1 or more').max(1000, 'Enter 1,000 or less').default(20),
  customerMinWithdrawal: z.number('Enter an amount').min(1, 'Enter 1 or more').max(100_000).default(50),
  /** Cashfree sends the money by itself. It needs the keys of Cashfree Payouts on the server. */
  autoPayouts: z.boolean().default(false),
  /** Rupees. Anything bigger still waits for someone in the office. */
  autoPayoutLimit: z.number('Enter an amount').min(1, 'Enter 1 or more').max(1_000_000).default(5000),
  /** Work that was not good is done again for free within these days. 0 switches the promise off. */
  redoDays: z.number('Enter a number of days').int('Enter whole days').min(0, 'Enter 0 or more').max(60, 'Enter 60 or less').default(7),
  /** Rupees added to every visit for coming to the door. With 0 nobody sees it. Orders from shops never have it. */
  doorstepFee: z.number('Enter an amount').min(0, 'Enter 0 or more').max(10_000, 'Enter 10,000 or less').default(0),
  /** Who gets the doorstep cost: the person who comes, or Shaan. */
  doorstepToProvider: z.boolean().default(true),
  /** Added to every visit. With 0 nobody sees it. */
  gstPercent: z.number('Enter a percentage').min(0, 'Enter 0 or more').max(40, 'Enter 40 or less').default(0),
  /** Printed on bills. Empty for a business without GST. */
  gstin: z.string().trim().toUpperCase().pipe(z.union([z.literal(''), z.string().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter the 15 characters of your GST number, or leave this empty')])).default(''),
}).refine((s) => !s.gstPercent || s.gstin, { path: ['gstPercent'], message: 'Enter your GST number first. GST can only be charged with one.' });
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings: Settings = {
  businessName: 'Shaan', tagline: 'Local Services. Made Easy.', supportPhone: '', supportEmail: '', address: '', customerStoreUrl: '', providerStoreUrl: '',
  paymentsEnabled: true, acceptNewProviders: true, requireIdentityForApproval: false, minWithdrawal: 100, providerWaitDays: 1, ownerWaitDays: 1, redoDays: 7, inviteReward: 50, inviteWhen: 'join', inviteMax: 20, customerMinWithdrawal: 50, autoPayouts: false, autoPayoutLimit: 5000, doorstepFee: 0, doorstepToProvider: true, gstPercent: 0, gstin: '',
};
export async function getSettings(): Promise<Settings> {
  const stored = await rows('SELECT key, value FROM settings');
  return { ...defaultSettings, ...Object.fromEntries(stored.map((r) => [r.key, r.value])) };
}
