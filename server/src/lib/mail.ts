// Email with a code, sent through any mailbox that speaks SMTP: GoDaddy, Zoho Mail, Gmail with an app password and others.
import { createTransport, type Transporter } from 'nodemailer';
import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';
import { LOGO } from './mail-logo.ts';
import { getSettings } from './settings.ts';

export const mailReady = () => !!(config.MAIL_USER && config.MAIL_PASSWORD);
/** Messages "sent" during automated tests. */
export const outbox: { to: string; code: string }[] = [], sent: Mail[] = [];
const LOGO_ID = 'logo@homiwell';
let post: Transporter | undefined;

export interface Mail { to: string; subject: string; text: string; html: string }
const from = () => ({ name: 'Homiwell', address: config.MAIL_FROM || config.MAIL_USER });
const deliver = (m: Mail & { from: ReturnType<typeof from> }) => {
  post ??= createTransport({ host: config.MAIL_HOST, port: config.MAIL_PORT, secure: config.MAIL_PORT === 465, requireTLS: config.MAIL_PORT !== 465, auth: { user: config.MAIL_USER, pass: config.MAIL_PASSWORD }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
  return post.sendMail({ ...m, attachments: [{ filename: 'homiwell.png', content: LOGO, contentType: 'image/png', cid: LOGO_ID, contentDisposition: 'inline' as const }] });
};
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export interface Contact { phone: string; email: string; address: string }
export const contactOf = async (): Promise<Contact | undefined> => getSettings().then((s) => ({ phone: s.supportPhone, email: s.supportEmail, address: s.address }), () => undefined);
export const button = (link: string, text: string) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="background:#FF9F1C;border-radius:10px"><a href="${esc(link)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:bold;color:#00607A;text-decoration:none">${esc(text)}</a></td></tr></table>`;
/** The one design of every email: our logo and name, a title, the text, and how to reach us. Tables and inline styles, because mail programs know little else. */
export function layout(inner: string, { name = 'Homiwell', title, pre, contact, note = 'This email was sent by Homiwell about your account.' }: { name?: string; title?: string; /** Shown beside the subject in the inbox. */ pre?: string; contact?: Contact; note?: string } = {}) {
  const reach = [contact?.phone && `<a href="tel:${esc(contact.phone)}" style="color:#00607A">${esc(contact.phone)}</a>`, contact?.email && `<a href="mailto:${esc(contact.email)}" style="color:#00607A">${esc(contact.email)}</a>`].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#F8F6F2">${pre ? `<div style="display:none;max-height:0;overflow:hidden">${esc(pre)}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F6F2;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C1C1A"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #DDD8CE;border-radius:16px">
<tr><td style="background:#00607A;border-radius:15px 15px 0 0;padding:20px 26px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="cid:${LOGO_ID}" width="180" height="36" alt="Homiwell" style="display:block;border:0;font-size:22px;font-weight:bold;color:#ffffff"></td>${name === 'Homiwell' ? '' : `<td style="padding-left:14px;font-size:18px;font-weight:bold;color:#ffffff">${esc(name)}</td>`}</tr></table></td></tr>
<tr><td style="background:#FF9F1C;height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:28px 26px 26px">${title ? `<h1 style="margin:0 0 16px;font-size:23px;line-height:30px;color:#00607A">${esc(title)}</h1>` : ''}${inner}</td></tr>
<tr><td style="border-top:1px solid #EEEAE2;padding:18px 26px;font-size:12px;line-height:19px;color:#6b6963">${reach ? `Need help? ${reach}<br>` : ''}${contact?.address ? `${esc(contact.address)}<br>` : ''}${esc(note)}</td></tr></table></td></tr></table></body></html>`;
}
/** Bills and alerts. A failure is only a warning in the log, because an error there would send another email. */
export async function sendMail(m: Mail) {
  try { await deliver({ ...m, from: from() }); } catch (e) { logger.warn({ reason: (e as Error).message }, 'An email could not be sent'); throw e; }
}

export async function mailCode(to: string, code: string, minutes: number) {
  if (config.isTest) { outbox.push({ to, code }); return; }
  if (config.RESET_CODES === 'console') { logger.info(`Test code for ${to}: ${code}`); return; } // shown on the page too. Refused in production by config.ts
  try {
    await deliver(message(to, code, minutes, await contactOf()));
  } catch (e) { logger.error({ reason: (e as Error).message }, 'The code could not be emailed'); throw new AppError(502, 'mail_failed', 'We could not send the code. Please try again in a minute.'); }
}
export const message = (to: string, code: string, minutes: number, contact?: Contact) => ({
  from: from(), to, subject: `${code} is your Homiwell code`,
  text: `Your Homiwell code is ${code}.\n\nType it in the app to choose a new password. It works for ${minutes} minutes.\n\nIf you did not ask for this, ignore this email. Your password stays the same. Never share this code with anyone, not even with us.`,
  html: layout(`<p style="margin:0 0 16px;font-size:15px;line-height:23px;color:#494845">Type this code to choose a new password.</p><p style="margin:0 0 18px;padding:18px;background:#F8F6F2;border:1px solid #DDD8CE;border-radius:12px;text-align:center;font-size:34px;font-weight:bold;letter-spacing:9px;color:#00607A">${code}</p><p style="margin:0;font-size:14px;line-height:22px;color:#494845">It works for ${minutes} minutes. If you did not ask for this, ignore this email and your password stays the same. <b>Never share this code with anyone, not even with us.</b></p>`, { title: 'Your code', pre: `It works for ${minutes} minutes.`, contact }),
});
