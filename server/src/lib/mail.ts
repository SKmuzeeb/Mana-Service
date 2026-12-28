// Email with a code, sent through any mailbox that speaks SMTP: GoDaddy, Zoho Mail, Gmail with an app password and others.
import { createTransport, type Transporter } from 'nodemailer';
import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

export const mailReady = () => !!(config.MAIL_USER && config.MAIL_PASSWORD);
/** Messages "sent" during automated tests. */
export const outbox: { to: string; code: string }[] = [];
let post: Transporter | undefined;

export interface Mail { to: string; subject: string; text: string; html: string }
const from = () => ({ name: 'Homiwell', address: config.MAIL_FROM || config.MAIL_USER });
const deliver = (m: Mail & { from: ReturnType<typeof from> }) => {
  post ??= createTransport({ host: config.MAIL_HOST, port: config.MAIL_PORT, secure: config.MAIL_PORT === 465, requireTLS: config.MAIL_PORT !== 465, auth: { user: config.MAIL_USER, pass: config.MAIL_PASSWORD }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
  return post.sendMail(m);
};
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Our look around the text of an email. */
export const layout = (inner: string, name = 'Homiwell') => `<div style="background:#F8F6F2;padding:32px 16px;font-family:Arial,sans-serif;color:#1C1C1A"><div style="max-width:440px;margin:auto;background:#fff;border:1px solid #DDD8CE;border-radius:16px;overflow:hidden"><div style="background:#0F1E3A;color:#E6BD76;padding:20px 24px;font-size:20px;font-weight:bold">${esc(name)}</div><div style="padding:24px">${inner}</div></div></div>`;
/** Bills and alerts. A failure is only a warning in the log, because an error there would send another email. */
export async function sendMail(m: Mail) {
  try { await deliver({ ...m, from: from() }); } catch (e) { logger.warn({ reason: (e as Error).message }, 'An email could not be sent'); throw e; }
}

export async function mailCode(to: string, code: string, minutes: number) {
  if (config.isTest) { outbox.push({ to, code }); return; }
  if (config.RESET_CODES === 'console') { logger.info(`Test code for ${to}: ${code}`); return; } // shown on the page too. Refused in production by config.ts
  try {
    await deliver(message(to, code, minutes));
  } catch (e) { logger.error({ reason: (e as Error).message }, 'The code could not be emailed'); throw new AppError(502, 'mail_failed', 'We could not send the code. Please try again in a minute.'); }
}
export const message = (to: string, code: string, minutes: number) => ({
  from: from(), to, subject: `${code} is your Homiwell code`,
  text: `Your Homiwell code is ${code}.\n\nType it in the app to choose a new password. It works for ${minutes} minutes.\n\nIf you did not ask for this, ignore this email. Your password stays the same. Never share this code with anyone, not even with us.`,
  html: layout(`<p style="margin:0 0 16px;font-size:16px">Use this code to choose a new password:</p><p style="margin:0 0 16px;font-size:34px;font-weight:bold;letter-spacing:8px;color:#0F1E3A">${code}</p><p style="margin:0;font-size:14px;line-height:21px;color:#494845">It works for ${minutes} minutes. If you did not ask for this, ignore this email and your password stays the same. Never share this code with anyone, not even with us.</p>`),
});
