import { randomInt, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import sharp from 'sharp';
import { heavy } from '../lib/heavy.ts';
import { z } from 'zod';
import { endSession, loadUser, refreshSession, startSession, type AuthUser, type Site } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, pool, rows, tx, update } from '../db.ts';
import { AppError, badRequest, conflict, forbidden, invalid, notFound } from '../errors.ts';
import { email, optEmail, optUpload, password, phone, route, text, uuid } from '../http.ts';
import { audit, notifyTeam } from '../lib/activity.ts';
import { hashPassword, verifyPassword } from '../lib/crypto.ts';
import { checkCode, consumeCode, emailTaken, phoneTaken, sendCode, smsReady } from '../lib/phone-codes.ts';
import { challenge, credential, makePass, proof, verifyGoogle, whoIs, type GoogleUser } from '../lib/google.ts';
import { getSettings } from '../lib/settings.ts';
import { saveFile } from '../lib/storage.ts';

const strict = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, skip: () => config.isTest,
  message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } } });
/** Shared mobile networks put many people behind one address, so this only stops scripted sign-ups. */
const signUps = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many new accounts from this network. Please try again later.' } } });
const codes = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many codes were asked for from this network. Please try again later.' } } });
const decoy = await hashPassword(randomUUID());

async function signIn(type: 'admin' | 'customer' | 'provider', where: 'lower(email)' | 'phone', value: string, pass: string) {
  const u = await one(`SELECT * FROM users WHERE user_type = $1 AND ${where} = $2`, [type, value]);
  const ok = await verifyPassword(u?.password_hash ?? decoy, pass); // same work whether or not the account exists
  if (u?.locked_until && u.locked_until > new Date()) throw new AppError(429, 'locked', 'Too many failed attempts. Try again in 15 minutes.');
  if (!u || !ok) {
    if (u) await pool.query(`UPDATE users SET failed_attempts = CASE WHEN failed_attempts >= 7 THEN 0 ELSE failed_attempts + 1 END,
      locked_until = CASE WHEN failed_attempts >= 7 THEN now() + interval '15 minutes' END WHERE id = $1`, [u.id]);
    throw new AppError(401, 'invalid_credentials', where !== 'phone' ? 'That email and password do not match' : 'That phone number and password do not match');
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
/** An email address, or the phone number that older accounts signed up with. Apps from before email sign-in send `phone`. */
const login = z.object({ login: z.string().trim().max(254).optional(), phone: z.string().trim().max(20).optional(), password: z.string().min(1, 'Enter your password').max(128) }).transform((b, ctx) => {
  const typed = b.login ?? b.phone ?? '', byEmail = typed.includes('@'), r = (byEmail ? email : phone).safeParse(typed);
  if (!r.success) { ctx.addIssue({ code: 'custom', path: [b.login === undefined ? 'phone' : 'login'], message: byEmail ? 'Enter a valid email address' : b.login === undefined ? 'Enter a 10-digit Indian mobile number' : 'Enter your email address, or your 10-digit mobile number' }); return z.NEVER; }
  return { where: byEmail ? 'lower(email)' as const : 'phone' as const, value: r.data, password: b.password };
});
route('post', '/auth/mobile/login', { tag: 'Auth', summary: 'Customer or provider sign-in with an email address or phone number (mobile apps)', use: [strict], body: z.object({ type: z.enum(['customer', 'provider']) }).loose().pipe(z.intersection(z.object({ type: z.enum(['customer', 'provider']) }), login)) },
  async ({ body, req, res }) => startSession(await signIn(body.type, body.where, body.value, body.password), req, res));

const code = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
const appUser = z.enum(['customer', 'provider']);
route('post', '/auth/code', { tag: 'Auth', summary: 'Send a 6-digit code by SMS or WhatsApp, before registering or resetting a password', use: [codes], body: z.object({ type: appUser.default('customer'), phone, purpose: z.enum(['register', 'reset']) }) },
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

const OFFICE_HAS_IT = 'Our office already has this number. Please call us and we will give you a password.';
/** With SMS, the code proves the number. Without it the number is only typed, so it never opens a profile that staff created. */
async function proveNumber(type: 'customer' | 'provider', number: string, given?: string) {
  if (smsReady()) return checkCode(type, number, 'register', given ?? '');
  if (await one('SELECT 1 FROM users WHERE user_type = $1 AND phone = $2', [type, number])) throw invalid('phone', 'An account with this phone number already exists');
  if (await phoneTaken(type, number, pool)) throw invalid('phone', OFFICE_HAS_IT);
  return null;
}
const EMAIL_USED = 'An account with this email already exists';
const optPhone = z.union([z.literal('').transform(() => null), phone]).nullish();
const person = z.object({ code: code.optional(), fullName: text(100, 'Name'), phone: optPhone, email: optEmail, password, locationId: uuid.nullish(), language: z.enum(['en', 'te', 'hi']).default('en') });
/** An email address is enough for a customer. Apps from before email sign-up send only a phone number. */
const registration = person.refine((b) => b.email || b.phone, { path: ['email'], message: 'Enter your email address' });
// If staff already created a customer with this phone, the new account takes over that profile and its bookings.
// That is safe only because the code has just proved that this person holds the number.
const registerCustomer = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof registration>; req: Request; res: Response }) => {
  const verified = body.phone ? await proveNumber('customer', body.phone, body.code) : null;
  return tx(async (db) => {
    if (body.email && (await emailTaken('customer', body.email, db))) throw invalid('email', EMAIL_USED);
    if (verified) await consumeCode(verified, db);
    const u = await insert('users', { userType: 'customer', fullName: body.fullName, phone: body.phone, phoneVerifiedAt: verified ? new Date() : null, email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    const linked = verified && await one('UPDATE customers SET user_id = $1, full_name = $2, email = coalesce($3, email), location_id = coalesce($4, location_id) WHERE phone = $5 AND user_id IS NULL RETURNING id', [u.id, body.fullName, body.email ?? null, body.locationId ?? null, body.phone], db);
    if (!linked) await insert('customers', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email, locationId: body.locationId }, db);
    return startSession(u, req, res, db, site);
  });
};
route('post', '/auth/register/customer', { tag: 'Auth', summary: 'Create a customer account (mobile app)', use: [strict, signUps], body: registration }, registerCustomer());

const application = person.extend({ phone, experienceYears: z.number().int().min(0).max(70).default(0), bio: z.string().trim().max(1000).default(''), address: z.string().trim().max(300).default('') });
/** A provider added by staff keeps that profile, and its approval. The code has proved that the number is theirs. */
const registerProvider = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof application>; req: Request; res: Response }) => {
  const verified = await proveNumber('provider', body.phone, body.code);
  return tx(async (db) => {
    if (body.email && (await emailTaken('provider', body.email, db))) throw invalid('email', EMAIL_USED);
    if (verified) await consumeCode(verified, db);
    const known = verified ? await one('SELECT id, full_name FROM providers WHERE phone = $1 AND user_id IS NULL FOR UPDATE', [body.phone], db) : undefined;
    if (!known && !(await getSettings()).acceptNewProviders) throw forbidden('Homiwell is not accepting new providers right now');
    const u = await insert('users', { userType: 'provider', fullName: known?.full_name ?? body.fullName, phone: body.phone, phoneVerifiedAt: verified ? new Date() : null, email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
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
  route('post', `/auth/${path}/login`, { tag: 'Auth', summary: `Sign-in on the ${type} website`, use: [strict], body: login },
    async ({ body, req, res }) => { res.locals.ok = true; return startSession(await signIn(type, body.where, body.value, body.password), req, res, pool, type); });
  route('post', `/auth/${path}/refresh`, { tag: 'Auth', summary: `Get a new access token on the ${type} website` }, ({ req, res }) => { res.locals.ok = true; return refreshSession(req, res, type); });
  route('post', `/auth/${path}/logout`, { tag: 'Auth', summary: `End this session on the ${type} website` }, async ({ req, res }) => { await endSession(req, res, type); });
}
route('post', '/auth/refresh', { tag: 'Auth', summary: 'Get a new access token' }, ({ req, res }) => { res.locals.ok = true; return refreshSession(req, res); });
route('post', '/auth/logout', { tag: 'Auth', summary: 'End this session' }, async ({ req, res }) => { await endSession(req, res); });

/* ---------- Google ---------- */
route('post', '/auth/google', { tag: 'Auth', summary: 'Admin sign-in with Google. Only for people who already have an admin account.', use: [strict], body: z.object({ credential }) }, async ({ body, req, res }) => {
  const g = await verifyGoogle(body.credential);
  const u = await one(`SELECT * FROM users WHERE user_type = 'admin' AND lower(email) = $1`, [g.email]);
  if (!u) throw forbidden('This Google account has no access. Ask a Super Admin to add your email.');
  if (!u.is_active) throw forbidden('This account has been deactivated. Contact your administrator.');
  res.locals.ok = true;
  const tokens = await startSession(u, req, res);
  await audit({ id: u.id, name: u.full_name } as AuthUser, 'login', 'user', u.id, 'Signed in with Google', undefined, pool, req.ip);
  return tokens;
});
const joinCustomer = z.object({ proof, fullName: text(100, 'Name'), phone: optPhone, locationId: uuid.nullish(), language: z.enum(['en', 'te', 'hi']).default('en') });
const joinProvider = joinCustomer.extend({ phone, experienceYears: z.number().int().min(0).max(70).default(0) });
/**
 * The phone number is typed, not proved, so it never opens an existing account or a profile that staff created.
 * Emails on other accounts were typed too. So a match there is not a link either: they sign in with that account's password instead.
 */
const HAS_PASSWORD = 'You already have an account with this email. Please sign in with your password. If you forgot it, call our office.';
async function join(type: 'customer' | 'provider', g: GoogleUser, body: Omit<z.infer<typeof joinProvider>, 'phone' | 'proof'> & { phone?: string | null }, req: Request, res: Response, site?: Site) {
  return tx(async (db) => {
    const table = `${type}s`;
    if (type === 'provider' && !(await getSettings()).acceptNewProviders) throw forbidden('Homiwell is not accepting new providers right now');
    if (body.phone && (await one(`SELECT 1 FROM users WHERE user_type = $1 AND phone = $2`, [type, body.phone], db))) throw invalid('phone', 'An account with this phone number already exists');
    if (body.phone && (await phoneTaken(type, body.phone, db))) throw invalid('phone', 'Our office already has this number. Please call us and we will connect your account.');
    if (await emailTaken(type, g.email, db)) throw conflict(HAS_PASSWORD);
    const email = g.email;
    const u = await insert('users', { userType: type, googleSub: g.sub, fullName: body.fullName, phone: body.phone, email, language: body.language }, db);
    const p = await insert(table, { userId: u.id, fullName: body.fullName, phone: body.phone, email, locationId: body.locationId, ...(type === 'provider' ? { experienceYears: body.experienceYears } : {}) }, db);
    if (type === 'provider') await notifyTeam('providers.approve', { type: 'provider', title: 'New provider application', body: `${body.fullName} is waiting for approval`, link: `/providers/${p.id}` }, db);
    return startSession(u, req, res, db, site);
  });
}
/** Our office added this provider with this email, and Google has just proved that it is theirs. So they get that profile and its approval. */
const adopt = (g: GoogleUser) => tx(async (db) => {
  const given = await one(`UPDATE users SET google_sub = $1 WHERE user_type = 'provider' AND made_by_office AND google_sub IS NULL AND lower(email) = $2 RETURNING *`, [g.sub, g.email], db);
  if (given) return given;
  const found = await rows('SELECT id, full_name, phone FROM providers WHERE user_id IS NULL AND lower(email) = $1 FOR UPDATE', [g.email], db);
  if (found.length !== 1 || (await one(`SELECT 1 FROM users WHERE user_type = 'provider' AND (phone = $1 OR lower(email) = $2)`, [found[0]!.phone, g.email], db))) return undefined;
  const u = await insert('users', { userType: 'provider', googleSub: g.sub, fullName: found[0]!.full_name, phone: found[0]!.phone, email: g.email }, db);
  await update('providers', found[0]!.id, { userId: u.id }, db);
  return u;
});
const languages = z.enum(['en', 'te', 'hi']).default('en');
/** A new customer gets their account at once. A provider still has to give a phone number and apply. */
async function withGoogle(type: 'customer' | 'provider', p: z.infer<typeof proof>, language: z.infer<typeof languages>, req: Request, res: Response, site?: Site) {
  const g = await whoIs(type, p);
  const u = (await one('SELECT * FROM users WHERE user_type = $1 AND google_sub = $2', [type, g.sub])) ?? (type === 'provider' ? await adopt(g) : undefined);
  res.locals.ok = true;
  if (!u && type === 'customer') return join('customer', g, { fullName: (g.name.trim() || g.email.split('@')[0]!).slice(0, 100), language, experienceYears: 0 }, req, res, site);
  if (!u && (await emailTaken(type, g.email, pool))) throw conflict(HAS_PASSWORD);
  if (!u) return { needsPhone: true, name: g.name, email: g.email };
  if (!u.is_active) throw forbidden('This account has been deactivated. Contact your administrator.');
  return startSession(u, req, res, pool, site);
}
for (const [path, type] of [['site', 'customer'], ['partner', 'provider']] as const) {
  route('post', `/auth/${path}/google`, { tag: 'Auth', summary: `Sign-in with Google on the ${type} website. ${type === 'provider' ? 'Answers \`needsPhone\` when there is no account yet.' : 'Makes the account on the first visit.'}`, use: [strict], body: z.object({ proof, language: languages }) }, ({ body, req, res }) => withGoogle(type, body.proof, body.language, req, res, type));
  route('post', `/auth/${path}/google/join`, { tag: 'Auth', summary: `Create a ${type} account with Google`, use: [strict, signUps], body: type === 'customer' ? joinCustomer : joinProvider }, async ({ body, req, res }) => join(type, await whoIs(type, body.proof), body as z.infer<typeof joinProvider>, req, res, type));
  route('post', `/auth/${path}/google/pass`, { tag: 'Auth', summary: 'Carry a Google sign-in from the phone\'s browser to our Android app', use: [strict], body: z.object({ credential, challenge }) }, async ({ body, res }) => { res.locals.ok = true; return { pass: await makePass(type, body.credential, body.challenge) }; });
}

/* The phone apps: the same sign-in, with the refresh token in the body for the phone's secure storage. */
route('post', '/auth/mobile/google', { tag: 'Auth', summary: 'Sign-in with Google (mobile apps). A new customer gets an account at once. A new provider gets `needsPhone`.', use: [strict], body: z.object({ type: appUser, proof, language: languages }) }, ({ body, req, res }) => withGoogle(body.type, body.proof, body.language, req, res));
route('post', '/auth/mobile/google/join', { tag: 'Auth', summary: 'Create an account with Google (mobile apps)', use: [strict, signUps], body: joinProvider.extend({ type: appUser, phone: optPhone }).refine((b) => b.type === 'customer' || b.phone, { path: ['phone'], message: 'Enter a 10-digit Indian mobile number' }) }, async ({ body: { type, ...body }, req, res }) => join(type, await whoIs(type, body.proof), body, req, res));

/* ---------- a password from the office ---------- */
// No 0/O or 1/l/I, because the office reads it out over the phone.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz', DIGITS = '23456789';
const pick = (from: string, n: number) => Array.from({ length: n }, () => from[randomInt(from.length)]).join('');
for (const [type, table, perm] of [['customer', 'customers', 'customers.manage'], ['provider', 'providers', 'providers.approve']] as const) {
  route('post', `/admin/${table}/:id/password`, { tag: type === 'customer' ? 'Customers' : 'Providers', summary: `Give a ${type} a new password for signing in with their email address or phone number. It is shown once. Signs out their devices.`, auth: 'admin', perm, use: [strict] }, async ({ params, user, req, res }) => {
    const plain = `${pick(LETTERS, 4)}-${pick(DIGITS, 4)}-${pick(LETTERS, 4)}`, passwordHash = await hashPassword(plain);
    return tx(async (db) => {
      const p = await one(`SELECT id, user_id, full_name, phone, email FROM ${table} WHERE id = $1 FOR UPDATE`, [params.id], db);
      if (!p) throw notFound(type === 'customer' ? 'Customer' : 'Provider');
      let u = p.user_id && await one('SELECT id, phone, email FROM users WHERE id = $1', [p.user_id], db);
      if (u) {
        await update('users', p.user_id, { passwordHash, failedAttempts: 0, lockedUntil: null }, db);
        await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [p.user_id]);
      } else {
        const mail = p.email && !(await emailTaken(type, p.email, db)) ? p.email : null, number = p.phone && !(await phoneTaken(type, p.phone, db, { profileId: p.id })) ? p.phone : null;
        if (!mail && !number) throw conflict('Somebody else already signs in with this phone number or email. Change it on this profile first.');
        u = await insert('users', { userType: type, fullName: p.full_name, phone: number, email: mail, passwordHash, madeByOffice: true }, db);
        await update(table, p.id, { userId: u.id }, db);
      }
      await audit(user, 'password_change', type, p.id, `Gave "${p.full_name}" a new password`, undefined, db, req.ip);
      res.locals.ok = true;
      return { phone: u.phone, email: u.email, password: plain };
    });
  });
}

/* ---------- own account (admin) ---------- */
route('get', '/admin/me', { tag: 'Account', summary: 'Signed-in admin', auth: 'admin' }, ({ user }) => me(user));
route('patch', '/admin/me', { tag: 'Account', summary: 'Update own profile', auth: 'admin', body: z.object({ fullName: text(100, 'Name').optional(), phone: z.union([z.literal('').transform(() => null), phone]).optional(), avatarUrl: optUpload, language: z.string().max(3).optional() }) }, async ({ body, user }) => {
  await update('users', user.id, body);
  return me((await loadUser(user.id, user.sessionId))!);
});
for (const type of ['admin', 'customer', 'provider'] as const) route('post', `/${type}/me/password`, { tag: type === 'admin' ? 'Account' : type === 'customer' ? 'Customer app' : 'Provider app', summary: 'Change own password', auth: type, use: [strict], body: z.object({ currentPassword: z.string().max(128).default(''), newPassword: password }) }, async ({ body, user, req }) => {
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  // Someone who joined with Google has no password yet, and may set a first one.
  if (u!.password_hash && !(await verifyPassword(u!.password_hash, body.currentPassword))) throw invalid('currentPassword', 'That is not your current password');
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
sharp.cache(false); sharp.concurrency(1); // small server
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('file');
route('post', '/admin/uploads', { tag: 'Uploads', summary: 'Upload an image (multipart field `file`: JPEG, PNG or WebP up to 8 MB)', auth: 'admin' }, async ({ req, res, user }) => {
  // Parsed only after authentication, so anonymous callers cannot make the server buffer files.
  await new Promise<void>((ok, fail) => upload(req, res, (e: unknown) => (e ? fail(e) : ok())));
  if (![...user.permissions].some((p) => p.endsWith('.manage'))) throw forbidden();
  if (!req.file) throw badRequest('Choose an image to upload');
  let image: Buffer;
  try {
    const { buffer } = req.file;
    image = await heavy(async () => {
      const img = sharp(buffer, { limitInputPixels: 50_000_000 });
      const meta = await img.metadata(); // reads the real content, not the file name
      if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) throw new Error('format');
      // Re-encoding strips embedded scripts and private EXIF data such as GPS position.
      return img.rotate().resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    });
  } catch {
    throw badRequest('That file is not a JPEG, PNG or WebP image');
  }
  const name = `${randomUUID()}.webp`;
  await saveFile(name, 'image/webp', image);
  return { url: `/uploads/${name}` };
});
