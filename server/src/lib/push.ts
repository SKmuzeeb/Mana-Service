// Reaches our phone apps through Firebase, even when the phone is locked. Without a key nothing is sent, and people see news only while the app or website is open.
import jwt from 'jsonwebtoken';
import { config } from '../config.ts';
import { rows } from '../db.ts';
import { logger } from '../logger.ts';

export interface Push { userId: string; data: Record<string, string> }
/** What tests would have sent. */
export const pushed: Push[] = [];
const key = config.FIREBASE_KEY ? (JSON.parse(Buffer.from(config.FIREBASE_KEY, 'base64').toString('utf8')) as { project_id: string; client_email: string; private_key: string }) : null;
export const pushOn = !!key;

let pass: { token: string; until: number } | undefined;
async function access() {
  if (pass && pass.until > Date.now()) return pass.token;
  const aud = 'https://oauth2.googleapis.com/token';
  const assertion = jwt.sign({ scope: 'https://www.googleapis.com/auth/firebase.messaging' }, key!.private_key, { algorithm: 'RS256', issuer: key!.client_email, audience: aud, expiresIn: '1h' });
  const r = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Google refused the Firebase key: ${r.status}`);
  const a = (await r.json()) as { access_token: string; expires_in: number };
  pass = { token: a.access_token, until: Date.now() + (a.expires_in - 120) * 1000 };
  return pass.token;
}

/** Sends to every phone each person is signed in on. Never throws: open apps ask the server for jobs anyway. */
export async function push(list: Push[]) {
  if (config.isTest) { pushed.push(...list); return; }
  if (!key || !list.length) return;
  try {
    const phones = await rows<{ token: string; user_id: string }>('SELECT d.token, d.user_id FROM devices d JOIN sessions s ON s.id = d.session_id AND s.revoked_at IS NULL WHERE d.user_id = ANY($1)', [[...new Set(list.map((p) => p.userId))]]);
    if (!phones.length) return;
    const token = await access();
    await Promise.all(list.flatMap(({ userId, data }) => phones.filter((d) => d.user_id === userId).map(async (d) => {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ message: { token: d.token, data, android: { priority: 'HIGH', ttl: '600s' } } }),
      });
      if (r.ok) return;
      const why = ((await r.json().catch(() => null)) as any)?.error;
      if (r.status === 404) await rows('DELETE FROM devices WHERE token = $1', [d.token]); // the app was removed from that phone
      else logger.error({ status: r.status, reason: why?.status }, 'Firebase did not accept an alert');
    })));
  } catch (e) { logger.error({ reason: (e as Error).message }, 'Alerts could not be sent'); }
}
