// One-time codes sent by SMS or WhatsApp. Six digits are guessable, so every limit here matters.
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';
import { one, pool, tx, type Db, type Row } from '../db.ts';
import { AppError, invalid } from '../errors.ts';
import { logger } from '../logger.ts';
import { sendCodeBy } from './sms.ts';

/** Without an SMS service nobody can prove a number, so signing up asks for no code. */
export const smsReady = () => config.isTest ? !withoutSms.on : !!config.SMS_PROVIDER;
/** Lets the tests act like a server without SMS. */
export const withoutSms = { on: false };
/** How a code for a forgotten password is sent, or '' when only the office can help. */
export const resetWay = (): '' | 'sms' | 'whatsapp' => (config.isTest ? (withoutSms.on ? '' : 'sms') : config.RESET_CODES ? 'whatsapp' : config.SMS_PROVIDER ? 'sms' : '');

export type Purpose = 'register' | 'reset';
type Type = 'customer' | 'provider';
export const CODE_MINUTES = 10, RESEND_SECONDS = 45;
const MAX_ATTEMPTS = 5, PER_HOUR = 5;
/** Keyed, so a leaked table cannot be reversed by trying all million codes. */
const digest = (type: Type, phone: string, purpose: Purpose, code: string) => createHmac('sha256', config.JWT_SECRET).update(`${type}:${phone}:${purpose}:${code}`).digest('hex');

/**
 * Creates and sends a code. A reset for an unknown number gets the same answer as a known one, and no SMS,
 * so this cannot be used to find out who has an account.
 */
export async function sendCode(type: Type, phone: string, purpose: Purpose) {
  if (purpose === 'reset' && !resetWay()) throw new AppError(503, 'no_codes', 'Please call our office for a new password.');
  const way = (purpose === 'reset' && config.RESET_CODES) || config.SMS_PROVIDER;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const known = purpose === 'register' || !!(await one('SELECT 1 FROM users WHERE user_type = $1 AND phone = $2 AND is_active', [type, phone]));
  const row = await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`code:${phone}`]); // two taps cannot both pass the limits
    await db.query(`DELETE FROM phone_codes WHERE created_at < now() - interval '2 days'`);
    const n = (await one(`SELECT count(*) FILTER (WHERE phone = $1 AND created_at > now() - interval '1 hour') AS in_hour, ceil(extract(epoch FROM max(created_at) FILTER (WHERE phone = $1) + make_interval(secs => $2) - now()))::int AS wait, count(*) FILTER (WHERE sent AND created_at > now() - interval '1 day') AS in_day FROM phone_codes`, [phone, RESEND_SECONDS], db))!;
    if (n.wait > 0) throw new AppError(429, 'wait', 'Please wait a moment before asking for another code.');
    if (n.in_hour >= PER_HOUR) throw new AppError(429, 'rate_limited', 'Too many codes were sent to this number. Please try again in an hour.');
    if (known && n.in_day >= config.SMS_DAILY_LIMIT) { logger.error({ limit: config.SMS_DAILY_LIMIT }, 'SMS_DAILY_LIMIT reached'); throw new AppError(503, 'sms_failed', 'We could not send the code. Please try again later.'); }
    return (await one(`INSERT INTO phone_codes (user_type, phone, purpose, code_hash, sent, expires_at) VALUES ($1,$2,$3,$4,$5, now() + make_interval(mins => $6)) RETURNING id`, [type, phone, purpose, digest(type, phone, purpose, code), known, CODE_MINUTES], db))!;
  });
  const send = () => sendCodeBy(way, phone, code, CODE_MINUTES).catch(async (e) => { await pool.query('DELETE FROM phone_codes WHERE id = $1', [row.id]); throw e; });
  // For a reset, waiting for the message or reporting its failure would reveal that the account exists.
  if (purpose === 'reset') { if (known) void send().catch(() => {}); } else await send();
  const test = way === 'console' && !config.isTest;
  return { resendAfter: RESEND_SECONDS, expiresInMinutes: CODE_MINUTES, ...(test && known ? { testCode: code } : {}) };
}

/** Counts the attempt first and outside any transaction, so a failed request can never undo it. Returns the row to consume. */
export async function checkCode(type: Type, phone: string, purpose: Purpose, code: string) {
  const row = await one(`UPDATE phone_codes SET attempts = attempts + 1 WHERE id = (SELECT id FROM phone_codes WHERE user_type = $1 AND phone = $2 AND purpose = $3 ORDER BY created_at DESC LIMIT 1)
    AND attempts < $4 AND consumed_at IS NULL AND expires_at > now() RETURNING id, code_hash, attempts`, [type, phone, purpose, MAX_ATTEMPTS]);
  if (!row) throw invalid('code', 'That code has expired. Ask for a new one.');
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(digest(type, phone, purpose, code)))) throw invalid('code', row.attempts >= MAX_ATTEMPTS ? 'Too many wrong tries. Ask for a new code.' : 'That code is not right. Check the message and try again.');
  return row.id as string;
}
/** Marks a checked code as used, inside the transaction that relies on it. Each code works once. */
export async function consumeCode(id: string, db: Db) {
  if (!(await one('UPDATE phone_codes SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL RETURNING id', [id], db))) throw invalid('code', 'That code has expired. Ask for a new one.');
}
/** Whether somebody else signs in with this number, or the office already keeps a profile under it. */
export const phoneTaken = async (type: Type, phone: string, db: Db, self: { userId?: string | null; profileId?: string } = {}) =>
  !!(await one(`SELECT 1 WHERE EXISTS (SELECT 1 FROM users WHERE user_type = $1 AND phone = $2 AND id IS DISTINCT FROM $3::uuid) OR EXISTS (SELECT 1 FROM ${type}s WHERE phone = $2 AND user_id IS NULL AND id IS DISTINCT FROM $4::uuid)`, [type, phone, self.userId ?? null, self.profileId ?? null], db));
export const emailTaken = async (type: Type, email: string, db: Db, userId: string | null = null) =>
  !!(await one('SELECT 1 FROM users WHERE user_type = $1 AND lower(email) = lower($2) AND id IS DISTINCT FROM $3::uuid', [type, email, userId], db));

/**
 * When the phone number or email on a profile changes, the sign-in moves with it. Otherwise whoever holds the old SIM could reset the password.
 * A number that somebody else signs in with may still be the one to call. It then does not sign this person in, their email does.
 */
export async function moveLogin(type: Type, before: Row, after: Row, db: Db, by: 'staff' | 'self') {
  const newPhone = before.phone !== after.phone, newEmail = (before.email ?? null) !== (after.email ?? null);
  if (!after.user_id || (!newPhone && !newEmail)) return;
  const u = (await one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [after.user_id], db))!;
  let { phone, email } = u;
  if (newEmail) {
    email = after.email ?? null;
    if (email && (await emailTaken(type, email, db, u.id))) throw invalid('email', 'An account with this email already exists');
  }
  if (newPhone) {
    phone = after.phone ?? null;
    if (phone && (await phoneTaken(type, phone, db, { userId: u.id, profileId: after.id }))) {
      if (!email) throw invalid('phone', 'An account with this phone number already exists');
      phone = null;
    }
  }
  if (!phone && !email) throw invalid(newEmail ? 'email' : 'phone', 'This is needed to sign in, so it cannot be empty');
  // Google opens an account that the office made by its email. An email that the person typed themselves is not proof enough for that.
  await db.query('UPDATE users SET phone = $2, phone_verified_at = CASE WHEN phone IS NOT DISTINCT FROM $2 THEN phone_verified_at END, email = $3, made_by_office = made_by_office AND NOT $4 WHERE id = $1', [u.id, phone, email, by === 'self' && newEmail]);
  if (by === 'staff' && ((u.phone && u.phone !== phone) || (u.email && u.email !== email))) await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
}
