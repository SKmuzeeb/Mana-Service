import { randomInt, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { endSession, loadUser, refreshSession, startSession, type AuthUser, type Site } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, pool, rows, tx, update } from '../db.ts';
import { AppError, badRequest, conflict, forbidden, invalid, notFound } from '../errors.ts';
import { email, optUpload, password, phone, route, text, uuid } from '../http.ts';
import { audit, notifyTeam } from '../lib/activity.ts';
import { hashPassword, verifyPassword } from '../lib/crypto.ts';
import { accountOf, checkCode, consumeCode, emailTaken, phoneTaken, sendCode } from '../lib/codes.ts';
import { challenge, credential, makePass, proof, verifyGoogle, whoIs, type GoogleUser } from '../lib/google.ts';
import { acceptInvite, inviteKnown, openInvite, renewInvite } from '../lib/invites.ts';
import { cleanPhoto } from '../lib/photo.ts';
import { getSettings } from '../lib/settings.ts';
import { saveFile } from '../lib/storage.ts';

const strict = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, skip: () => config.isTest,
  message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } } });
/** Shared mobile networks put many people behind one address, so this only stops scripted sign-ups. */
const signUps = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many new accounts from this network. Please try again later.' } } });
const codes = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many codes were asked for from this network. Please try again later.' } } });
const decoy = await hashPassword(randomUUID());

async function signIn(type: 'admin' | 'customer' | 'provider' | 'owner', where: 'lower(email)' | 'phone', value: string, pass: string) {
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
const who = (typed: string) => { const byEmail = typed.includes('@'), r = (byEmail ? email : phone).safeParse(typed); return r.success ? { byEmail, value: r.data } : { byEmail, value: null }; };
const NOT_WHO = 'Enter your email address, or your 10-digit mobile number';
const login = z.object({ login: z.string().trim().max(254).optional(), phone: z.string().trim().max(20).optional(), password: z.string().min(1, 'Enter your password').max(128) }).transform((b, ctx) => {
  const { byEmail, value } = who(b.login ?? b.phone ?? '');
  if (!value) { ctx.addIssue({ code: 'custom', path: [b.login === undefined ? 'phone' : 'login'], message: byEmail ? 'Enter a valid email address' : b.login === undefined ? 'Enter a 10-digit Indian mobile number' : NOT_WHO }); return z.NEVER; }
  return { where: byEmail ? 'lower(email)' as const : 'phone' as const, value, password: b.password };
});
route('post', '/auth/mobile/login', { tag: 'Auth', summary: 'Customer or provider sign-in with an email address or phone number (mobile apps)', use: [strict], body: z.object({ type: z.enum(['customer', 'provider', 'owner']) }).loose().pipe(z.intersection(z.object({ type: z.enum(['customer', 'provider', 'owner']) }), login)) },
  async ({ body, req, res }) => startSession(await signIn(body.type, body.where, body.value, body.password), req, res));

/** `login` is what they typed. Older apps send `phone`. */
const whom = { login: z.string().trim().max(254).optional(), phone: z.string().trim().max(20).optional() };
const known = <B extends { login?: string; phone?: string }>(b: B, ctx: z.RefinementCtx) => { const { value } = who(b.login ?? b.phone ?? ''); if (!value) { ctx.addIssue({ code: 'custom', path: [b.login === undefined ? 'phone' : 'login'], message: NOT_WHO }); return z.NEVER; } return { ...b, who: value }; };
const code = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');
const appUser = z.enum(['customer', 'provider']), anyone = z.enum(['customer', 'provider', 'owner']);
route('post', '/auth/code', { tag: 'Auth', summary: 'Email a 6-digit code to the account with this email address or phone number, to reset its password', use: [codes], body: z.object({ type: anyone.default('customer'), ...whom }).transform(known) },
  async ({ body, res }) => {
    res.locals.ok = true;
    const r = await sendCode(body.type, body.who);
    // Someone whom the office added has no password to reset. They get their invitation again, and the answer here stays the same.
    if (!(await accountOf(body.type, body.who))) void inviteKnown(body.type, body.who.includes('@') ? { email: body.who } : { phone: body.who }).catch(() => {});
    return r;
  });
route('post', '/auth/password/reset', { tag: 'Auth', summary: 'Set a new password with a code. Signs out every device.', use: [strict], body: z.object({ type: anyone.default('customer'), ...whom, code, newPassword: password }).transform(known) }, async ({ body }) => {
  const id = await checkCode(body.type, body.who, body.code), account = await accountOf(body.type, body.who);
  const passwordHash = await hashPassword(body.newPassword);
  await tx(async (db) => {
    await consumeCode(id, db);
    const u = await one(`UPDATE users SET password_hash = $2, failed_attempts = 0, locked_until = NULL WHERE id = $1 AND is_active RETURNING id`, [account?.id ?? null, passwordHash], db);
    if (!u) throw invalid('code', 'That code has expired. Ask for a new one.');
    await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [u.id]);
  });
});

/* ---------- an invitation from the office ---------- */
const token = z.string().trim().max(100), guest = z.object({ type: anyone });
route('get', '/public/invites/:token', { tag: 'Auth', summary: 'Whose invitation this is, and whether it still works', use: [strict], query: guest }, async ({ params, query, res }) => { res.locals.ok = true; return openInvite(query.type, params.token!); });
route('post', '/auth/invite', { tag: 'Auth', summary: 'Accept an invitation by choosing a password. They then sign in with it.', use: [strict], body: z.object({ type: anyone, token, password, language: z.enum(['en', 'te', 'hi']).default('en') }) }, async ({ body, res }) => { res.locals.ok = true; return acceptInvite(body.type, body.token, body.password, body.language); });
route('post', '/auth/invite/again', { tag: 'Auth', summary: 'Email a new link in place of one that ran out', use: [codes], body: z.object({ type: anyone, token }) }, async ({ body, res }) => { res.locals.ok = true; await renewInvite(body.type, body.token); });

const OFFICE_HAS_IT = 'Our office already has this number. Please call us and we will give you a password.', INVITED = 'Our office already added you. We have emailed you a link to choose your password.';
/** The number is only typed, so it never opens a profile that staff created. */
async function freeNumber(type: 'customer' | 'provider' | 'owner', number: string) {
  if (await one('SELECT 1 FROM users WHERE user_type = $1 AND phone = $2', [type, number])) throw invalid('phone', 'An account with this phone number already exists');
  // A customer may still sign up when the office knows their number: they get their own profile, and the office's stays closed. A provider's number belongs to one profile.
  if (type !== 'customer' && (await phoneTaken(type, number, pool))) throw invalid('phone', (await inviteKnown(type, { phone: number })) ? INVITED : OFFICE_HAS_IT);
}
const EMAIL_USED = 'An account with this email already exists';
const optPhone = z.union([z.literal('').transform(() => null), phone]).nullish();
/** Everyone gives both: the email address gets the code when a password is forgotten, and the phone number is for calling. */
const person = z.object({ fullName: text(100, 'Name'), phone, email, password, locationId: uuid.nullish(), language: z.enum(['en', 'te', 'hi']).default('en') });
const registerCustomer = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof person>; req: Request; res: Response }) => {
  await freeNumber('customer', body.phone);
  if (await inviteKnown('customer', { email: body.email })) throw invalid('email', INVITED);
  return tx(async (db) => {
    if (await emailTaken('customer', body.email, db)) throw invalid('email', EMAIL_USED);
    const u = await insert('users', { userType: 'customer', fullName: body.fullName, phone: body.phone, email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    await insert('customers', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email, locationId: body.locationId }, db);
    return startSession(u, req, res, db, site);
  });
};
route('post', '/auth/register/customer', { tag: 'Auth', summary: 'Create a customer account (mobile app)', use: [strict, signUps], body: person }, registerCustomer());

const application = person.extend({ kind: z.enum(['visit', 'goods']).optional(), experienceYears: z.number().int().min(0).max(70).default(0), bio: z.string().trim().max(1000).default(''), address: z.string().trim().max(300).default('') });
const registerProvider = (site?: Site) => async ({ body, req, res }: { body: z.infer<typeof application>; req: Request; res: Response }) => {
  await freeNumber('provider', body.phone);
  if (await inviteKnown('provider', { email: body.email })) throw invalid('email', INVITED);
  return tx(async (db) => {
    if (await emailTaken('provider', body.email, db)) throw invalid('email', EMAIL_USED);
    if (!(await getSettings()).acceptNewProviders) throw forbidden('Homiwell is not accepting new providers right now');
    const u = await insert('users', { userType: 'provider', fullName: body.fullName, phone: body.phone, email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    const p = await insert('providers', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email, locationId: body.locationId, kind: body.kind ?? null, experienceYears: body.experienceYears, bio: body.bio, address: body.address }, db);
    await notifyTeam('providers.approve', { type: 'provider', title: 'New provider application', body: `${body.fullName} is waiting for approval${body.kind ? `, for ${body.kind === 'goods' ? 'deliveries' : 'service work'}` : ''}`, link: `/providers/${p.id}` }, db);
    return startSession(u, req, res, db, site);
  });
};
route('post', '/auth/register/provider', { tag: 'Auth', summary: 'Apply as a service provider (mobile app)', use: [strict, signUps], body: application }, registerProvider());

route('post', '/auth/register/owner', { tag: 'Auth', summary: 'Create an account for the owner of a stall or restaurant (StallResto app)', use: [strict, signUps], body: person }, async ({ body, req, res }) => {
  await freeNumber('owner', body.phone);
  if (await inviteKnown('owner', { email: body.email })) throw invalid('email', INVITED);
  return tx(async (db) => {
    if (await emailTaken('owner', body.email, db)) throw invalid('email', EMAIL_USED);
    const u = await insert('users', { userType: 'owner', fullName: body.fullName, phone: body.phone, email: body.email, passwordHash: await hashPassword(body.password), language: body.language }, db);
    await insert('owners', { userId: u.id, fullName: body.fullName, phone: body.phone, email: body.email }, db);
    return startSession(u, req, res, db);
  });
});

/* The websites: the same accounts, with the refresh token in an httpOnly cookie instead of the body. */
route('post', '/auth/site/register', { tag: 'Auth', summary: 'Create a customer account (website)', use: [strict, signUps], body: person }, registerCustomer('customer'));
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
const joinProvider = joinCustomer.extend({ phone, kind: z.enum(['visit', 'goods']).optional(), experienceYears: z.number().int().min(0).max(70).default(0) });
/**
 * The phone number is typed, not proved, so it never opens an existing account or a profile that staff created.
 * Emails on other accounts were typed too. So a match there is not a link either: they sign in with that account's password instead.
 */
const HAS_PASSWORD = 'You already have an account with this email. Please sign in with your password. If you forgot it, tap “Forgot your password?”.';
async function join(type: 'customer' | 'provider', g: GoogleUser, body: Omit<z.infer<typeof joinProvider>, 'phone' | 'proof'> & { phone?: string | null }, req: Request, res: Response, site?: Site) {
  return tx(async (db) => {
    const table = `${type}s`;
    if (type === 'provider' && !(await getSettings()).acceptNewProviders) throw forbidden('Homiwell is not accepting new providers right now');
    if (body.phone && (await one(`SELECT 1 FROM users WHERE user_type = $1 AND phone = $2`, [type, body.phone], db))) throw invalid('phone', 'An account with this phone number already exists');
    if (body.phone && (await phoneTaken(type, body.phone, db))) throw invalid('phone', 'Our office already has this number. Please call us and we will connect your account.');
    if (await emailTaken(type, g.email, db)) throw conflict(HAS_PASSWORD);
    const email = g.email;
    const u = await insert('users', { userType: type, googleSub: g.sub, fullName: body.fullName, phone: body.phone, email, language: body.language }, db);
    const p = await insert(table, { userId: u.id, fullName: body.fullName, phone: body.phone, email, locationId: body.locationId, ...(type === 'provider' ? { experienceYears: body.experienceYears, kind: body.kind ?? null } : {}) }, db);
    if (type === 'provider') await notifyTeam('providers.approve', { type: 'provider', title: 'New provider application', body: `${body.fullName} is waiting for approval${body.kind ? `, for ${body.kind === 'goods' ? 'deliveries' : 'service work'}` : ''}`, link: `/providers/${p.id}` }, db);
    return startSession(u, req, res, db, site);
  });
}
/** Our office added this person with this email, and Google has just proved that it is theirs. So they get that profile, with its bookings or approval. */
const adopt = (type: 'customer' | 'provider', g: GoogleUser) => tx(async (db) => {
  const given = await one(`UPDATE users SET google_sub = $1 WHERE user_type = $3 AND made_by_office AND google_sub IS NULL AND lower(email) = $2 RETURNING *`, [g.sub, g.email, type], db);
  if (given) return given;
  const found = await rows(`SELECT id, full_name, phone FROM ${type}s WHERE user_id IS NULL AND lower(email) = $1 FOR UPDATE`, [g.email], db);
  if (found.length !== 1 || (await one(`SELECT 1 FROM users WHERE user_type = $3 AND (phone = $1 OR lower(email) = $2)`, [found[0]!.phone, g.email, type], db))) return undefined;
  const u = await insert('users', { userType: type, googleSub: g.sub, fullName: found[0]!.full_name, phone: found[0]!.phone, email: g.email }, db);
  await update(`${type}s`, found[0]!.id, { userId: u.id }, db);
  return u;
});
const languages = z.enum(['en', 'te', 'hi']).default('en');
/** A new customer gets their account at once. A provider still has to give a phone number and apply. */
async function withGoogle(type: 'customer' | 'provider', p: z.infer<typeof proof>, language: z.infer<typeof languages>, req: Request, res: Response, site?: Site) {
  const g = await whoIs(type, p);
  const u = (await one('SELECT * FROM users WHERE user_type = $1 AND google_sub = $2', [type, g.sub])) ?? await adopt(type, g);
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
for (const [type, table, perm] of [['customer', 'customers', 'customers.manage'], ['provider', 'providers', 'providers.approve'], ['owner', 'owners', 'services.publish']] as const) {
  route('post', `/admin/${table}/:id/password`, { tag: type === 'customer' ? 'Customers' : type === 'owner' ? 'Stalls' : 'Providers', summary: `Give a ${type} a new password for signing in with their email address or phone number. It is shown once. Signs out their devices.`, auth: 'admin', perm, use: [strict] }, async ({ params, user, req, res }) => {
    const plain = `${pick(LETTERS, 4)}-${pick(DIGITS, 4)}-${pick(LETTERS, 4)}`, passwordHash = await hashPassword(plain);
    return tx(async (db) => {
      const p = await one(`SELECT id, user_id, full_name, phone, email FROM ${table} WHERE id = $1 FOR UPDATE`, [params.id], db);
      if (!p) throw notFound(type === 'customer' ? 'Customer' : type === 'owner' ? 'Owner' : 'Provider');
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
for (const type of ['admin', 'customer', 'provider', 'owner'] as const) route('post', `/${type}/me/password`, { tag: { admin: 'Account', customer: 'Customer app', provider: 'Provider app', owner: 'StallResto' }[type], summary: 'Change own password', auth: type, use: [strict], body: z.object({ currentPassword: z.string().max(128).default(''), newPassword: password }) }, async ({ body, user, req }) => {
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
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } }).single('file');
for (const type of ['admin', 'owner'] as const) route('post', `/${type}/uploads`, { tag: 'Uploads', summary: 'Upload an image (multipart field `file`: JPEG, PNG or WebP up to 4 MB, best no larger than 1280 pixels)', auth: type }, async ({ req, res, user }) => {
  // Parsed only after authentication, so anonymous callers cannot make the server buffer files.
  await new Promise<void>((ok, fail) => upload(req, res, (e: unknown) => (e ? fail(e) : ok())));
  if (type === 'admin' && ![...user.permissions].some((p) => p.endsWith('.manage'))) throw forbidden();
  if (!req.file) throw badRequest('Choose an image to upload');
  let photo: ReturnType<typeof cleanPhoto>;
  try { photo = cleanPhoto(req.file.buffer); } catch {
    throw badRequest('That file is not a JPEG, PNG or WebP image');
  }
  // A picture without a background is shown without a frame. Its name says so.
  const id = randomUUID(), name = `${photo.clear ? `cccccccc${id.slice(8)}` : id}.${photo.ext}`;
  await saveFile(name, photo.type, photo.data);
  return { url: `/uploads/${name}` };
});
