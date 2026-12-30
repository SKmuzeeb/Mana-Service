// People whom the office adds get an email with a link to choose their own password. Only the newest link of a person works, once, for seven days.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthUser } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, pool, rows, tx, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { logger } from '../logger.ts';
import { audit } from './activity.ts';
import { siteUrls } from './addresses.ts';
import { emailTaken, phoneTaken } from './codes.ts';
import { hashPassword } from './crypto.ts';
import { button, contactOf, esc, layout, mailReady, sendMail, sent } from './mail.ts';

type Type = 'customer' | 'provider' | 'owner';
const DAYS = 7, TRIES = 5;
const sign = (id: string) => createHmac('sha256', config.JWT_SECRET).update(`invite:${id}`).digest('hex').slice(0, 40);
const tokenOf = (id: string) => id.replaceAll('-', '') + sign(id);
const linkOf = async (type: Type, id: string) => `${(await siteUrls())[type === 'owner' ? 'stall' : type]}/invite/${tokenOf(id)}${type === 'owner' ? '' : '?next=/app'}`;
/** Outside production nothing is emailed, so Admin shows the link instead. */
const testing = () => config.RESET_CODES === 'console' && !config.isTest;

/** Makes a link for a profile that nobody signs in to yet. The email leaves within seconds. */
export async function invite(type: Type, p: Row, by: AuthUser | null, db: Db = pool) {
  if (p.user_id || !p.email) return;
  await insert('invites', { userType: type, profileId: p.id, email: p.email, createdBy: by?.id ?? null }, db);
}
/** Staff ask for it again. */
export async function inviteAgain(type: Type, id: string, by: AuthUser) {
  await tx(async (db) => {
    const p = await one(`SELECT id, user_id, email, full_name FROM ${type}s WHERE id = $1 FOR UPDATE`, [id], db);
    if (!p) throw notFound(type === 'customer' ? 'Customer' : type === 'owner' ? 'Owner' : 'Provider');
    if (p.user_id) throw conflict('This person can already sign in. If they forgot their password, they can choose a new one on the sign-in page.');
    if (!p.email) throw invalid('email', 'Add an email address to this profile first');
    if (await emailTaken(type, p.email, db)) throw conflict('Somebody else already signs in with this email. Change it on this profile first.');
    await wait(id, 60, db);
    await invite(type, p, by, db);
    await audit(by, 'invite', type, id, `Sent "${p.full_name}" an invitation`, undefined, db);
  });
  void sendInvites();
}
async function wait(profileId: string, seconds: number, db: Db) {
  if (await one('SELECT 1 FROM invites WHERE profile_id = $1 AND created_at > now() - make_interval(secs => $2)', [profileId, seconds], db)) throw new AppError(429, 'wait', 'An invitation was sent a moment ago. Please wait a minute.');
}
/** Somebody tries to sign up or to reset a password, but the office made their profile. They get their link again. True when there is such a profile. */
export async function inviteKnown(type: Type, by: { email?: string; phone?: string }) {
  const p = await one(`SELECT id, user_id, email FROM ${type}s WHERE user_id IS NULL AND email IS NOT NULL AND (lower(email) = lower($1) OR phone = $2) ORDER BY created_at DESC LIMIT 1`, [by.email ?? null, by.phone ?? null]);
  if (!p || (await emailTaken(type, p.email, pool))) return false;
  if (!(await one(`SELECT 1 FROM invites WHERE profile_id = $1 AND created_at > now() - interval '10 minutes'`, [p.id]))) { await invite(type, p, null); void sendInvites(); }
  return true;
}
/** No two profiles share an email, because it signs a person in. */
export async function freeEmail(type: Type, email: string, db: Db, self: { id?: string; user_id?: string | null } = {}) {
  if ((await emailTaken(type, email, db, self.user_id ?? null)) || (await one(`SELECT 1 FROM ${type}s WHERE lower(email) = lower($1) AND id IS DISTINCT FROM $2::uuid`, [email, self.id ?? null], db)))
    throw conflict(type === 'customer' ? 'A customer with this email already exists' : type === 'owner' ? 'An owner with this email already exists' : 'A provider with this email already exists', { email: type === 'customer' ? 'A customer with this email already exists' : type === 'owner' ? 'An owner with this email already exists' : 'A provider with this email already exists' });
}
/** What Admin shows on a profile without a sign-in. Null when they can sign in already. */
export async function inviteState(type: Type, p: Row) {
  if (p.user_id) return null;
  const i = await one('SELECT id, sent_at, expires_at, mail_due, mail_tries, created_at, email, expires_at < now() ran_out FROM invites WHERE profile_id = $1 ORDER BY created_at DESC LIMIT 1', [p.id]);
  if (!i) return { state: p.email ? 'none' : 'no_email' };
  const state = i.ran_out ? 'expired' : i.sent_at ? 'sent' : testing() ? 'test' : i.mail_due && i.mail_tries < TRIES ? 'sending' : 'failed';
  return { state, email: i.email, sent_at: i.sent_at, expires_at: i.expires_at, ...(state === 'test' && { link: await linkOf(type, i.id) }) };
}

async function read(token: string, db: Db = pool) {
  const m = /^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})([0-9a-f]{40})$/.exec(token), id = m?.slice(1, 6).join('-');
  if (!m || !timingSafeEqual(Buffer.from(m[6]!), Buffer.from(sign(id!)))) throw notFound('Invitation');
  const i = await one('SELECT *, expires_at < now() ran_out, EXISTS (SELECT 1 FROM invites x WHERE x.profile_id = invites.profile_id AND x.created_at > invites.created_at) old FROM invites WHERE id = $1', [id], db);
  const p = i && await one(`SELECT id, user_id, full_name, phone, email FROM ${i.user_type}s WHERE id = $1 FOR UPDATE`, [i.profile_id], db);
  if (!i || !p) throw notFound('Invitation');
  const state = p.user_id ? 'used' : i.ran_out || i.old || p.email?.toLowerCase() !== i.email.toLowerCase() ? 'expired' : 'open';
  return { i, p, type: i.user_type as Type, state };
}
export async function openInvite(type: Type, token: string) {
  const x = await read(token);
  if (x.type !== type) throw notFound('Invitation');
  return { state: x.state, name: x.p.full_name, email: x.state === 'open' ? x.i.email : null };
}
export async function renewInvite(type: Type, token: string) {
  const x = await read(token);
  if (x.type !== type || x.state === 'used') throw notFound('Invitation');
  await wait(x.p.id, 60, pool); await invite(type, x.p, null); void sendInvites();
}
export async function acceptInvite(type: Type, token: string, password: string, language: string) {
  const passwordHash = await hashPassword(password);
  return tx(async (db) => {
    const { i, p, state, type: of } = await read(token, db);
    if (of !== type) throw notFound('Invitation');
    if (state === 'used') throw conflict('This invitation was already used. Please sign in.');
    if (state === 'expired') throw conflict('This invitation is no longer valid. Ask for a new one.');
    if (await emailTaken(type, i.email, db)) throw conflict('You already have an account with this email. Please sign in.');
    const phone = p.phone && !(await phoneTaken(type, p.phone, db, { profileId: p.id })) ? p.phone : null;
    const u = await insert('users', { userType: type, fullName: p.full_name, phone, email: i.email, passwordHash, language, madeByOffice: true }, db);
    await update(`${type}s`, p.id, { userId: u.id }, db);
    await update('invites', i.id, { acceptedAt: new Date(), mailDue: false }, db);
    await audit({ id: u.id, name: p.full_name } as AuthUser, 'accept', type, p.id, 'Accepted the invitation and chose a password', undefined, db);
    return { login: i.email as string };
  });
}

const SAY = {
  owner: { subject: 'Your StallResto account is ready', title: 'Welcome to StallResto', text: 'Our office has made an account for your stall or restaurant. Choose a password, then sign in to the StallResto app to change your menu and prices and to accept orders.', points: ['New orders ring on your phone', 'Change your menu and prices yourself', 'See what you sold and what we owe you'],
    te: 'మా ఆఫీస్ మీ షాప్ కోసం అకౌంట్ తయారు చేసింది. పై బటన్ నొక్కి పాస్‌వర్డ్ పెట్టుకోండి.', hi: 'हमारे ऑफ़िस ने आपकी दुकान का अकाउंट बना दिया है। ऊपर का बटन दबाकर अपना पासवर्ड चुनें।' },
  provider: { subject: 'You are invited to work with Homiwell', title: 'Welcome to the team', text: 'Our office has made your Homiwell provider account. Choose a password, then sign in to get jobs near you, see your earnings and withdraw your money.', points: ['Jobs near you ring on your phone', 'See what you earn on every job', 'Our office is there when you need help'],
    te: 'మా ఆఫీస్ మీ కోసం హోమీవెల్ అకౌంట్ తయారు చేసింది. పై బటన్ నొక్కి పాస్‌వర్డ్ పెట్టుకోండి.', hi: 'हमारे ऑफ़िस ने आपका होमीवेल अकाउंट बना दिया है। ऊपर का बटन दबाकर अपना पासवर्ड चुनें।' },
  customer: { subject: 'Your Homiwell account is ready', title: 'Welcome to Homiwell', text: 'Our office has made an account for you. Choose a password, then sign in to book home services, follow your bookings and see your bills.', points: ['Book trusted people for work at home', 'See who is coming, and when', 'Pay safely and keep every bill'],
    te: 'మా ఆఫీస్ మీ కోసం హోమీవెల్ అకౌంట్ తయారు చేసింది. పై బటన్ నొక్కి పాస్‌వర్డ్ పెట్టుకోండి.', hi: 'हमारे ऑफ़िस ने आपका होमीवेल अकाउंट बना दिया है। ऊपर का बटन दबाकर अपना पासवर्ड चुनें।' },
};
export async function inviteMail(type: Type, to: string, name: string, link: string) {
  const s = SAY[type], contact = await contactOf(), small = 'margin:0 0 10px;font-size:14px;line-height:22px;color:#494845';
  return { to, subject: s.subject, text: `Hello ${name},\n\n${s.text}\n\nChoose your password: ${link}\n\nYou sign in with ${to}. The link works once, for ${DAYS} days. Do not share it.\n\n${s.te}\n${s.hi}\n\nIf you did not expect this, you can ignore this email.`,
    html: layout(`<p style="margin:0 0 12px;font-size:16px">Hello ${esc(name)},</p><p style="margin:0 0 18px;font-size:15px;line-height:23px;color:#494845">${s.text}</p>${button(link, 'Choose your password')}<p style="${small}">${s.te}</p><p style="${small};margin-bottom:18px">${s.hi}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8F6F2;border-radius:12px;margin:0 0 18px"><tr><td style="padding:14px 18px">${s.points.map((x) => `<p style="margin:5px 0;font-size:14px;line-height:21px"><span style="color:#855234;font-weight:bold">&#10003;</span>&nbsp; ${x}</p>`).join('')}</td></tr></table>
      <p style="margin:0;font-size:13px;line-height:20px;color:#6b6963">You sign in with <b>${esc(to)}</b>. The link works once, for ${DAYS} days. Please do not share it. If you did not expect this, you can ignore this email.</p>`, { title: s.title, pre: 'Choose your password to start.', contact }) };
}
/** Emails the invitations that wait, up to five tries each. The row is claimed first, so two servers never send the same one. */
export const sendInvites = () => send().catch((e) => logger.error({ err: e }, 'Emailing invitations failed'));
async function send() {
  if (!mailReady() && !config.isTest) return;
  const due = await rows(`UPDATE invites SET mail_tries = mail_tries + 1, mail_next = now() + interval '5 minutes' WHERE id IN (SELECT id FROM invites WHERE mail_due AND mail_tries < ${TRIES} AND mail_next <= now() AND expires_at > now() ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`);
  for (const i of due) {
    const p = await one(`SELECT full_name FROM ${i.user_type}s WHERE id = $1 AND user_id IS NULL AND lower(email) = lower($2)`, [i.profile_id, i.email]);
    try { if (p) { const m = await inviteMail(i.user_type, i.email, p.full_name, await linkOf(i.user_type, i.id)); if (config.isTest) sent.push(m); else await sendMail(m); } } catch { continue; } // sendMail has written down why
    await pool.query('UPDATE invites SET mail_due = false, sent_at = CASE WHEN $2 THEN now() END WHERE id = $1', [i.id, !!p]);
  }
}
