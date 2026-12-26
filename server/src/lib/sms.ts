import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

/** Messages "sent" during automated tests. */
export const outbox: { phone: string; code: string }[] = [];
type Send = (phone: string, code: string, minutes: number) => Promise<void>;

const providers: Record<string, Send> = {
  /** Test mode: nothing is sent. The code is shown on the page and in the API log. Refused in production by config.ts. */
  console: async (phone, code) => { logger.info(`Test SMS to ${phone}: your code is ${code}`); },
  /** https://docs.msg91.com/otp/sendotp. The code is ours, so MSG91 only delivers it. */
  msg91: async (phone, code, minutes) => {
    const q = new URLSearchParams({ template_id: config.MSG91_TEMPLATE_ID, mobile: `91${phone}`, otp: code, otp_expiry: String(minutes), realTimeResponse: '1' });
    const r = await fetch(`https://control.msg91.com/api/v5/otp?${q}`, { method: 'POST', headers: { authkey: config.MSG91_AUTH_KEY, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000) });
    const body = (await r.json().catch(() => null)) as { type?: string; message?: string } | null;
    if (!r.ok || body?.type !== 'success') throw new Error(`MSG91 answered ${r.status}: ${body?.message ?? 'no message'}`); // errors can arrive with status 200
  },
};
export async function sendCodeSms(phone: string, code: string, minutes: number) {
  if (config.isTest) { outbox.push({ phone, code }); return; }
  const send = providers[config.SMS_PROVIDER];
  if (!send) { logger.error('SMS_PROVIDER is not set, so no code was sent'); throw unavailable(); }
  try { await send(phone, code, minutes); } catch (e) { logger.error({ reason: (e as Error).message }, 'SMS could not be sent'); throw unavailable(); }
}
const unavailable = () => new AppError(502, 'sms_failed', 'We could not send the code. Please try again in a minute.');
