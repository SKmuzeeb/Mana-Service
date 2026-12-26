import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { endSession, loadUser, refreshSession, startSession, type AuthUser, type Site } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, pool, rows, tx, update } from '../db.ts';
import { AppError, badRequest, forbidden, invalid } from '../errors.ts';
import { email, optEmail, optUpload, password, phone, route, text, uuid } from '../http.ts';
import { audit, notifyTeam } from '../lib/activity.ts';
import { hashPassword, verifyPassword } from '../lib/crypto.ts';
import { checkCode, consumeCode, sendCode } from '../lib/phone-codes.ts';
import { getSettings } from '../lib/settings.ts';

const strict = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, skip: () => config.isTest,
  message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } } });
/** Shared mobile networks put many people behind one address, so this only stops scripted sign-ups. */
const signUps = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many new accounts from this network. Please try again later.' } } });
const codes = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many codes were asked for from this network. Please try again later.' } } });
const decoy = await hashPassword(randomUUID());

async function signIn(type: 'admin' | 'customer' | 'provider', where: string, value: string, pass: string) {
  const u = await one(`SELECT * FROM users WHERE user_type = $1 AND ${where} = $2`, [type, value]);
  const ok = await verifyPassword(u?.password_hash ?? decoy, pass); // same work whether or not the account exists
  if (u?.locked_until && u.locked_until > new Date()) throw new AppError(429, 'locked', 'Too many failed attempts. Try again in 15 minutes.');
  if (!u || !ok) {
    if (u) await pool.query(`UPDATE users SET failed_attempts = CASE WHEN failed_attempts >= 7 THEN 0 ELSE failed_attempts + 1 END,
      locked_until = CASE WHEN failed_attempts >= 7 THEN now() + interval '15 minutes' END WHERE id = $1`, [u.id]);
    throw new AppError(401, 'invalid_credentials', type === 'admin' ? 'That email and password do not match' : 'That phone number and password do not match');
  }
  if (!u.is_active) throw forbidden('This account has been deactivated. Contact your administrator.');
  return u;
}
export const me = (u: AuthUser) => ({ id: u.id, type: u.type, name: u.name, email: u.email, phone: u.phone, avatarUrl: u.avatarUrl, language: u.language, role: u.roleName, roleKey: u.roleKey, permissions: [...u.permissions], profileId: u.profileId, profileStatus: u.profileStatus });

route('post', '/auth/login', { tag: 'Auth', summary: 'Admin sign-in', use: [strict], body: z.object({ email, password: z.string().min(1, 'Enter your password').max(128) }) }, async ({ body, req, res }) => {
  const u = await signIn('admin', 'lower(email)', body.email, body.password);
  res.locals.ok = true;
  const tokens = await startSession(u, req, res);
  await audit({ id: u.id, name: u.full_name } as AuthUser, 'login', 'user', u.id, 'Signed in', undefined, pool, req.ip);
  return tokens;
});
route('post', '/auth/mobile/login', { tag: 'Auth', summary: 'Customer or provider sign-in (mobile apps)', use: [strict], body: z.object({ type: z.enum(['customer', 'provider']), phone, password: z.string().min(1).max(128) }) },
  async ({ body, req, res }) => startSession(await signIn(body.type, 'phone', body.phone, body.password), req, res));

const code = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
const appUser = z.enum(['customer', 'provider']);
route('post', '/auth/code', { tag: 'Auth', summary: 'Send a 6-digit code by SMS, before registering or resetting a password', use: [codes], body: z.object({ type: appUser.default('customer'), phone, purpose: z.enum(['register', 'reset']) }) },
  async ({ body, res }) => { res.locals.ok = true; return sendCode(body.type, body.phone, body.purpose); });
route('post', '/auth/password/reset', { tag: 'Auth', summary: 'Set a new password with a code. Signs out every device.', use: [strict], body: z.object({ type: appUser.default('customer'), phone, code, newPassword: password }) }, async ({ body }) => {
  const id = await checkCode(body.type, body.phone, 'reset', body.code);
  const passwordHash = await hashPassword(body.newPassword);
  await tx(async (db) => {
    await consumeCode(id, db);
    const u = await one(`UPDATE users SET password_hash = $3, phone_verified_at = coalesce(phone_verified_at, now()), failed_attempts = 0, locked_until = NULL WHERE user_type = $1 AND phone = $2 AND is_active RETURNING id`, [body.type, body.phone, passwordHash], db);
    if (!u) throw invalid('code', 'That code has expired. Ask for a new one.');
    await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
  });
});

const registration = z.object({ code, fullName: text(100, 'Name'), phone, email: optEmail, password, locationId: uuid.nullish(), language: z.enum(['en', 'te', 'hi']).default('en') });
// If staff already created a customer with this phone, the new account takes over that profile and its bookings.
// That is safe only because the code has just proved that this person holds the number.
const registerCustomer = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof registration>; req: Request; res: Response }) => {
  const verified = await checkCode('customer', body.phone, 'register', body.code);
  return tx(async (db) => {
    await consumeCode(verified, db);
    const u = await insert('users', { userType: 'customer', fullName: body.fullName, phone: body.phone, phoneVerifiedAt: new Date(), email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    const linked = await one('UPDATE customers SET user_id = $1, full_name = $2, email = coalesce($3, email), location_id = coalesce($4, location_id) WHERE phone = $5 AND user_id IS NULL RETURNING id', [u.id, body.fullName, body.email ?? null, body.locationId ?? null, body.phone], db);
    if (!linked) await insert('customers', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email, locationId: body.locationId }, db);
    return startSession(u, req, res, db, site);
  });
};
route('post', '/auth/register/customer', { tag: 'Auth', summary: 'Create a customer account (mobile app)', use: [strict, signUps], body: registration }, registerCustomer());

const application = registration.extend({ experienceYears: z.number().int().min(0).max(70).default(0), bio: z.string().trim().max(1000).default(''), address: z.string().trim().max(300).default('') });
/** A provider added by staff keeps that profile, and its approval. The code has proved that the number is theirs. */
const registerProvider = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof application>; req: Request; res: Response }) => {
  const verified = await checkCode('provider', body.phone, 'register', body.code);
  return tx(async (db) => {
    await consumeCode(verified, db);
    const known = await one('SELECT id, full_name FROM providers WHERE phone = $1 AND user_id IS NULL FOR UPDATE', [body.phone], db);
    if (!known && !(await getSettings()).acceptNewProviders) throw forbidden('Mana Services is not accepting new providers right now');
    const u = await insert('users', { userType: 'provider', fullName: known?.full_name ?? body.fullName, phone: body.phone, phoneVerifiedAt: new Date(), email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    if (known) await update('providers', known.id, { userId: u.id }, db);
    else {
      const p = await insert('providers', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email, locationId: body.locationId, experienceYears: body.experienceYears, bio: body.bio, address: body.address }, db);
      await notifyTeam('providers.approve', { type: 'provider', title: 'New provider application', body: `${body.fullName} is waiting for approval`, link: `/providers/${p.id}` }, db);
    }
    return startSession(u, req, res, db, site);
  });
};
route('post', '/auth/register/provider', { tag: 'Auth', summary: 'Apply as a service provider (mobile app)', use: [strict, signUps], body: application }, registerProvider());

/* The websites: the same accounts, with the refresh token in an httpOnly cookie instead of the body. */
route('post', '/auth/site/register', { tag: 'Auth', summary: 'Create a customer account (website)', use: [strict, signUps], body: registration }, registerCustomer('customer'));
route('post', '/auth/partner/register', { tag: 'Auth', summary: 'Apply as a service provider (website)', use: [strict, signUps], body: application }, registerProvider('provider'));
for (const [path, type] of [['site', 'customer'], ['partner', 'provider']] as const) {
  route('post', `/auth/${path}/login`, { tag: 'Auth', summary: `Sign-in on the ${type} website`, use: [strict], body: z.object({ phone, password: z.string().min(1, 'Enter your password').max(128) }) },
    async ({ body, req, res }) => { res.locals.ok = true; return startSession(await signIn(type, 'phone', body.phone, body.password), req, res, pool, type); });
  route('post', `/auth/${path}/refresh`, { tag: 'Auth', summary: `Get a new access token on the ${type} website` }, ({ req, res }) => { res.locals.ok = true; return refreshSession(req, res, type); });
  route('post', `/auth/${path}/logout`, { tag: 'Auth', summary: `End this session on the ${type} website` }, async ({ req, res }) => { await endSession(req, res, type); });
}
route('post', '/auth/refresh', { tag: 'Auth', summary: 'Get a new access token' }, ({ req, res }) => { res.locals.ok = true; return refreshSession(req, res); });
route('post', '/auth/logout', { tag: 'Auth', summary: 'End this session' }, async ({ req, res }) => { await endSession(req, res); });

/* ---------- own account (admin) ---------- */
route('get', '/admin/me', { tag: 'Account', summary: 'Signed-in admin', auth: 'admin' }, ({ user }) => me(user));
route('patch', '/admin/me', { tag: 'Account', summary: 'Update own profile', auth: 'admin', body: z.object({ fullName: text(100, 'Name').optional(), phone: z.union([z.literal('').transform(() => null), phone]).optional(), avatarUrl: optUpload, language: z.string().max(3).optional() }) }, async ({ body, user }) => {
  await update('users', user.id, body);
  return me((await loadUser(user.id, user.sessionId))!);
});
for (const type of ['admin', 'customer', 'provider'] as const) route('post', `/${type}/me/password`, { tag: type === 'admin' ? 'Account' : type === 'customer' ? 'Customer app' : 'Provider app', summary: 'Change own password', auth: type, use: [strict], body: z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword: password }) }, async ({ body, user, req }) => {
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (!(await verifyPassword(u!.password_hash, body.currentPassword))) throw invalid('currentPassword', 'That is not your current password');
  await update('users', user.id, { passwordHash: await hashPassword(body.newPassword) });
  await pool.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [user.id, user.sessionId]);
  if (type === 'admin') await audit(user, 'password_change', 'user', user.id, 'Changed their password', undefined, pool, req.ip);
});
route('get', '/admin/me/sessions', { tag: 'Account', summary: 'Own active sessions', auth: 'admin' }, ({ user }) =>
  rows('SELECT id, user_agent, ip, created_at, rotated_at last_seen_at, id = $2 is_current FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY rotated_at DESC LIMIT 20', [user.id, user.sessionId]));
route('delete', '/admin/me/sessions/:id', { tag: 'Account', summary: 'Sign out another device', auth: 'admin' }, async ({ user, params }) => {
  await pool.query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2', [params.id, user.id]);
});

/* ---------- uploads ---------- */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('file');
route('post', '/admin/uploads', { tag: 'Uploads', summary: 'Upload an image (multipart field `file`: JPEG, PNG or WebP up to 8 MB)', auth: 'admin' }, async ({ req, res, user }) => {
  // Parsed only after authentication, so anonymous callers cannot make the server buffer files.
  await new Promise<void>((ok, fail) => upload(req, res, (e: unknown) => (e ? fail(e) : ok())));
  if (![...user.permissions].some((p) => p.endsWith('.manage'))) throw forbidden();
  if (!req.file) throw badRequest('Choose an image to upload');
  const name = `${randomUUID()}.webp`;
  try {
    const img = sharp(req.file.buffer, { limitInputPixels: 50_000_000 });
    const meta = await img.metadata(); // reads the real content, not the file name
    if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) throw new Error('format');
    // Re-encoding strips embedded scripts and private EXIF data such as GPS position.
    await img.rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(join(config.uploadDir, name));
  } catch {
    throw badRequest('That file is not a JPEG, PNG or WebP image');
  }
  return { url: `/uploads/${name}` };
});
