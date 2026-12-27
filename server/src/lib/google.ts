// Google sign-in. Google's button gives the page an ID token; this proves that the token is real and meant for us.
import { createHash, createPublicKey, timingSafeEqual, type KeyObject } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

export interface GoogleUser { sub: string; email: string; name: string }
type AppType = 'customer' | 'provider';
const failed = () => new AppError(401, 'google_failed', 'Google sign-in did not work. Please try again.');

/** Google's public keys by key id. They change every few days, so they are read again when they expire or a new one appears. */
export const keys = new Map<string, KeyObject>();
let freshUntil = 0, askedAt = 0;
async function keyFor(kid: string) {
  if ((!keys.has(kid) || Date.now() > freshUntil) && !config.isTest && Date.now() - askedAt > 10_000) {
    askedAt = Date.now();
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Google's keys answered ${r.status}`);
    const list = ((await r.json()) as { keys: { kid: string; [k: string]: unknown }[] }).keys;
    keys.clear();
    for (const k of list) keys.set(k.kid, createPublicKey({ key: k as any, format: 'jwk' }));
    freshUntil = Date.now() + Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') ?? '')?.[1] ?? 3600) * 1000;
  }
  return keys.get(kid);
}
async function verifyCredential(credential: string): Promise<GoogleUser> {
  if (!config.GOOGLE_CLIENT_ID) throw new AppError(404, 'not_found', 'Google sign-in is not turned on');
  const kid = jwt.decode(credential, { complete: true })?.header.kid;
  let key: KeyObject | undefined;
  try { key = kid ? await keyFor(kid) : undefined; } catch (e) { logger.error({ reason: (e as Error).message }, "Google's keys could not be read"); throw failed(); }
  if (!key) throw failed();
  let c: jwt.JwtPayload;
  try {
    c = jwt.verify(credential, key, { algorithms: ['RS256'], audience: config.GOOGLE_CLIENT_ID, issuer: ['https://accounts.google.com', 'accounts.google.com'], clockTolerance: 60 }) as jwt.JwtPayload;
  } catch { throw failed(); }
  if (!c.sub || !c.email || c.email_verified !== true) throw failed();
  return { sub: c.sub, email: String(c.email).toLowerCase(), name: String(c.name ?? '').slice(0, 100) };
}

/*
 * Google refuses to sign people in inside an app's web view, so our Android apps do it in the phone's browser.
 * The app keeps a secret and sends only its hash. The browser comes back with a pass that works only together with that secret,
 * so another app that catches the pass on the way cannot use it.
 */
const PASS = 'google-app-pass';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export async function makePass(type: AppType, credential: string, challenge: string) {
  return jwt.sign({ ...(await verifyCredential(credential)), type, challenge }, config.JWT_SECRET, { audience: PASS, expiresIn: '30m', issuer: 'mana-services' });
}
function readPass(type: AppType, pass: string, secret: string): GoogleUser {
  let c: jwt.JwtPayload;
  try { c = jwt.verify(pass, config.JWT_SECRET, { algorithms: ['HS256'], audience: PASS, issuer: 'mana-services' }) as jwt.JwtPayload; } catch { throw failed(); }
  if (c.type !== type || !timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(String(c.challenge)))) throw failed();
  return { sub: c.sub!, email: c.email, name: c.name };
}

export const credential = z.string().min(20).max(4096);
export const challenge = z.string().regex(/^[0-9a-f]{64}$/);
/** Either Google's token itself, or the pass and secret of an Android app. */
export const proof = z.union([z.object({ credential }), z.object({ pass: z.string().min(20).max(4096), secret: z.string().min(32).max(128) })]);
export const whoIs = (type: AppType, p: z.infer<typeof proof>) => ('credential' in p ? verifyCredential(p.credential) : readPass(type, p.pass, p.secret));
export const verifyGoogle = verifyCredential;
