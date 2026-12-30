import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.ts';
import { one, pool, type Db, type Row } from './db.ts';
import { AppError, forbidden, unauthorized } from './errors.ts';
import { sha256 } from './lib/crypto.ts';

export type UserType = 'admin' | 'customer' | 'provider' | 'owner';
export interface AuthUser {
  id: string; type: UserType; name: string; email: string | null; phone: string | null; avatarUrl: string | null; language: string;
  roleId: string | null; roleKey: string | null; roleName: string | null; permissions: Set<string>; sessionId: string;
  /** Row id in `customers`, `providers` or `owners` for mobile users. */
  profileId: string | null; profileStatus: string | null;
}

export async function loadUser(id: string, sessionId: string): Promise<AuthUser | undefined> {
  const u = await one(`
    SELECT u.*, r.key role_key, r.name role_name, coalesce(c.id, p.id, o.id) profile_id, coalesce(c.status, p.status, o.status) profile_status,
      (SELECT array_agg(permission_key) FROM role_permissions WHERE role_id = u.role_id) perms
    FROM users u JOIN sessions s ON s.id = $2 AND s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > now()
    LEFT JOIN roles r ON r.id = u.role_id LEFT JOIN customers c ON c.user_id = u.id LEFT JOIN providers p ON p.user_id = u.id LEFT JOIN owners o ON o.user_id = u.id
    WHERE u.id = $1 AND u.is_active`, [id, sessionId]);
  return u && {
    id: u.id, type: u.user_type, name: u.full_name, email: u.email, phone: u.phone, avatarUrl: u.avatar_url, language: u.language,
    roleId: u.role_id, roleKey: u.role_key, roleName: u.role_name, permissions: new Set(u.perms ?? []), sessionId,
    profileId: u.profile_id, profileStatus: u.profile_status,
  };
}

/** Rights are read from the database on every request, so suspensions and role changes apply immediately. */
export async function authenticate(req: Request, type: UserType): Promise<AuthUser> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw unauthorized();
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'], issuer: 'mana-services' }) as jwt.JwtPayload;
  } catch {
    throw new AppError(401, 'token_expired', 'Your session has expired');
  }
  const user = await loadUser(claims.sub!, claims.sid);
  if (!user) throw unauthorized('Your session has ended. Please sign in again');
  if (user.type !== type) throw forbidden();
  if (user.profileStatus === 'suspended') throw forbidden('This account is suspended. Please contact Homiwell support');
  return user;
}

const COOKIE = 'mana_refresh';
/** Each website has its own cookie, so one computer can be signed in to all of them. */
export type Site = 'customer' | 'provider';
const cookieName = (site?: Site) => (site ? `mana_${site}` : COOKIE);
const cookieOptions = { httpOnly: true, secure: config.isProd, sameSite: 'strict' as const, path: '/api/v1/auth' };
const accessToken = (userId: string, sid: string) =>
  jwt.sign({ sid }, config.JWT_SECRET, { subject: userId, expiresIn: `${config.accessTokenMinutes}m`, issuer: 'mana-services' });

/** Browsers get the refresh token as an httpOnly cookie. Mobile apps get it in the body for secure storage. */
function deliver(res: Response, type: UserType, access: string, refresh?: string, site?: Site) {
  if (type === 'admin' || site) {
    if (refresh) res.cookie(cookieName(site), refresh, { ...cookieOptions, maxAge: config.refreshTokenDays * 864e5 });
    return { accessToken: access };
  }
  return { accessToken: access, refreshToken: refresh };
}

export async function startSession(user: Row, req: Request, res: Response, db: Db = pool, site?: Site) {
  const refresh = randomBytes(32).toString('base64url');
  const s = await one(`INSERT INTO sessions (user_id, token_hash, user_agent, ip, expires_at) VALUES ($1,$2,$3,$4, now() + make_interval(days => $5)) RETURNING id`,
    [user.id, sha256(refresh), req.get('user-agent')?.slice(0, 300), req.ip, config.refreshTokenDays], db);
  await db.query('UPDATE users SET last_login_at = now(), failed_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);
  return deliver(res, user.user_type, accessToken(user.id, s!.id), refresh, site);
}

/** Rotates the refresh token. Replaying an old one outside a short grace period revokes the session. */
const sentToken = (req: Request, site?: Site) => (site ? req.cookies?.[cookieName(site)] : req.cookies?.[COOKIE] ?? req.body?.refreshToken);
export async function refreshSession(req: Request, res: Response, site?: Site) {
  const token = sentToken(req, site);
  if (typeof token !== 'string') throw unauthorized();
  const hash = sha256(token);
  const next = randomBytes(32).toString('base64url');
  const s = await one(`UPDATE sessions s SET previous_hash = token_hash, token_hash = $2, rotated_at = now(),
      expires_at = CASE WHEN u.user_type = 'admin' THEN s.expires_at ELSE now() + make_interval(days => $3) END -- someone who uses the app stays signed in, so their phone keeps ringing
        FROM users u WHERE u.id = s.user_id AND u.is_active AND s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
    RETURNING s.id, s.user_id, u.user_type`, [hash, sha256(next), config.refreshTokenDays]);
  if (s) return deliver(res, s.user_type, accessToken(s.user_id, s.id), next, site);

  const old = await one(`SELECT s.id, s.user_id, u.user_type, s.rotated_at > now() - interval '30 seconds' AS grace
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE previous_hash = $1 AND revoked_at IS NULL AND s.expires_at > now() AND u.is_active`, [hash]);
  // A phone that lost its connection never saw its new token, so within a day it gets another one.
  if (!site && old && old.user_type !== 'admin') {
    const again = await one(`UPDATE sessions SET token_hash = $2, rotated_at = now() WHERE id = $1 AND rotated_at > now() - interval '1 day' RETURNING id`, [old.id, sha256(next)]);
    if (again) return deliver(res, old.user_type, accessToken(old.user_id, old.id), next);
  }
  if (old?.grace) return deliver(res, old.user_type, accessToken(old.user_id, old.id), undefined, site); // two tabs refreshed at once
  if (old) await pool.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [old.id]);
  res.clearCookie(cookieName(site), cookieOptions);
  throw unauthorized();
}
export async function endSession(req: Request, res: Response, site?: Site) {
  const token = sentToken(req, site);
  if (typeof token === 'string') await pool.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 OR previous_hash = $1', [sha256(token)]);
  res.clearCookie(cookieName(site), cookieOptions);
}
