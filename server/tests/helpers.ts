import request from 'supertest';
import { config } from '../src/config.ts';
import { one, pool } from '../src/db.ts';
import { hashPassword } from '../src/lib/crypto.ts';
import { migrate } from '../src/lib/migrate.ts';
import { seed } from '../src/lib/seed.ts';
import { outbox } from '../src/lib/mail.ts';
import { app } from '../src/app.ts';

export const PASSWORD = 'Test-password-1';
export async function resetDatabase() {
  if (!config.databaseUrl.endsWith('_test')) throw new Error('Tests must run on a *_test database');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate();
  await seed();
}
export const http = () => request(app);
export async function staff(role: string) {
  const mail = `${role}@test.example`;
  await pool.query(`INSERT INTO users (user_type, role_id, full_name, email, password_hash) SELECT 'admin', id, name, $2, $3 FROM roles WHERE key = $1 ON CONFLICT DO NOTHING`, [role, mail, await hashPassword(PASSWORD)]);
  const r = await http().post('/api/v1/auth/login').send({ email: mail, password: PASSWORD });
  return client(r.body.data.accessToken);
}
/** Asks for a reset code and reads it from the test outbox. */
export async function codeFor(login: string, type: 'customer' | 'provider' = 'customer') {
  await pool.query("UPDATE login_codes SET created_at = created_at - interval '1 minute'"); // step past the resend wait
  const r = await http().post('/api/v1/auth/code').send({ type, login });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return outbox.at(-1)!.code;
}
/** Their email address follows from the phone number. */
export const mailOf = (phone: string) => `p${phone.replace(/\D/g, '').slice(-10)}@people.test`;
export async function app_(type: 'customer' | 'provider' | 'owner', phone: string, extra = {}) {
  const r = await http().post(`/api/v1/auth/register/${type}`).send({ fullName: `Test ${type}`, phone, email: mailOf(phone), password: PASSWORD, ...extra });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return client(r.body.data.accessToken);
}
export function client(token: string) {
  const go = (m: 'get' | 'post' | 'put' | 'patch' | 'delete') => (path: string, body?: object) => {
    const r = http()[m](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
    return body ? r.send(body) : r;
  };
  return { get: go('get'), post: go('post'), put: go('put'), patch: go('patch'), del: go('delete'), token };
}
export type Client = ReturnType<typeof client>;
/** YYYY-MM-DD in India, n days ahead. */
export const day = (n: number) => new Date(Date.now() + n * 864e5 + 5.5 * 36e5).toISOString().slice(0, 10);
export const everyDay = Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' }));
export const stateId = async (name: string) => (await one(`SELECT id FROM locations WHERE type = 'state' AND name = $1`, [name]))!.id as string;
export const service = (categoryId: string, over: object = {}) => ({
  categoryId, serviceType: 'home', durationMinutes: 60, status: 'published', availability: everyDay, pricing: { model: 'fixed', amount: 500 },
  translations: { en: { name: 'Tap repair', shortDescription: 'Fix taps', description: 'Fixes leaking taps.' }, te: { name: 'కుళాయి మరమ్మతు' } }, ...over,
});
