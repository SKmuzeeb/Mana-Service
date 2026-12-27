import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

/** Messages "sent" during automated tests. */
export const outbox: { phone: string; code: string }[] = [];
type Send = (phone: string, code: string, minutes: number) => Promise<void>;

export const ways: Record<string, Send> = {
  /** Test mode: nothing is sent. The code is shown on the page and in the API log. Refused in production by config.ts. */
  console: async (phone, code) => { logger.info(`Test code for ${phone}: ${code}`); },
  /** https://docs.msg91.com/otp/sendotp. The code is ours, so MSG91 only delivers it. */
  msg91: async (phone, code, minutes) => {
    const q = new URLSearchParams({ template_id: config.MSG91_TEMPLATE_ID, mobile: `91${phone}`, otp: code, otp_expiry: String(minutes), realTimeResponse: '1' });
    const r = await fetch(`https://control.msg91.com/api/v5/otp?${q}`, { method: 'POST', headers: { authkey: config.MSG91_AUTH_KEY, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000) });
    const body = (await r.json().catch(() => null)) as { type?: string; message?: string } | null;
    if (!r.ok || body?.type !== 'success') throw new Error(`MSG91 answered ${r.status}: ${body?.message ?? 'no message'}`); // errors can arrive with status 200
  },
  /** https://developers.facebook.com/docs/whatsapp (authentication templates). The code goes in twice: in the text and behind the "Copy code" button. */
  whatsapp: async (phone, code) => {
    const parameters = [{ type: 'text', text: code }];
    const r = await fetch(`https://graph.facebook.com/v27.0/${config.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST', headers: { authorization: `Bearer ${config.WHATSAPP_TOKEN}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: `+91${phone}`, type: 'template', template: { name: config.WHATSAPP_TEMPLATE, language: { code: config.WHATSAPP_LANGUAGE }, components: [{ type: 'body', parameters }, { type: 'button', sub_type: 'url', index: '0', parameters }] } }),
    });
    const body = (await r.json().catch(() => null)) as { messages?: { id: string }[]; error?: { code?: number; message?: string } } | null;
    if (!r.ok || !body?.messages?.[0]?.id) throw new Error(`WhatsApp answered ${r.status}: ${body?.error?.code ?? ''} ${body?.error?.message ?? 'no message'}`);
  },
};
export async function sendCodeBy(way: string, phone: string, code: string, minutes: number) {
  if (config.isTest) { outbox.push({ phone, code }); return; }
  const send = ways[way];
  if (!send) { logger.error('No way to send codes is set, so no code was sent'); throw unavailable(); }
  try { await send(phone, code, minutes); } catch (e) { logger.error({ reason: (e as Error).message }, 'The code could not be sent'); throw unavailable(); }
}
const unavailable = () => new AppError(502, 'sms_failed', 'We could not send the code. Please try again in a minute.');
