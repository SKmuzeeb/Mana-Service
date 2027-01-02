import { argon2, createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { heavy } from './heavy.ts';
import { config } from '../config.ts';

const key = Buffer.from(config.ENCRYPTION_KEY, 'hex');

/** AES-256-GCM, stored as iv.tag.ciphertext in base64url. */
export function encrypt(text: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
export function decrypt(value: string) {
  const [iv, tag, body] = value.split('.').map((s) => Buffer.from(s, 'base64url'));
  const d = createDecipheriv('aes-256-gcm', key, iv!);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(body!), d.final()]).toString('utf8');
}
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/* Passwords: Argon2id from Node.js itself, stored in the usual text form ($argon2id$v=19$m=…,t=…,p=…$salt$hash), so those saved before still work. */
const derive = promisify(argon2), plain = (b: Buffer) => b.toString('base64').replace(/=+$/, '');
const MEMORY = 19456, PASSES = 2, LANES = 1; // OWASP's recommended strength
export const hashPassword = (p: string) => heavy(async () => {
  const nonce = randomBytes(16), out = await derive('argon2id', { message: p, nonce, memory: MEMORY, passes: PASSES, parallelism: LANES, tagLength: 32 });
  return `$argon2id$v=19$m=${MEMORY},t=${PASSES},p=${LANES}$${plain(nonce)}$${plain(out)}`;
});
export const verifyPassword = (hash: string, p: string) => heavy(async () => {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(hash);
  if (!m) return false;
  const saved = Buffer.from(m[5]!, 'base64'), out = await derive('argon2id', { message: p, nonce: Buffer.from(m[4]!, 'base64'), memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: saved.length });
  return timingSafeEqual(saved, out);
}).catch(() => false);
