import { createHash, createHmac, generateKeyPairSync } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { config } from '../src/config.ts';
import { one, pool, rows } from '../src/db.ts';
import { keys } from '../src/lib/google.ts';
import { ringJobs } from '../src/lib/offers.ts';
import { pushed } from '../src/lib/push.ts';
import { checkRefunds } from '../src/lib/refunds.ts';
import { pieces, translateNew } from '../src/lib/translate.ts';
import { watchVisits } from '../src/lib/visits.ts';
import { clearUnpaid } from '../src/modules/payments.ts';
import { checkSpace } from '../src/lib/space.ts';
import { message, outbox, sent } from '../src/lib/mail.ts';
import { inviteMail, sendInvites } from '../src/lib/invites.ts';
import { billMail } from '../src/lib/bills.ts';
import { clean, reportProblem, warned } from '../src/lib/problems.ts';
import { app_, client, codeFor, day, http, mailOf, PASSWORD, resetDatabase, service, staff, stateId, type Client } from './helpers.ts';

let root: Client, manager: Client, support: Client, category: string, svc: any, village: any, otherVillage: any;
beforeAll(async () => {
  await resetDatabase();
  root = await staff('super_admin'); manager = await staff('service_manager'); support = await staff('support_staff');
});
afterAll(() => pool.end());
/** Two hours from now in India, or just before midnight. Close enough to ring at any hour. */
const soon = () => { const t = new Date(Date.now() + 5.5 * 36e5), m = Math.min(t.getUTCHours() * 60 + t.getUTCMinutes() + 120, 1438); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const ok = (r: any, status = 200) => { if (r.status !== status) throw new Error(`Expected ${status}, got ${r.status}: ${JSON.stringify(r.body)}`); return r.body.data; };

describe('sign-in and sessions', () => {
  it('repeats a lost answer instead of doing the work twice', async () => {
    const id = 'a1b2c3d4e5f60718293a', go = (x: string, name = 'Asked twice') => http().post('/api/v1/admin/categories').set('Authorization', `Bearer ${root.token}`).set('X-Try', x).send({ translations: { en: { name } } });
    const [a, b] = await Promise.all([go(id), go(id)]), c = await go(id);
    expect(a.status).toBe(201); expect([b.status, c.status]).toEqual([201, 201]); expect(b.body).toEqual(a.body); expect(c.body).toEqual(a.body); expect(c.headers['x-again']).toBe('1');
    expect((await one("SELECT count(*) n FROM category_translations WHERE name = 'Asked twice'"))!.n).toBe(1);
    const other = await go(id, 'Another request'); expect(other.headers['x-again']).toBeUndefined(); expect(other.body.data.id).not.toBe(a.body.data.id);
    const login = () => http().post('/api/v1/auth/login').set('X-Try', id).send({ email: 'super_admin@test.example', password: PASSWORD }), x = await login(), y = await login();
    expect(y.body).toEqual(x.body); expect(y.headers['set-cookie']).toEqual(x.headers['set-cookie']);
    await pool.query('DELETE FROM service_categories WHERE id = ANY($1)', [[a.body.data.id, other.body.data.id]]);
  });
  it('rejects wrong passwords and unknown accounts identically', async () => {
    const a = await http().post('/api/v1/auth/login').send({ email: 'super_admin@test.example', password: 'nope' });
    const b = await http().post('/api/v1/auth/login').send({ email: 'nobody@test.example', password: 'nope' });
    expect([a.status, a.body]).toEqual([b.status, b.body]);
    expect(a.status).toBe(401);
  });
  it('locks an account after repeated failures', async () => {
    const victim = await staff('admin');
    expect((await victim.get('/admin/me')).status).toBe(200);
    for (let i = 0; i < 8; i++) await http().post('/api/v1/auth/login').send({ email: 'admin@test.example', password: 'nope' });
    expect((await http().post('/api/v1/auth/login').send({ email: 'admin@test.example', password: PASSWORD })).status).toBe(429);
    await pool.query('UPDATE users SET locked_until = NULL, failed_attempts = 0');
  });
  it('rotates refresh tokens and revokes the session when an old one is replayed', async () => {
    const login = await http().post('/api/v1/auth/login').send({ email: 'super_admin@test.example', password: PASSWORD });
    const cookie = login.headers['set-cookie']![0]!;
    expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/SameSite=Strict/);
    const next = await http().post('/api/v1/auth/refresh').set('Cookie', cookie.split(';')[0]!);
    expect(next.status).toBe(200);
    await pool.query(`UPDATE sessions SET rotated_at = now() - interval '5 minutes'`);
    expect((await http().post('/api/v1/auth/refresh').set('Cookie', cookie.split(';')[0]!)).status).toBe(401);
    expect((await http().post('/api/v1/auth/refresh').set('Cookie', next.headers['set-cookie']![0]!.split(';')[0]!)).status).toBe(401);
    expect((await client(next.body.data.accessToken).get('/admin/me')).status).toBe(401);
  });
  it('blocks anonymous and forged requests', async () => {
    expect((await http().get('/api/v1/admin/services')).status).toBe(401);
    expect((await client('abc.def.ghi').get('/admin/services')).status).toBe(401);
  });
});

describe('catalogue', () => {
  it('creates nested categories in three languages', async () => {
    const top = ok(await manager.post('/admin/categories', { translations: { en: { name: 'Home Services' }, te: { name: 'గృహ సేవలు' }, hi: { name: 'घरेलू सेवाएँ' } } }), 201);
    const sub = ok(await manager.post('/admin/categories', { parentId: top.id, translations: { en: { name: 'Plumbing' } } }), 201);
    expect(sub.slug).toBe('plumbing');
    category = sub.id;
    const loop = await manager.put(`/admin/categories/${top.id}`, { parentId: sub.id, translations: { en: { name: 'Home Services' } } });
    expect(loop.status).toBe(422);
    expect((await manager.del(`/admin/categories/${top.id}`)).status).toBe(409);
  });
  it('imports locations, previews first, and saves nothing when a row is wrong', async () => {
    const head = 'state,district,mandal,name,type,pincode,latitude,longitude,parent_place\n';
    const bad = ok(await manager.post('/admin/locations/import', { csv: `${head}Telangana,Warangal,,Good,village,,,,\nNowhere,X,,Bad,village,,,,` }));
    expect(bad).toMatchObject({ imported: false, errors: [{ row: 3 }] });
    expect(await one(`SELECT 1 FROM locations WHERE name = 'Good'`)).toBeUndefined();
    const csv = `${head}Telangana,Warangal,Wardhannapet,Illanda,village,506313,,,\nTelangana,Nalgonda,Miryalaguda,Alagadapa,village,,,,\nTelangana,Warangal,Wardhannapet,"Ward 1, East",locality,,,,Illanda`;
    expect(ok(await manager.post('/admin/locations/import', { csv, dryRun: true }))).toMatchObject({ created: 7, imported: false });
    expect(ok(await manager.post('/admin/locations/import', { csv }))).toMatchObject({ created: 7, imported: true });
    expect(ok(await manager.post('/admin/locations/import', { csv }))).toMatchObject({ created: 0, unchanged: 3 });
    [village] = ok(await manager.get('/admin/locations?search=Illanda')); [otherVillage] = ok(await manager.get('/admin/locations?search=Alagadapa'));
    expect(village.place).toBe('Illanda, Wardhannapet, Warangal');
  });
  it('refuses a location placed under a lower level', async () => {
    expect((await manager.post('/admin/locations', { parentId: village.id, type: 'district', name: 'Wrong' })).status).toBe(422);
    ok(await manager.post('/admin/locations', { parentId: await stateId('Kerala'), type: 'district', name: 'Idukki' }), 201);
  });
  it('saves an incomplete draft but does not publish it', async () => {
    const draft = ok(await manager.post('/admin/services', { categoryId: category, serviceType: 'home', status: 'draft', translations: { en: { name: 'Half done' } } }), 201);
    const r = await manager.patch(`/admin/services/${draft.id}/status`, { status: 'published' });
    expect(r.status).toBe(422);
    expect(Object.keys(r.body.error.fields)).toEqual(expect.arrayContaining(['translations.en.description', 'pricing.amount', 'availability']));
    expect((await http().get('/api/v1/public/services/half-done')).status).toBe(404);
    const bulk = ok(await manager.post('/admin/services/bulk', { ids: [draft.id], action: 'publish' }));
    expect(bulk).toMatchObject({ succeeded: 0, failed: [{ id: draft.id }] });
    ok(await manager.post('/admin/services/bulk', { ids: [draft.id], action: 'delete' }));
  });
  it('publishes to the public API with translation and fallback', async () => {
    svc = ok(await manager.post('/admin/services', service(category, { allLocations: false, locationIds: [village.id] })), 201);
    expect(svc.slug).toBe('tap-repair');
    const te = ok(await http().get('/api/v1/public/services/tap-repair?lang=te'));
    expect(te).toMatchObject({ name: 'కుళాయి మరమ్మతు', description: 'Fixes leaking taps.', categoryName: 'Plumbing', pricing: { model: 'fixed', amount: 500 } });
    const parent = (await one('SELECT parent_id FROM service_categories WHERE id = $1', [category]))!.parent_id;
    expect(ok(await http().get(`/api/v1/public/services?categoryId=${parent}&search=${encodeURIComponent('కుళాయి')}`))).toHaveLength(1);
    expect(ok(await http().get(`/api/v1/public/services?locationId=${village.id}`))).toHaveLength(1);
    expect(ok(await http().get(`/api/v1/public/services?locationId=${otherVillage.id}`))).toHaveLength(0);
  });
  it('hides services when any parent category is switched off', async () => {
    const parent = (await one('SELECT parent_id FROM service_categories WHERE id = $1', [category]))!.parent_id;
    ok(await manager.patch(`/admin/categories/${parent}/status`, { isActive: false }));
    expect((await http().get('/api/v1/public/services/tap-repair')).status).toBe(404);
    ok(await manager.patch(`/admin/categories/${parent}/status`, { isActive: true }));
  });
  it('validates pricing and time slots', async () => {
    const range = await manager.post('/admin/services', service(category, { pricing: { model: 'range', amount: 500, maxAmount: 100 } }));
    expect(range.body.error.fields['pricing.maxAmount']).toBeTruthy();
    const overlap = await manager.post('/admin/services', service(category, { availability: [{ weekday: 1, startTime: '09:00', endTime: '12:00' }, { weekday: 1, startTime: '11:00', endTime: '13:00' }] }));
    expect(overlap.body.error.fields.availability).toMatch(/overlap/);
  });
  it('switches services on and off for one area', async () => {
    const put = (id: string, b: object) => manager.put(`/admin/locations/${id}/services`, b), seen = async (id: string) => ok(await http().get(`/api/v1/public/services?locationId=${id}`)).map((s: any) => s.slug);
    const wide = ok(await manager.post('/admin/services', service(category, { slug: 'wide-service' })), 201), up = (await one('SELECT parent_id id FROM locations WHERE id = $1', [village.id]))!.id;
    expect(await seen(village.id)).toEqual(expect.arrayContaining(['tap-repair', 'wide-service']));
    expect((await put(village.id, { off: [wide.id] })).status).toBe(204);
    expect(await seen(village.id)).toEqual(['tap-repair']); expect(await seen(otherVillage.id)).toContain('wide-service'); // the others keep it
    expect(ok(await manager.get(`/admin/locations/${village.id}`)).services).toEqual(expect.arrayContaining([expect.objectContaining({ id: wide.id, offered: false }), expect.objectContaining({ id: svc.id, offered: true })]));
    const count = async (id?: string) => ok(await http().get(`/api/v1/public/categories${id ? `?locationId=${id}` : ''}`)).find((c: any) => c.id === category).serviceCount;
    expect(await count(village.id)).toBe(1); expect(await count()).toBe(2);
    // Saving or copying the service keeps the choice.
    ok(await manager.put(`/admin/services/${wide.id}`, service(category, { slug: 'wide-service' }))); expect(await seen(village.id)).toEqual(['tap-repair']);
    const copy = ok(await manager.post(`/admin/services/${wide.id}/duplicate`), 201); expect(copy.notIn).toMatchObject([{ id: village.id }]); await manager.del(`/admin/services/${copy.id}`);
    // The nearest choice wins: off in the area above, on in the village.
    expect((await put(up, { off: [wide.id] })).status).toBe(204); expect((await put(village.id, { on: [wide.id] })).status).toBe(204); expect(await seen(village.id)).toContain('wide-service');
    ok(await manager.put(`/admin/services/${wide.id}`, service(category, { slug: 'wide-service' }))); expect(await seen(village.id)).toContain('wide-service');
    expect((await put(up, { on: [wide.id] })).status).toBe(204); expect(await seen(village.id)).toContain('wide-service');
    expect((await put(village.id, { off: [svc.id] })).status).toBe(409); // its only place
    expect((await support.put(`/admin/locations/${village.id}/services`, { off: [wide.id] })).status).toBe(403);
    expect((await manager.del(`/admin/services/${wide.id}`)).status).toBe(204);
  });
  it('copies a service as a draft', async () => {
    const copy = ok(await manager.post(`/admin/services/${svc.id}/duplicate`), 201);
    expect(copy).toMatchObject({ status: 'draft', slug: 'tap-repair-copy', name: 'Tap repair (copy)' });
    expect((await manager.del(`/admin/services/${copy.id}`)).status).toBe(204);
  });
  it('accepts real images only', async () => {
    const send = (buf: Buffer, name: string) => http().post('/api/v1/admin/uploads').set('Authorization', `Bearer ${manager.token}`).attach('file', buf, name);
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#287A43' } }).png().toBuffer();
    const up = ok(await send(png, 'a.png'), 201);
    expect(up.url).toMatch(/^\/uploads\/.+\.png$/);
    expect((await http().get(up.url)).headers['content-type']).toBe('image/png');
    expect((await send(Buffer.from('<svg onload="alert(1)"/>'), 'a.png')).status).toBe(400);
    expect((await http().post('/api/v1/admin/uploads').attach('file', png, 'a.png')).status).toBe(401);
  });
});

describe('roles', () => {
  it('lets managers add, invite and see customers with everything about them', async () => {
    const c = ok(await manager.post('/admin/customers', { fullName: 'Added By Manager', email: 'bymanager@people.test' }), 201); expect(c).toMatchObject({ addresses: [], reviews: [], stats: { total: 0, orders: 0, paid: 0, due: 0 } }); expect(c.invite.state).not.toBe('no_email');
    expect(await one(`SELECT email FROM invites WHERE user_type = 'customer' AND profile_id = $1`, [c.id])).toMatchObject({ email: 'bymanager@people.test' });
    for (const show of ['new', 'waiting']) expect(ok(await manager.get(`/admin/customers?show=${show}&search=bymanager`))).toHaveLength(1);
    expect(ok(await manager.get('/admin/customers?show=booked&search=bymanager'))).toHaveLength(0);
    const n = ok(await manager.get('/admin/customers/counts')); expect(n.all).toBeGreaterThanOrEqual(n.waiting); expect(ok(await manager.get('/admin/customers?sort=-paid'))[0]).toHaveProperty('orderCount');
  });
  it('keeps service managers away from money, the team and security', async () => {
    for (const p of ['/admin/team', '/admin/audit', `/admin/reports/revenue?from=${day(-30)}&to=${day(0)}`]) expect((await manager.get(p)).status, p).toBe(403);
    expect((await manager.put('/admin/settings', {})).status).toBe(403);
    expect(ok(await manager.get('/admin/dashboard')).revenue).toBeNull();
    const r = ok(await manager.get(`/admin/reports/services?from=${day(-30)}&to=${day(0)}`));
    expect(r.columns.map((c: any) => c.key)).not.toContain('revenue');
  });
  it('stops an admin from promoting anyone above themselves', async () => {
    const admin = await staff('admin');
    const top = (await one(`SELECT id FROM roles WHERE key = 'super_admin'`))!.id;
    expect((await admin.post('/admin/team', { fullName: 'X', email: 'x@test.example', roleId: top, password: PASSWORD })).status).toBe(403);
    const boss = (await one(`SELECT id FROM users WHERE email = 'super_admin@test.example'`))!.id;
    expect((await admin.patch(`/admin/team/${boss}`, { password: 'Taken-over-123' })).status).toBe(403);
    expect((await admin.put(`/admin/roles/${top}`, { name: 'x', permissions: [] })).status).toBe(403);
  });
  it('applies permission changes immediately', async () => {
    const role = (await rows(`SELECT id FROM roles WHERE key = 'support_staff'`))[0]!.id;
    const now = ok(await root.get('/admin/roles')).find((r: any) => r.id === role);
    expect((await support.get('/admin/promotions')).status).toBe(403);
    ok(await root.put(`/admin/roles/${role}`, { name: now.name, permissions: [...now.permissions, 'promotions.view'] }));
    expect((await support.get('/admin/promotions')).status).toBe(200);
    ok(await root.put(`/admin/roles/${role}`, { name: now.name, permissions: now.permissions }));
  });
  it('does not accept mobile tokens on admin routes', async () => {
    const c = await app_('customer', '9000099001');
    expect((await c.get('/admin/services')).status).toBe(403);
    expect((await c.get('/provider/me')).status).toBe(403);
  });
});

describe('customer website sessions', () => {
  const pass = 'Test-password-1', who = { fullName: 'Site Customer', phone: '9000000401', email: mailOf('9000000401'), password: pass };
  const jar = (r: any) => String(r.headers['set-cookie']?.[0] ?? '');
  it('keeps the refresh token in its own httpOnly cookie, never in the body', async () => {
    const r = await http().post('/api/v1/auth/site/register').send(who);
    expect(r.status).toBe(201);
    expect(r.body.data.refreshToken).toBeUndefined();
    expect(jar(r)).toMatch(/^mana_customer=.*HttpOnly.*SameSite=Strict/);
    const cookie = jar(r).split(';')[0]!;
    expect((await http().post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401); // not an admin session
    const next = await http().post('/api/v1/auth/site/refresh').set('Cookie', cookie);
    expect(next.status).toBe(200);
    const renewed = jar(next).split(';')[0]!;
    expect((await http().post('/api/v1/auth/site/logout').set('Cookie', renewed)).status).toBe(204);
    expect((await http().post('/api/v1/auth/site/refresh').set('Cookie', renewed)).status).toBe(401);
  });
  it('rejects a second account on the same phone or email', async () => {
    for (const [k, v] of [['phone', '9000000402'], ['email', 'other@people.test']] as const) expect((await http().post('/api/v1/auth/site/register').send({ ...who, [k]: v })).body.error.fields[k === 'phone' ? 'email' : 'phone']).toMatch(/already exists/);
  });
  it('lets a customer change their password only with the current one', async () => {
    const login = (password: string) => http().post('/api/v1/auth/site/login').send({ phone: who.phone, password });
    const c = client((await login(pass)).body.data.accessToken);
    expect((await c.post('/customer/me/password', { currentPassword: 'wrong-pass-1', newPassword: 'Another-pass-2' })).status).toBe(422);
    expect((await c.post('/customer/me/password', { currentPassword: pass, newPassword: 'Another-pass-2' })).status).toBe(204);
    expect((await login(pass)).status).toBe(401);
    expect((await login('Another-pass-2')).status).toBe(200);
  });
});

describe('forgotten passwords', () => {
  const post = (path: string, body: object) => http().post(`/api/v1${path}`).send(body);
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
  const forget = () => pool.query('DELETE FROM login_codes');
  const login = (who: string, password: string) => post('/auth/site/login', { login: who, password });
  const reset = (who: string, code: string, newPassword = 'Fresh-pass-22') => post('/auth/password/reset', { login: who, code, newPassword });

  it('emails the code, whether they type their email address or their phone number, and accepts it once', async () => {
    const c = await app_('customer', '9000000506'), mail = mailOf('9000000506'); await forget();
    for (const who of [mail.toUpperCase(), '+91 90000 00506']) {
      const n = outbox.length, code = await codeFor(who);
      expect(outbox.slice(n)).toEqual([{ to: mail, code }]);
      expect((await reset(who, wrong(code))).body.error.fields.code).toBeTruthy();
      expect((await reset(who, code, `Fresh-pass-${n}1`)).status).toBe(204);
      expect((await reset(who, code)).status).toBe(422);
      expect((await login('9000000506', `Fresh-pass-${n}1`)).status).toBe(200); expect((await login(mail, `Fresh-pass-${n}1`)).status).toBe(200);
    }
    expect((await c.get('/customer/me')).status).toBe(401); // signed out everywhere
    expect((await login(mail, PASSWORD)).status).toBe(401);
  });
  it('still answers the apps from before, which send a phone number', async () => {
    await forget(); expect((await post('/auth/code', { type: 'customer', phone: '9000000506', purpose: 'reset' })).status).toBe(200);
    expect((await post('/auth/password/reset', { type: 'customer', phone: '9000000506', code: outbox.at(-1)!.code, newPassword: 'Fresh-pass-22' })).status).toBe(204);
  });
  it('does not reveal who has an account, and keeps customers and providers apart', async () => {
    await forget(); const n = outbox.length;
    const [unknown, known] = [await post('/auth/code', { login: '9000000599' }), await post('/auth/code', { login: '9000000506' })];
    expect([unknown.status, unknown.body]).toEqual([known.status, known.body]); expect(outbox.length).toBe(n + 1);
    expect((await post('/auth/code', { login: mailOf('9000000506'), type: 'provider' })).status).toBe(200); expect(outbox.length).toBe(n + 1);
    expect((await post('/auth/password/reset', { login: '9000000506', type: 'provider', code: outbox.at(-1)!.code, newPassword: 'Fresh-pass-22' })).status).toBe(422);
    for (const bad of ['', 'nonsense', '12345']) expect((await post('/auth/code', { login: bad })).body.error.fields.login).toBeTruthy();
  });
  it('never stores the code, and stops after five wrong tries even with the right one', async () => {
    await forget(); const code = await codeFor('9000000506');
    expect(JSON.stringify(await rows('SELECT * FROM login_codes'))).not.toContain(`"${code}"`);
    for (let i = 0; i < 5; i++) expect((await reset('9000000506', wrong(code))).status).toBe(422);
    expect((await reset('9000000506', code)).status).toBe(422);
  });
  it('rejects expired codes and codes replaced by a newer one', async () => {
    await forget(); const first = await codeFor('9000000506'); let second = await codeFor('9000000506');
    while (second === first) second = await codeFor('9000000506');
    expect((await reset('9000000506', first)).status).toBe(422);
    await pool.query("UPDATE login_codes SET expires_at = now() - interval '1 second'");
    expect((await reset('9000000506', second)).status).toBe(422);
  });
  it('limits how often one person can be emailed', async () => {
    await forget(); const ask = () => post('/auth/code', { login: '9000000506' });
    const both = await Promise.all([ask(), ask()]); expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(JSON.stringify(both.map((r) => r.body))).not.toContain(outbox.at(-1)!.code);
    for (let i = 0; i < 4; i++) await codeFor('9000000506');
    await pool.query("UPDATE login_codes SET created_at = created_at - interval '1 minute'");
    expect((await ask()).status).toBe(429); await forget();
  });
  it('writes a clear email from Shaan', () => {
    const m = message('a@people.test', '012345', 10);
    expect(m.from.name).toBe('Shaan'); expect(m.subject).toContain('012345'); expect(m.text).toContain('012345'); expect(m.html).toContain('012345');
  });
  it('moves the login when staff change a phone number', async () => {
    const c = await app_('customer', '9000000508'); const { id } = ok(await c.get('/customer/me'));
    ok(await root.put(`/admin/customers/${id}`, { fullName: 'Moved', phone: '9000000509', email: mailOf('9000000508') }));
    expect((await c.get('/customer/me')).status).toBe(401);
    expect((await login('9000000508', PASSWORD)).status).toBe(401);
    expect((await login('9000000509', PASSWORD)).status).toBe(200);
  });
});

describe('provider website', () => {
  const register = (phone: string) => http().post('/api/v1/auth/partner/register').send({ fullName: 'Web Provider', phone, email: mailOf(phone), password: PASSWORD });
  it('keeps its session apart from the customer site', async () => {
    const r = await register('9000000601');
    expect(r.status).toBe(201); expect(r.body.data.refreshToken).toBeUndefined();
    const cookie = String(r.headers['set-cookie']?.[0]); expect(cookie).toMatch(/^mana_provider=.*HttpOnly.*SameSite=Strict/);
    expect((await http().post('/api/v1/auth/site/refresh').set('Cookie', cookie.split(';')[0]!)).status).toBe(401);
    expect((await http().post('/api/v1/auth/partner/refresh').set('Cookie', cookie.split(';')[0]!)).status).toBe(200);
    expect((await http().post('/api/v1/auth/site/login').send({ phone: '9000000601', password: PASSWORD })).status).toBe(401); // not a customer
    expect(ok(await client(r.body.data.accessToken).get('/provider/me')).status).toBe('pending');
  });
  it('takes no applications while they are closed', async () => {
    await pool.query(`INSERT INTO settings (key, value) VALUES ('acceptNewProviders', 'false') ON CONFLICT (key) DO UPDATE SET value = 'false'`);
    try { expect((await register('9000000603')).status).toBe(403); } finally { await pool.query(`DELETE FROM settings WHERE key = 'acceptNewProviders'`); }
  });
});

describe('android apps', () => {
  it('offers a download only once an app is built, and shows QR addresses to managers', async () => {
    await rm(config.appsDir, { recursive: true, force: true });
    expect(ok(await http().get('/api/v1/public/apps/customer')).build).toBeNull();
    expect((await http().get('/api/v1/public/apps/customer/download')).status).toBe(404);
    expect((await http().get('/api/v1/public/apps/..%2F..%2F.env/download')).status).toBe(404);
    await mkdir(config.appsDir, { recursive: true }); await writeFile(join(config.appsDir, 'customer.apk'), 'PK test');
    await writeFile(join(config.appsDir, 'apps.json'), JSON.stringify({ customer: { version: '1.0.0', versionCode: 1, bytes: 7, builtAt: new Date().toISOString(), opens: 'http://x' } }));
    const r = await http().get('/api/v1/public/apps/customer/download');
    expect(r.status).toBe(200); expect(r.headers['content-type']).toBe('application/vnd.android.package-archive'); expect(r.headers['content-disposition']).toContain('shaan.apk');
    expect(ok(await root.get('/admin/apps')).map((a: any) => [a.app, a.page.endsWith('/app'), !!a.build])).toEqual([['customer', true, true], ['provider', true, false], ['stall', true, false]]);
    expect(ok(await http().get('/api/v1/public/apps/customer')).build).toMatchObject({ versionCode: 1, bytes: 7 }); // how an installed app knows that it is old
    expect((await http().get('/api/v1/admin/apps')).status).toBe(401);
    // Dev keeps the apps of QA too, each under its own name.
    expect(ok(await http().get('/api/v1/public/apps/customer?of=qa')).build).toBeNull(); expect((await http().get('/api/v1/public/apps/customer?of=../x')).status).toBe(422);
    await mkdir(join(config.appsDir, 'qa'), { recursive: true }); await writeFile(join(config.appsDir, 'qa/customer.apk'), 'PK of qa'); await writeFile(join(config.appsDir, 'qa/apps.json'), JSON.stringify({ customer: { version: '2.0.0', versionCode: 2, bytes: 8, builtAt: new Date().toISOString(), opens: 'http://x' } }));
    expect(ok(await http().get('/api/v1/public/apps/customer?of=qa')).build.versionCode).toBe(2); expect((await http().get('/api/v1/public/apps/customer/download?of=qa')).headers['content-length']).toBe('8'); expect((await http().get('/api/v1/public/apps/customer/download')).headers['content-length']).toBe('7');
    const real = globalThis.fetch; config.APPS_AT = 'https://dev.test';
    globalThis.fetch = (async (u: any, o: any) => (String(u).startsWith('https://dev.test/') ? new Response(JSON.stringify({ data: { build: String(u).includes('/customer?') ? { version: '2.0.0', versionCode: 2, bytes: 8, builtAt: '' } : null } })) : real(u, o))) as typeof fetch;
    try {
      expect(ok(await http().get('/api/v1/public/apps/customer')).build.versionCode).toBe(2); expect(ok(await root.get('/admin/apps')).map((a: any) => !!a.build)).toEqual([true, false, false]);
      const go = await http().get('/api/v1/public/apps/customer/download').redirects(0); expect([go.status, go.headers.location]).toEqual([302, `https://dev.test/api/v1/public/apps/customer/download?of=${config.APP_ENV}`]);
    } finally { globalThis.fetch = real; config.APPS_AT = ''; }
  });
  it('accepts only Google Play links', async () => {
    const s = ok(await root.get('/admin/settings'));
    expect((await root.put('/admin/settings', { ...s, customerStoreUrl: 'https://evil.example/app' })).status).toBe(422);
    ok(await root.put('/admin/settings', { ...s, customerStoreUrl: 'https://play.google.com/store/apps/details?id=x' }));
    expect(ok(await http().get('/api/v1/public/apps/customer')).storeUrl).toContain('play.google.com');
    ok(await root.put('/admin/settings', s));
  });
});

describe('booking lifecycle across both apps', () => {
  let customer: Client, stranger: Client, provider: Client, providerId: string, booking: any;
  const book = (over = {}) => ({ serviceId: svc.id, scheduledDate: day(3), startTime: '10:00', locationId: village.id, address: '1-23, Main Road', ...over });
  beforeAll(async () => {
    customer = await app_('customer', '9000000101'); stranger = await app_('customer', '9000000102');
    provider = await app_('provider', '+91 90000 00103', { experienceYears: 4 });
    providerId = ok(await provider.get('/provider/me')).id;
  });
  it('takes a provider from application to approval', async () => {
    expect((await provider.post(`/provider/bookings/${svc.id}/start`)).status).toBe(403);
    expect(ok(await provider.post(`/provider/services/${svc.id}`), 201).status).toBe('pending');
    ok(await provider.patch('/provider/me', { areaIds: [village.id] }));
    expect((await root.post(`/admin/providers/${providerId}/status`, { status: 'rejected' })).status).toBe(422);
    ok(await root.post(`/admin/providers/${providerId}/status`, { status: 'approved' }));
    ok(await root.patch(`/admin/providers/${providerId}/services/${svc.id}`, { status: 'approved' }));
  });
  it('encrypts bank details, masks them, and logs every reveal', async () => {
    expect((await provider.put('/provider/me/bank', { accountHolder: 'Test', bankName: 'Bank', ifsc: 'SBIN0001234', accountNumber: '123456789012' })).status).toBe(204);
    const raw = (await one('SELECT * FROM provider_payment_details WHERE provider_id = $1', [providerId]))!;
    expect(JSON.stringify(raw)).not.toContain('123456789012');
    const seen = await support.get(`/admin/providers/${providerId}`);
    expect(seen.body.data.paymentDetails.accountLast4).toBe('9012');
    expect(JSON.stringify(seen.body)).not.toMatch(/123456789012|ncrypted/);
    expect((await support.post(`/admin/providers/${providerId}/reveal`, { what: 'bank' })).status).toBe(403);
    expect(ok(await root.post(`/admin/providers/${providerId}/reveal`, { what: 'bank' })).accountNumber).toBe('123456789012');
    expect(await one(`SELECT 1 FROM audit_logs WHERE action = 'reveal' AND entity_id = $1`, [providerId])).toBeTruthy();
  });
  it('lets a customer book by talking to an assistant', async () => {
    const back = 'https://claude.ai/api/mcp/auth_callback', verifier = 'v'.repeat(64), challenge = createHash('sha256').update(verifier).digest('base64url');
    const no = await http().post('/mcp').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(no.status).toBe(401); expect(no.headers['www-authenticate']).toContain('/.well-known/oauth-protected-resource/mcp');
    expect((await http().get('/.well-known/oauth-authorization-server')).body.code_challenge_methods_supported).toEqual(['S256']);
    expect((await http().post('/mcp/register').send({ redirect_uris: ['https://evil.example/cb'] })).status).toBe(400);
    const { client_id } = (await http().post('/mcp/register').send({ client_name: '<b>Claude</b>', redirect_uris: [back] })).body;
    const ask = { response_type: 'code', client_id, redirect_uri: back, code_challenge: challenge, code_challenge_method: 'S256', state: 'abc' };
    const form = await http().get('/mcp/authorize').query(ask);
    expect(form.status).toBe(200); expect(form.text).not.toContain('<b>Claude</b>'); expect(form.headers['content-security-policy']).toContain("form-action 'self' https://claude.ai");
    expect((await http().get('/mcp/authorize').query({ ...ask, redirect_uri: 'https://claude.ai/other' })).status).toBe(400);
    const email = 'talker@test.example'; ok(await http().post('/api/v1/auth/register/customer').send({ fullName: 'Talking Person', email, phone: '9000000177', password: PASSWORD, locationId: village.id }), 201);
    expect((await http().post('/mcp/authorize').type('form').send({ ...ask, login: email, password: 'wrong-password-1' })).status).toBe(401);
    const done = await http().post('/mcp/authorize').type('form').send({ ...ask, login: email, password: PASSWORD, can: ['book', 'change', 'pay', 'nonsense'] });
    expect(done.status).toBe(303); const to = new URL(done.headers.location!); expect(to.searchParams.get('state')).toBe('abc');
    const trade = (over = {}) => http().post('/mcp/token').type('form').send({ grant_type: 'authorization_code', client_id, redirect_uri: back, code: to.searchParams.get('code'), code_verifier: verifier, ...over });
    expect((await trade({ code_verifier: 'x'.repeat(64) })).status).toBe(400);
    const first = (await trade()).body; expect(first.token_type).toBe('Bearer');
    expect((await trade()).status).toBe(400); // a code works once
    const { access_token } = (await http().post('/mcp/token').type('form').send({ grant_type: 'refresh_token', client_id, refresh_token: first.refresh_token })).body;
    expect((await http().get('/api/v1/customer/me').set('Authorization', `Bearer ${access_token}`)).status).toBe(401); // it opens nothing but /mcp
    const rpc = async (method: string, params?: object) => (await http().post('/mcp').set('Authorization', `Bearer ${access_token}`).send({ jsonrpc: '2.0', id: 1, method, params })).body.result;
    const use = async (name: string, args = {}) => { const x = await rpc('tools/call', { name, arguments: args }); return x.isError ? x.content[0].text as string : JSON.parse(x.content[0].text); };
    expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).protocolVersion).toBe('2025-06-18');
    const { tools } = await rpc('tools/list'); expect(tools.length).toBe(15); expect(tools.map((x: any) => x.name)).not.toContain('send_message'); for (const x of tools) expect(x.inputSchema.type).toBe('object');
    expect((await use('find_places', { search: village.name })).data[0].id).toBe(village.id);
    expect((await use('find_services', { locationId: village.id })).data.some((x: any) => x.id === svc.id)).toBe(true);
    expect((await use('service_details', { slug: svc.slug })).data.id).toBe(svc.id);
    expect((await use('free_times', { slug: svc.slug, date: day(3), locationId: village.id })).data).toBeTruthy();
    expect((await use('price_quote', { serviceId: svc.id })).data.total).toBeGreaterThan(0);
    expect(await use('book', { serviceId: svc.id })).toContain(':'); // says what is missing
    const made = await use('book', book({ scheduledDate: day(6) })); expect(made.link).toContain(`/bookings/${made.data.id}`);
    expect((await use('my_bookings')).data.map((x: any) => x.id)).toEqual([made.data.id]);
    expect(await use('booking_details', { id: '../me' })).toContain('missing');
    expect((await stranger.get(`/customer/bookings/${made.data.id}`)).status).toBe(404);
    expect(await use('send_message', { id: made.data.id, body: 'Hi' })).toContain('did not allow');
    expect('startCode' in (await use('booking_details', { id: made.data.id })).data).toBe(false); // codes were not allowed
    expect((await use('send_pay_alert', { id: made.data.id }))).toBeTruthy();
    expect((await use('cancel_booking', { id: made.data.id, reason: 'Changed my mind' })).done).toBe(true);
    expect((await use('booking_details', { id: made.data.id })).data.status).toBe('cancelled');
  });
  it('enforces the service rules when booking', async () => {
    const field = async (over: object) => Object.keys((await customer.post('/customer/bookings', book(over))).body.error.fields)[0];
    expect(await field({ startTime: '20:00' })).toBe('startTime');
    expect(await field({ scheduledDate: day(-1) })).toBe('scheduledDate');
    expect(await field({ scheduledDate: day(60) })).toBe('startTime');
    expect(await field({ locationId: otherVillage.id })).toBe('locationId');
    expect(await field({ address: '' })).toBe('address');
    expect(await field({ couponCode: 'NOPE' })).toBe('couponCode');
  });
  it('applies a coupon once per customer', async () => {
    ok(await manager.post('/admin/promotions', { name: 'Welcome', type: 'coupon', startsAt: day(-1), endsAt: day(10), discountType: 'percent', discountValue: 20, maxDiscount: 80, couponCode: 'welcome20', perCustomerLimit: 1 }), 201);
    booking = ok(await customer.post('/customer/bookings', book({ couponCode: 'WELCOME20' })), 201);
    expect(booking).toMatchObject({ status: 'requested', price: 500, discount: 80, total: 420 });
    expect((await customer.post('/customer/bookings', book({ couponCode: 'WELCOME20', startTime: '14:00' }))).body.error.fields.couponCode).toBeTruthy();
  });
  it('keeps bookings private to their owner', async () => {
    expect((await stranger.get(`/customer/bookings/${booking.id}`)).status).toBe(404);
    expect((await stranger.post(`/customer/bookings/${booking.id}/cancel`, { reason: 'x' })).status).toBe(404);
    expect((await provider.get(`/provider/bookings/${booking.id}`)).status).toBe(404);
  });
  it('follows the status flow and prevents double-booking', async () => {
    expect((await support.post(`/admin/bookings/${booking.id}/status`, { status: 'completed' })).status).toBe(409);
    ok(await support.post(`/admin/bookings/${booking.id}/status`, { status: 'confirmed' }));
    const [best] = ok(await support.get(`/admin/bookings/${booking.id}/candidates`));
    expect(best).toMatchObject({ id: providerId, blockers: [], warnings: [] });
    ok(await support.post(`/admin/bookings/${booking.id}/assign`, { providerId }));
    const { customerId: _, ...visit } = { customerId: '', ...book({ startTime: '10:30' }) }, second = ok(await support.post('/admin/bookings', { ...visit, customerId: ok(await stranger.get('/customer/me')).id }), 201);
    const clash = await support.post(`/admin/bookings/${second.id}/assign`, { providerId }); expect(clash.status).toBe(409); expect(clash.body.error).toMatchObject({ code: 'needs_override', message: 'Already booked at this time' });
    expect((await stranger.post(`/customer/bookings/${second.id}/cancel`, { reason: 'Changed my mind' })).status).toBe(204);
  });
  it('keeps staff notes out of the apps', async () => {
    ok(await support.post(`/admin/bookings/${booking.id}/messages`, { body: 'Internal: VIP', isInternal: true }), 201);
    const own = ok(await customer.get(`/customer/bookings/${booking.id}`));
    expect(own).toMatchObject({ canCancel: true, canReschedule: true, cancelFee: 0, service: { published: true } });
    expect(ok(await customer.get(`/public/services?ids=${svc.id}`)).map((x: any) => x.id)).toEqual([svc.id]);
    expect((await customer.post(`/customer/bookings/${booking.id}/messages`, { body: 'Please bring a ladder' })).status).toBe(204);
    expect(ok(await provider.get(`/provider/bookings/${booking.id}`)).messages.map((m: any) => m.body)).toEqual(['Please bring a ladder']);
  });
  it('limits rescheduling and records it', async () => {
    expect((await customer.post(`/customer/bookings/${booking.id}/reschedule`, { scheduledDate: day(4), startTime: '11:00' })).status).toBe(204);
    const b = ok(await support.get(`/admin/bookings/${booking.id}`));
    expect(b).toMatchObject({ scheduledDate: day(4), startTime: '11:00', endTime: '12:00', rescheduleCount: 1 });
  });
  it('takes online payments once, and only when Cashfree confirms them', async () => {
    Object.assign(config, { CASHFREE_APP_ID: 'TEST-app', CASHFREE_SECRET_KEY: 'test-secret', CASHFREE_ENV: 'sandbox' });
    const orders = new Map<string, any>(), real = globalThis.fetch;
    globalThis.fetch = (async (url: string, o: any) => {
      expect(url).toMatch(/^https:\/\/sandbox\.cashfree\.com\/pg\/orders/);
      const id = decodeURIComponent(url.split('/')[5] ?? '');
      if (o.method === 'POST') { const b = JSON.parse(o.body), order = { ...b, order_status: 'ACTIVE', payment_session_id: `session_${b.order_id}` }; orders.set(b.order_id, order); return Response.json(order); }
      return Response.json(url.endsWith('/payments') ? [{ cf_payment_id: 77, payment_status: orders.get(id).order_status === 'PAID' ? 'SUCCESS' : 'FAILED' }] : orders.get(id));
    }) as typeof fetch;
    const started = (id: string) => pool.query(`UPDATE bookings SET status = 'in_progress', provider_id = $2 WHERE id = $1`, [id, providerId]);
    const hook = (id: string, key = 'test-secret') => { const raw = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: id } } }); return http().post('/api/v1/payments/cashfree').set({ 'Content-Type': 'application/json', 'x-webhook-timestamp': '1', 'x-webhook-signature': createHmac('sha256', key).update(`1${raw}`).digest('base64') }).send(raw); };
    try {
      ok(await manager.post('/admin/services/advance', { ids: [svc.id], amount: 0 }));
      const x = ok(await stranger.post('/customer/bookings', book({ scheduledDate: day(5) })), 201), at = `/customer/bookings/${x.id}`;
      expect((await stranger.post(`${at}/pay`)).status).toBe(409); // not accepted yet
      ok(await support.post(`/admin/bookings/${x.id}/status`, { status: 'confirmed' }));
      expect(ok(await stranger.get(at)).payNow).toBe(0); expect((await stranger.post(`${at}/pay`)).status).toBe(409); // not before the work starts
      await started(x.id); expect(ok(await stranger.get(at))).toMatchObject({ payNow: 500, finishCode: null });
      expect((await customer.post(`${at}/pay`)).status).toBe(404);
      const s = ok(await stranger.post(`${at}/pay`));
      expect(s).toMatchObject({ mode: 'sandbox', amount: 500 });
      expect(ok(await stranger.post(`${at}/pay`)).sessionId).toBe(s.sessionId); // a second window reuses the order
      const id = [...orders.keys()][0]!;
      expect((await hook(id, 'wrong')).status).toBe(400);
      expect(ok(await hook(id)).status).toBe('open'); // the message alone proves nothing
      expect(ok(await stranger.post(`${at}/pay/check`)).paymentStatus).toBe('unpaid');
      expect(ok(await stranger.post(`${at}/pay/alert`))).toMatchObject({ sent: false, amount: expect.any(Number) }); // no phone is signed in
      await stranger.put('/customer/me/device', { token: 'pay-alert-phone-'.repeat(3) });
      expect(ok(await stranger.post(`${at}/pay/alert`))).toMatchObject({ sent: true }); expect(ok(await stranger.post(`${at}/pay/alert`)).sent).toBe(false);
      orders.get(id).order_status = 'PAID';
      await Promise.all([hook(id), hook(id), stranger.post(`${at}/pay/check`)]);
      expect(await one(`SELECT title FROM notifications WHERE link LIKE $1 AND title LIKE 'Pay %'`, [`%${at.split('/').pop()}%`])).toBeTruthy(); await rows(`DELETE FROM devices WHERE token LIKE 'pay-alert%'`);
      expect(ok(await hook(id)).status).toBe('paid');
      expect(ok(await stranger.post(`${at}/pay/alert`))).toMatchObject({ sent: false, amount: 0 });
      expect(ok(await hook('unknown')).status).toBe('ignored');
      expect(ok(await stranger.get(at))).toMatchObject({ paymentStatus: 'paid', payNow: 0, finishCode: expect.stringMatching(/^\d{4}$/) });
      expect(ok(await support.get(`/admin/bookings/${x.id}`)).payments).toMatchObject([{ kind: 'payment', amount: 500, method: 'gateway', reference: '77' }]);
      expect((await stranger.post(`${at}/pay`)).status).toBe(409);
      expect(orders.size).toBe(1);

      // An advance of ₹30 on a ₹500 job: no phone rings until it is paid, and ₹470 is left at the end.
      expect((await support.post('/admin/services/advance', { ids: [svc.id], amount: 30 })).status).toBe(403);
      ok(await manager.post('/admin/services/advance', { ids: [svc.id], amount: 30 }));
      expect(ok(await stranger.post('/customer/quote', { serviceId: svc.id }))).toMatchObject({ total: 500, advance: 30 });
      const y = ok(await stranger.post('/customer/bookings', book({ scheduledDate: day(6) })), 201), its = `/customer/bookings/${y.id}`;
      const calling = async () => (await one('SELECT rings, advance_waiting FROM bookings WHERE id = $1', [y.id]))!;
      expect(y.advance).toBe(30); expect(await calling()).toEqual({ rings: false, advance_waiting: true });
      expect(ok(await stranger.get(its))).toMatchObject({ payNow: 30, paid: 0, advanceWaiting: true });
      expect(ok(await stranger.post(`${its}/pay`)).amount).toBe(30);
      const adv = [...orders.keys()].at(-1)!; orders.get(adv).order_status = 'PAID'; await hook(adv);
      expect(await calling()).toEqual({ rings: true, advance_waiting: false });
      expect(ok(await stranger.get(its))).toMatchObject({ payNow: 0, paid: 30, advanceWaiting: false, paymentStatus: 'partially_paid' });
      ok(await support.post(`/admin/bookings/${y.id}/status`, { status: 'confirmed' }));
      expect(ok(await stranger.get(its)).payNow).toBe(0); // the rest waits until the work has started
      expect((await stranger.post(`${its}/cancel`, { reason: 'Changed my mind' })).status).toBe(204);
      expect(await rows(`SELECT DISTINCT title FROM notifications WHERE link = $1 AND title LIKE 'Return%'`, [`/bookings/${y.id}`])).toEqual([{ title: `Return ₹30 for ${y.code}` }]);
      expect((ok(await stranger.get('/customer/notifications')) as any[]).filter((n) => n.link === y.id)[0]).toMatchObject({ title: '₹30 is coming back to you' });

      // Left unpaid for half an hour: removed, unless the money turns out to be there.
      const [late, never] = [ok(await stranger.post('/customer/bookings', book({ scheduledDate: day(7) })), 201), ok(await stranger.post('/customer/bookings', book({ scheduledDate: day(8) })), 201)];
      ok(await stranger.post(`/customer/bookings/${late.id}/pay`)); orders.get([...orders.keys()].at(-1)!).order_status = 'PAID';
      ok(await stranger.post(`/customer/bookings/${never.id}/pay`)); const left = orders.get([...orders.keys()].at(-1)!);
      await pool.query(`UPDATE bookings SET created_at = now() - interval '31 minutes' WHERE id = ANY($1)`, [[late.id, never.id]]);
      await clearUnpaid();
      expect(ok(await stranger.get(`/customer/bookings/${late.id}`))).toMatchObject({ status: 'requested', paid: 30 });
      expect(ok(await stranger.get(`/customer/bookings/${never.id}`)).status).toBe('requested'); // the payment page is still open
      left.order_status = 'EXPIRED'; await clearUnpaid();
      expect(ok(await stranger.get(`/customer/bookings/${never.id}`))).toMatchObject({ status: 'cancelled', payNow: 0 });
      ok(await manager.post('/admin/services/advance', { ids: [svc.id], amount: 0 }));
    } finally { globalThis.fetch = real; Object.assign(config, { CASHFREE_APP_ID: '', CASHFREE_SECRET_KEY: '' }); }
  });
  it('completes, takes payment and accepts one review', async () => {
    expect((await customer.post(`/customer/bookings/${booking.id}/review`, { rating: 5 })).status).toBe(409);
    // The office sent them, so there is no code. Now they take the same job in the app themselves.
    expect(ok(await customer.get(`/customer/bookings/${booking.id}`))).toMatchObject({ startCode: null, needsCodes: false }); expect(ok(await provider.get(`/provider/bookings/${booking.id}`)).startNeedsCode).toBe(false);
    ok(await support.post(`/admin/bookings/${booking.id}/status`, { status: 'confirmed' }));
    const offer = (await one(`UPDATE job_offers SET status = 'ringing', answered_at = NULL WHERE booking_id = $1 AND provider_id = $2 RETURNING id`, [booking.id, providerId]))!; ok(await provider.post(`/provider/offers/${offer.id}/accept`));
    // The customer reads a start code to the provider at the door. Nobody else sees it.
    const go = (code?: string) => provider.post(`/provider/bookings/${booking.id}/start`, code === undefined ? undefined : { code });
    const door = ok(await customer.get(`/customer/bookings/${booking.id}`)).startCode; expect(door).toMatch(/^\d{4}$/);
    expect(ok(await customer.get('/customer/notifications')).map((x: any) => x.title)).toContain(`Your start code is ${door}`);
    for (const seen of [await provider.get(`/provider/bookings/${booking.id}`), await provider.get('/provider/notifications'), await root.get(`/admin/bookings/${booking.id}`)]) { expect(seen.status).toBe(200); expect(JSON.stringify(seen.body)).not.toMatch(/startCode|start code is/); }
    expect(ok(await provider.get(`/provider/bookings/${booking.id}`))).toMatchObject({ startNeedsCode: true, providerEarning: 336 }); // 80% of 420
    const bad = door === '0000' ? '1111' : '0000';
    for (const code of [undefined, '12', bad, bad, bad, bad, bad]) expect((await go(code)).body.error.fields.code).toBeTruthy();
    expect((await go(door)).status).toBe(429);
    await pool.query(`UPDATE bookings SET start_locked_until = now() - interval '1 second' WHERE id = $1`, [booking.id]);
    expect((await go(door)).status).toBe(204); expect((await go(door)).status).toBe(409);
    expect(ok(await customer.get(`/customer/bookings/${booking.id}`)).startCode).toBeNull();
    expect(ok(await provider.get('/provider/bookings?sort=soonest'))[0]).toMatchObject({ address: '1-23, Main Road', customerName: 'Test customer' });
    expect((await provider.post('/provider/me/activity', { active: false })).status).toBe(204); // paused, but may finish this job
    const at = `/provider/bookings/${booking.id}`, finish = (code?: string) => provider.post(`${at}/complete`, code === undefined ? undefined : { code });
    const own = async () => ok(await customer.get(`/customer/bookings/${booking.id}`)), pay = { kind: 'payment', amount: 420, method: 'cash' };
    expect(await own()).toMatchObject({ finishCode: null });
    for (const code of [undefined, '1234']) expect((await finish(code)).body.error.message).toMatch(/has not paid yet/);
    expect((await support.post(`/admin/bookings/${booking.id}/payments`, pay)).status).toBe(403);
    expect((await root.post(`/admin/bookings/${booking.id}/payments`, { ...pay, amount: 421 })).status).toBe(422);
    ok(await root.post(`/admin/bookings/${booking.id}/payments`, { ...pay, amount: 100 }), 201); expect((await own()).finishCode).toBeNull(); // a part is not enough
    expect(ok(await root.post(`/admin/bookings/${booking.id}/payments`, { ...pay, amount: 320 }), 201).paymentStatus).toBe('paid');
    let pin = (await own()).finishCode; expect(pin).toMatch(/^\d{4}$/);
    expect(ok(await customer.get('/customer/notifications')).map((x: any) => x.title)).toContain(`Your finish code is ${pin}`);
    // Only the customer sees it. The provider just learns that it is ready.
    for (const seen of [await provider.get(at), await provider.get('/provider/bookings'), await provider.get('/provider/notifications'), await root.get(`/admin/bookings/${booking.id}`), await root.get('/admin/bookings')]) { expect(seen.status).toBe(200); expect(JSON.stringify(seen.body)).not.toMatch(new RegExp(`finishCode|code is ${pin}`)); }
    expect(ok(await provider.get(at)).finishReady).toBe(true);
    // Money back closes the job again, and paying gives a new code.
    ok(await root.post(`/admin/bookings/${booking.id}/payments`, { ...pay, kind: 'refund', amount: 20 }), 201); expect((await own()).finishCode).toBeNull(); expect((await finish(pin)).status).toBe(409);
    ok(await root.post(`/admin/bookings/${booking.id}/payments`, { ...pay, amount: 20 }), 201); pin = (await own()).finishCode; expect(pin).toMatch(/^\d{4}$/);
    const wrong = pin === '0000' ? '1111' : '0000';
    for (const code of [undefined, '', '12', wrong, wrong, wrong, wrong, wrong]) expect((await finish(code)).body.error.fields.code).toBeTruthy();
    expect((await finish(pin)).status).toBe(429); // five wrong codes lock it for a while
    await pool.query(`UPDATE bookings SET finish_locked_until = now() - interval '1 second' WHERE id = $1`, [booking.id]);
    expect((await finish(pin)).status).toBe(204); expect((await finish(pin)).status).toBe(409);
    expect(ok(await provider.get(at))).toMatchObject({ address: '', customerNotes: '', customer: { phone: null }, finishReady: false });
    expect((await own()).finishCode).toBeNull();
    expect((await provider.post('/provider/me/activity', { active: true })).status).toBe(204);
    ok(await customer.post(`/customer/bookings/${booking.id}/review`, { rating: 2, comment: 'Late' }), 201);
    expect((await customer.post(`/customer/bookings/${booking.id}/review`, { rating: 5 })).status).toBe(409);
    // The work is done, so nobody can write any more.
    for (const [who, side] of [[customer, 'customer'], [provider, 'provider']] as const) expect((await who.post(`/${side}/bookings/${booking.id}/messages`, { body: 'Hello?' })).status).toBe(409);
    // Both keep a history that says who did the work, for whom, and how it was rated.
    expect(ok(await customer.get('/customer/bookings?status=completed,cancelled,rejected')).find((x: any) => x.id === booking.id)).toMatchObject({ providerName: 'Test provider', rating: 2, completedAt: expect.any(String) });
    expect(ok(await provider.get('/provider/bookings?status=completed'))[0]).toMatchObject({ customerName: 'Test customer', rating: 2 });
    expect(ok(await provider.get('/provider/reviews'))).toMatchObject([{ rating: 2, comment: 'Late', customerName: 'Test' }]);
    const events = ok(await root.get(`/admin/bookings/${booking.id}`)).history.map((h: any) => h.toStatus);
    expect(events).toEqual(['requested', 'confirmed', 'provider_assigned', 'provider_assigned', 'confirmed', 'provider_assigned', ...Array(5).fill('in_progress'), 'completed']); // starting, and four payments
  });
  it('asks no codes from someone whom the office sent, but still waits for the money', async () => {
    const x = ok(await stranger.post('/customer/bookings', book({ scheduledDate: day(9) })), 201), at = `/provider/bookings/${x.id}`, own = async () => ok(await stranger.get(`/customer/bookings/${x.id}`));
    ok(await manager.post(`/admin/bookings/${x.id}/status`, { status: 'confirmed' })); ok(await manager.post(`/admin/bookings/${x.id}/assign`, { providerId })); // managers send people too, but do not cancel or set prices
    expect((await manager.post(`/admin/bookings/${x.id}/status`, { status: 'cancelled', note: 'x' })).status).toBe(403); expect((await manager.post(`/admin/bookings/${x.id}/price`, { price: 1 })).status).toBe(403);
    const shot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), snap = (stage: string, who = provider) => http().post(`/api/v1${at}/photos?stage=${stage}`).set('Authorization', `Bearer ${who.token}`).attach('file', shot, 'a.png');
    const before = ok(await snap('before'), 201); expect((await snap('after')).status).toBe(409); // the work has not begun
    expect((await snap('before', stranger)).status).toBe(403); expect((await http().get(before.url)).status).toBe(200);
    expect((await provider.post(`${at}/start`)).status).toBe(204);
    for (let n = 0; n < 3; n++) ok(await snap('after'), 201);
    expect((await snap('after')).body.error.message).toMatch(/up to 3/);
    expect((await own()).photos.map((f: any) => f.stage)).toEqual(['before', 'after', 'after', 'after']); expect(ok(await root.get(`/admin/bookings/${x.id}`)).photos).toHaveLength(4);
    expect((await provider.del(`${at}/photos/${before.id}`)).status).toBe(204); expect((await http().get(before.url)).status).toBe(404);
    expect((await own()).redoUntil).toBeNull(); expect((await stranger.post(`/customer/bookings/${x.id}/redo`, { reason: 'Early' })).status).toBe(409);
    expect(ok(await provider.get(at))).toMatchObject({ finishReady: false, finishNeedsCode: false }); expect((await provider.post(`${at}/complete`)).body.error.message).toMatch(/has not paid yet/);
    ok(await root.post(`/admin/bookings/${x.id}/payments`, { kind: 'payment', method: 'cash', amount: 500 }), 201);
    expect(await own()).toMatchObject({ startCode: null, finishCode: null, needsCodes: false }); expect(ok(await provider.get(at)).finishReady).toBe(true);
    expect(JSON.stringify(ok(await stranger.get('/customer/notifications')).filter((n: any) => n.link === x.id))).not.toMatch(/code is|get a code/);
    expect((await provider.post(`${at}/complete`)).status).toBe(204); expect((await own()).status).toBe('completed');
    // Work that was not good is done again for free, asked once and in time.
    expect((await snap('after')).status).toBe(409); expect(Date.parse((await own()).redoUntil)).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect((await customer.post(`/customer/bookings/${x.id}/redo`, { reason: 'Not mine' })).status).toBe(404);
    await pool.query(`UPDATE bookings SET completed_at = completed_at - interval '8 days' WHERE id = $1`, [x.id]); expect((await stranger.post(`/customer/bookings/${x.id}/redo`, { reason: 'Late' })).status).toBe(409);
    await pool.query(`UPDATE bookings SET completed_at = completed_at + interval '8 days' WHERE id = $1`, [x.id]);
    const asked = ok(await stranger.post(`/customer/bookings/${x.id}/redo`, { reason: 'The tap leaks again' }), 201); expect((await stranger.post(`/customer/bookings/${x.id}/redo`, { reason: 'Again' })).status).toBe(409);
    expect(await own()).toMatchObject({ redoUntil: null, redoAsked: true, issues: [{ subject: 'Free redo asked', status: 'open' }] });
    await pool.query('DELETE FROM customer_issues WHERE id = $1', [asked.id]);
    // Out of the way of the counts below.
    await pool.query('DELETE FROM wallet_entries WHERE booking_id = $1', [x.id]); await pool.query('DELETE FROM bills WHERE booking_id = $1', [x.id]); await pool.query('DELETE FROM payments WHERE booking_id = $1', [x.id]); await pool.query('DELETE FROM bookings WHERE id = $1', [x.id]);
  });
  it('sends money back through Cashfree once, and counts it only when it went', async () => {
    Object.assign(config, { CASHFREE_APP_ID: 'TEST-app', CASHFREE_SECRET_KEY: 'test-secret', CASHFREE_ENV: 'sandbox' });
    const x = ok(await support.post('/admin/bookings', { customerId: ok(await stranger.get('/customer/me')).id, ...book({ scheduledDate: day(12) }) }), 201), asked: any[] = [], real = globalThis.fetch;
    let says: () => Response | Promise<Response> = () => Response.json({}), looks = says;
    globalThis.fetch = (async (url: string, o: any) => { expect(url).toMatch(/^https:\/\/sandbox\.cashfree\.com\/pg\/orders\/ord-[12]\/refunds/); if (o.method === 'POST') { asked.push(JSON.parse(o.body)); return says(); } return looks(); }) as typeof fetch;
    const answer = (refund_status: string) => () => Response.json({ cf_refund_id: 'cf1', refund_id: asked.at(-1).refund_id, refund_amount: asked.at(-1).refund_amount, refund_status });
    const back = (amount: number, who = root) => who.post(`/admin/bookings/${x.id}/refund`, { amount }), seen = async () => ok(await root.get(`/admin/bookings/${x.id}`)), wait = () => pool.query(`UPDATE refunds SET checked_at = now() - interval '5 minutes'`);
    try {
      expect((await back(10)).status).toBe(422); // nothing was paid online
      for (const [id, amount] of [['ord-1', 100], ['ord-2', 400]] as const) { const p = (await one(`INSERT INTO payments (booking_id, kind, amount, method) VALUES ($1, 'payment', $2, 'gateway') RETURNING id`, [x.id, amount]))!; await pool.query(`INSERT INTO payment_orders (id, booking_id, amount, session_id, status, payment_id, created_at) VALUES ($1, $2, $3, 's', 'paid', $4, now() + $5::interval)`, [id, x.id, amount, p.id, id === 'ord-2' ? '1 second' : '0']); }
      expect((await back(10, support)).status).toBe(403); expect((await back(501)).status).toBe(422); expect((await seen()).onlineLeft).toBe(500);
      await pool.query(`UPDATE bookings SET status = 'completed', provider_id = $2 WHERE id = $1`, [x.id, providerId]); expect((await back(10, manager)).status).toBe(403); expect(asked).toHaveLength(0); await pool.query(`UPDATE bookings SET status = 'confirmed', provider_id = NULL WHERE id = $1`, [x.id]); // finished work is for admins
      says = answer('SUCCESS'); expect(ok(await back(50, manager)).status).toBe('done');
      expect(asked).toMatchObject([{ refund_amount: 50 }]); expect(await seen()).toMatchObject({ onlineLeft: 450, refunds: [] });
      expect((await seen()).payments.at(-1)).toMatchObject({ kind: 'refund', amount: 50, method: 'gateway', reference: 'cf1' });
      expect(ok(await stranger.get('/customer/notifications')).map((n: any) => n.title)).toContain('We sent back ₹50');
      // The bank takes its time: it is on its way, so it cannot be sent again, by hand either.
      says = answer('PENDING'); expect(ok(await back(300)).status).toBe('open'); expect(await seen()).toMatchObject({ onlineLeft: 150, refunds: [{ amount: 300, status: 'open' }] });
      expect((await back(151)).status).toBe(422); expect((await root.post(`/admin/bookings/${x.id}/payments`, { kind: 'refund', method: 'cash', amount: 151 })).status).toBe(422);
      looks = answer('SUCCESS'); await checkRefunds(); expect((await seen()).refunds).toHaveLength(1); // not asked again at once
      await wait(); await Promise.all([checkRefunds(), checkRefunds()]); expect((await seen()).payments.filter((p: any) => p.kind === 'refund').map((p: any) => p.amount)).toEqual([50, 300]);
      // No answer at all: the same id is used again, so the money cannot go twice.
      says = () => { throw new Error('offline'); }; expect(ok(await back(50)).status).toBe('open'); const id = asked.at(-1).refund_id;
      looks = () => Response.json({ message: 'none' }, { status: 404 }); says = answer('SUCCESS'); await wait(); await checkRefunds(); expect(asked.at(-1).refund_id).toBe(id); expect(await seen()).toMatchObject({ refunds: [], onlineLeft: 100 });
      // Refused: the office hears why, and may try again.
      says = () => Response.json({ message: 'Not enough balance' }, { status: 400 }); expect(ok(await back(100))).toEqual({ status: 'failed', problem: 'Not enough balance' }); expect((await seen()).onlineLeft).toBe(100);
      expect(asked.at(-1).refund_amount).toBe(100); expect(await one(`SELECT 1 x FROM notifications WHERE title LIKE 'The refund of ₹100%'`)).toBeTruthy();
    } finally { globalThis.fetch = real; Object.assign(config, { CASHFREE_APP_ID: '', CASHFREE_SECRET_KEY: '' }); await pool.query('UPDATE bookings SET rings = false WHERE id = $1', [x.id]); }
  });
  it('gives one bill for a finished, paid job, and keeps what it said', async () => {
    const bill = ok(await customer.get(`/customer/bookings/${booking.id}`)).bill; expect(bill).toMatchObject({ number: 'HW-00001', token: expect.stringMatching(/^[0-9a-f]{48}$/) });
    expect(ok(await customer.get('/customer/notifications'))).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Your bill is ready', link: booking.id })]));
    const read = async (lang = 'en') => ok(await http().get(`/api/v1/public/bills/${bill.token}?lang=${lang}`)), b = await read();
    expect(b).toMatchObject({ number: 'HW-00001', code: booking.code, total: 420, paid: 440, refunded: 20, customer: { name: 'Test customer' }, provider: 'Test provider', business: { name: 'Shaan', gstin: '' } });
    expect(JSON.stringify({ ...b, token: '' })).not.toMatch(/9\d{9}/); // nobody's phone number
    await pool.query(`UPDATE customers SET full_name = 'Somebody else' WHERE full_name = 'Test customer'`); expect((await read('te')).customer.name).toBe('Test customer');
    await pool.query(`UPDATE customers SET full_name = 'Test customer' WHERE full_name = 'Somebody else'`);
    for (const bad of ['0'.repeat(48), 'x', bill.number]) expect((await http().get(`/api/v1/public/bills/${bad}`)).status).toBe(404);
    const m = billMail('a@b.test', { ...b, customer: { name: '<b>Ravi</b>' }, business: { name: 'Shaan' } }, 'hi', 'https://x.test'); expect(m.html).toContain(`https://x.test/bill/${bill.token}`); expect(m.html).not.toContain('<b>Ravi'); expect(m.subject).toContain('HW-00001');
    expect((await customer.post(`/admin/bookings/${booking.id}/bill/send`)).status).toBeGreaterThanOrEqual(401); ok(await root.post(`/admin/bookings/${booking.id}/bill/send`));
    expect((await provider.get(`/provider/bookings/${booking.id}`)).body.data.bill).toBeUndefined();
    const s = ok(await root.get('/admin/settings')); expect((await root.put('/admin/settings', { ...s, gstin: 'ABC' })).status).toBe(422); ok(await root.put('/admin/settings', { ...s, gstin: '' }));
  });
  it('credits the wallet, follows refunds and pays withdrawals once', async () => {
    const wallet = async () => ok(await provider.get('/provider/wallet')), pay = (o: object) => root.post(`/admin/bookings/${booking.id}/payments`, { kind: 'payment', method: 'cash', ...o });
    await pool.query('DELETE FROM provider_payment_details WHERE provider_id = $1', [providerId]);
    expect(await wallet()).toMatchObject({ balance: 336, earned: 336, billed: 420, commission: 84, bank: null, waiting: null, jobs: 1 });
    // Changing the service later does not touch a job already taken.
    expect((await support.post('/admin/services/commission', { ids: [svc.id], type: 'percent', value: 10 })).status).toBe(403);
    expect((await manager.post('/admin/services/commission', { ids: [svc.id], type: 'percent', value: 101 })).status).toBe(422);
    ok(await manager.post('/admin/services/commission', { ids: [svc.id], type: 'flat', value: 50 })); expect((await wallet()).balance).toBe(336);
    expect(ok(await manager.get(`/admin/services/${svc.id}`))).toMatchObject({ commissionType: 'flat', commissionValue: 50 });
    expect(JSON.stringify(ok(await http().get(`/api/v1/public/services/${svc.slug}`)))).not.toMatch(/commission/i);
    // Half back to the customer takes half back from the wallet. Paid again, by cash that the provider keeps: the share returns, the cash is counted.
    ok(await pay({ kind: 'refund', amount: 210 }), 201); expect((await wallet()).balance).toBe(168);
    expect((await pay({ amount: 210, method: 'card', keptByProvider: true })).status).toBe(422);
    ok(await pay({ amount: 210, keptByProvider: true }), 201); expect((await wallet()).balance).toBe(126); // 336 - 210
    // Withdrawals. Today's money stays until midnight.
    expect(await wallet()).toMatchObject({ balance: 126, available: 0, later: 126, waitDays: 1 });
    const ask = (amount: number) => provider.post('/provider/wallet/withdrawals', { amount });
    expect((await ask(120)).body.error.code).toBe('needs_bank');
    const bank = { accountHolder: 'Test provider', bankName: 'Test Bank', ifsc: 'TEST0123456', accountNumber: '123456789012' };
    expect((await provider.put('/provider/me/bank', bank)).status).toBe(204);
    expect((await ask(120)).body.error.fields.amount).toBe('Your money is not ready to withdraw yet');
    await pool.query(`UPDATE wallet_entries SET created_at = date_trunc('day', now()) - interval '1 second' WHERE provider_id = $1`, [providerId]);
    expect(await wallet()).toMatchObject({ balance: 126, available: 126, later: 0, laterOn: null });
    // The office can keep money longer, for providers and for owners apart.
    const wait = async (o: object) => ok(await root.put('/admin/settings', { ...ok(await root.get('/admin/settings')), ...o })); expect((await root.put('/admin/settings', { ...ok(await root.get('/admin/settings')), providerWaitDays: 0 })).status).toBe(422);
    await wait({ providerWaitDays: 2 }); expect(await wallet()).toMatchObject({ available: 0, later: 126, waitDays: 2 }); await wait({ providerWaitDays: 1, ownerWaitDays: 30 }); expect((await wallet()).available).toBe(126); await wait({ ownerWaitDays: 1 });
    for (const n of [0, -5, 50, 126.01, 1.001]) expect((await ask(n)).status).toBe(422);
    const both = await Promise.all([ask(100), ask(100)]); expect(both.map((r) => r.status).sort()).toEqual([201, 409]); // two taps, one withdrawal
    const w = both.find((r) => r.status === 201)!.body.data; expect(await wallet()).toMatchObject({ balance: 26, waiting: { id: w.id, amount: 100, sentTo: 'Test Bank ••9012' } });
    expect((await provider.put('/provider/me/bank', bank)).status).toBe(409); // not while money is on its way
    expect((await provider.post('/provider/me/delete', { password: PASSWORD })).status).toBe(409);
    expect((await support.get('/admin/withdrawals')).status).toBe(403); expect((await manager.post(`/admin/withdrawals/${w.id}/paid`, { reference: 'x' })).status).toBe(403);
    ok(await root.post(`/admin/withdrawals/${w.id}/reject`, { reason: 'Wrong IFSC' })); expect((await wallet()).balance).toBe(126);
    const again = ok(await ask(126), 201); expect((await provider.post(`/provider/wallet/withdrawals/${again.id}/cancel`)).status).toBe(204); expect((await wallet()).balance).toBe(126);
    const last = ok(await ask(120), 201);
    expect((await root.post(`/admin/withdrawals/${last.id}/paid`, {})).status).toBe(422);
    const paid = await Promise.all([1, 2].map(() => root.post(`/admin/withdrawals/${last.id}/paid`, { reference: 'UTR1' }))); expect(paid.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await provider.post(`/provider/wallet/withdrawals/${last.id}/cancel`)).status).toBe(409);
    expect(await wallet()).toMatchObject({ balance: 6, withdrawn: 120, waiting: null });
    // A late refund can leave the provider owing us.
    ok(await pay({ kind: 'refund', amount: 420 }), 201); expect((await wallet()).balance).toBe(-330);
    ok(await root.post(`/admin/wallets/${providerId}/adjust`, { amount: 330, note: 'Cash handed in' }), 201); expect((await wallet()).balance).toBe(0);
    expect(ok(await root.get('/admin/wallet/summary'))).toMatchObject({ waiting: 0, paidMonth: 120, owed: 0 });
    const lines = ok(await provider.get('/provider/wallet/entries')); expect(lines.reduce((n: number, e: any) => n + e.amount, 0)).toBeCloseTo(0);
    expect(ok(await root.get(`/admin/wallets/${providerId}`)).entries).toHaveLength(lines.length);
    ok(await pay({ amount: 420, method: 'upi' }), 201); ok(await root.post(`/admin/wallets/${providerId}/adjust`, { amount: -336, note: 'Reset' }), 201);
    ok(await manager.post('/admin/services/commission', { ids: [svc.id], type: 'percent', value: 20 }));
  });
  it('finds the place near someone, or says we are coming', async () => {
    const near = async (latitude: number, longitude: number) => ok(await http().post('/api/v1/public/locations/near').send({ latitude, longitude }));
    const home = ok(await http().get('/api/v1/public/locations?type=village,town,city&pageSize=100'))[0];
    const before = await rows('SELECT id, latitude, longitude FROM locations WHERE latitude IS NOT NULL'), everywhere = (await one('SELECT all_locations a FROM services WHERE id = $1', [svc.id]))!.a;
    await pool.query('UPDATE locations SET latitude = NULL, longitude = NULL'); await pool.query('UPDATE locations SET latitude = 16.4761, longitude = 79.4364 WHERE id = $1', [home.id]);
    await pool.query('UPDATE services SET all_locations = true WHERE id = $1', [svc.id]);
    expect(await near(16.48, 79.44)).toMatchObject({ place: { id: home.id, name: home.name }, nearest: null });
    expect(await near(16.9, 79.4)).toMatchObject({ place: null, services: 0, nearName: null, nearest: { id: home.id, km: 47 } });
    expect(await near(28.6, 77.2)).toMatchObject({ place: null, nearest: null }); // too far to be of use
    await pool.query('UPDATE locations SET is_active = false WHERE id = $1', [home.id]);
    expect(await near(16.48, 79.44)).toMatchObject({ place: null, nearName: home.name, nearest: null });
    await pool.query('UPDATE locations SET is_active = true, latitude = NULL, longitude = NULL WHERE id = $1', [home.id]); await pool.query('UPDATE services SET all_locations = $2 WHERE id = $1', [svc.id, everywhere]);
    expect((await http().post('/api/v1/public/locations/near').send({ latitude: 16.48, longitude: 79.44 })).status).toBe(409); // no position to compare with
    for (const l of before) await pool.query('UPDATE locations SET latitude = $2, longitude = $3 WHERE id = $1', [l.id, l.latitude, l.longitude]);
    const ask = (phone?: string) => http().post('/api/v1/public/area-requests').send({ place: 'Vijayawada', phone });
    expect([(await ask('9876500001')).status, (await ask('9876500001')).status, (await ask()).status, (await ask('12')).status]).toEqual([204, 204, 204, 422]);
    expect(ok(await root.get('/admin/locations/wanted'))).toMatchObject([{ place: 'Vijayawada', n: 2, phones: ['9876500001'] }]);
  });
  it('turns a complaint into a ticket that managers see and answer', async () => {
    ok(await customer.post('/customer/issues', { kind: 'provider', subject: 'Came late and was rude', description: 'Two hours late', bookingId: booking.id }), 201);
    expect((await stranger.post('/customer/issues', { subject: 'x', bookingId: booking.id })).status).toBe(404);
    for (const who of [root, manager, support]) {
      const [x] = ok(await who.get('/admin/issues?kind=provider')); expect(x).toMatchObject({ subject: 'Came late and was rude', status: 'open', customerName: 'Test customer', providerName: 'Test provider', bookingCode: booking.code, providerTickets: 1 });
      expect(ok(await who.get('/admin/issues/summary'))).toMatchObject({ open: 1, aboutProviders: 1, providers: [{ id: providerId, tickets: 1, unresolved: 1 }] });
      expect(JSON.stringify(ok(await who.get('/admin/notifications')))).toContain(`/tickets?ticket=${x.id}`);
    }
    const [t] = ok(await manager.get(`/admin/issues?providerId=${providerId}`)); ok(await manager.patch(`/admin/issues/${t.id}`, { status: 'resolved', resolution: 'We spoke to the provider.' }));
    expect(ok(await customer.get('/customer/issues'))).toMatchObject([{ status: 'resolved', resolution: 'We spoke to the provider.', bookingCode: booking.code }]);
    expect((await provider.get('/admin/issues')).status).toBe(403); expect((await customer.get('/admin/issues/summary')).status).toBe(403);
  });
  it('drops hidden reviews from ratings', async () => {
    const [r] = ok(await support.get('/admin/reviews'));
    expect((await one('SELECT rating_avg FROM providers WHERE id = $1', [providerId]))!.rating_avg).toBe(2);
    ok(await support.patch(`/admin/reviews/${r.id}`, { status: 'hidden', reason: 'Abusive' }));
    expect((await one('SELECT rating_count FROM providers WHERE id = $1', [providerId]))!.rating_count).toBe(0);
  });
  it('locks suspended accounts out at once', async () => {
    const id = ok(await stranger.get('/customer/me')).id;
    ok(await root.patch(`/admin/customers/${id}/status`, { status: 'suspended' }));
    expect((await stranger.get('/customer/bookings')).status).toBe(403);
  });
});

describe('every read endpoint answers', () => {
  it('lists, sorts, filters and exports', async () => {
    const r = `from=${day(-200)}&to=${day(0)}`;
    const paths = ['/admin/me', '/admin/me/sessions', '/admin/dashboard', '/admin/services?sort=-price&status=published&search=tap', '/admin/services/counts', '/admin/services/export', `/admin/services/${svc.id}/stats`, '/admin/providers?sort=bookings&search=test', '/admin/providers/counts', '/admin/providers/export', '/admin/customers?sort=-bookings', '/admin/customers/counts', '/admin/customers/export', '/admin/issues',
      '/admin/bookings?sort=-scheduled&search=tap&unassigned=true', '/admin/bookings/counts', '/admin/bookings/export', '/admin/locations?sort=children&active=true', '/admin/locations/summary', '/admin/locations/export', `/admin/locations/${village.id}`, '/admin/reviews?rating=1,2&responded=false', '/admin/reviews/summary', '/admin/promotions?state=live', '/admin/languages',
      '/admin/translations/service?language=te&missing=true', '/admin/translations/category?language=hi&search=plumb', '/admin/translations/interface?language=te&missing=false', '/admin/roles', '/admin/permissions', '/admin/team', '/admin/audit?search=tap', '/admin/settings', '/admin/notifications', '/admin/search?q=tap',
      ...['bookings', 'revenue', 'services', 'providers', 'customers', 'locations', 'cancellations'].flatMap((x) => [`/admin/reports/${x}?${r}`, `/admin/reports/${x}/export?${r}`])];
    for (const p of paths) { const x = await root.get(p); expect(x.status, `${p}: ${JSON.stringify(x.body)}`).toBe(200); }
    for (const p of ['/public/config', '/public/categories', '/public/home?lang=hi', '/public/locations?search=illa', '/public/services/tap-repair/reviews', `/public/services/tap-repair/slots?date=${day(2)}`, '/public/i18n/te', '/openapi.json']) { const x = await http().get(`/api/v1${p}`); expect(x.status, `${p}: ${JSON.stringify(x.body)}`).toBe(200); }
  });
  it('saves translations', async () => {
    ok(await manager.put(`/admin/translations/service/${svc.id}/hi`, { name: 'नल मरम्मत', shortDescription: 'नल', description: 'नल ठीक करना' }));
    expect(ok(await http().get('/api/v1/public/services/tap-repair').set('Accept-Language', 'hi')).name).toBe('नल मरम्मत');
    expect((await manager.put(`/admin/translations/service/${svc.id}/xx`, { name: 'x' })).status).toBe(400);
  });
  it('escapes spreadsheet formulas and keeps the audit log append-only', async () => {
    ok(await root.post('/admin/customers', { fullName: '=HYPERLINK("x")', phone: '9000000199', email: 'formula@mail.test' }), 201);
    expect((await root.get('/admin/customers/export')).text).toContain(`"'=HYPERLINK(""x"")"`);
    await expect(pool.query('DELETE FROM audit_logs')).rejects.toThrow(/append-only/);
  });
  it('reports bad input clearly and hides internals', async () => {
    expect((await root.get('/admin/services/not-a-uuid')).status).toBe(404);
    expect((await root.get('/admin/services?page=0')).status).toBe(422);
    expect((await root.get('/admin/services?sort=drop')).status).toBe(200);
    expect((await http().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad')).body.error.message).toMatch(/valid JSON/);
    expect((await http().get('/api/v1/nope')).status).toBe(404);
  });
});

describe('deleting an account', () => {
  it('waits for open work, removes the person, and keeps the books', async () => {
    const c = await app_('customer', '9000000901'), id = ok(await c.get('/customer/me')).id;
    const b = ok(await c.post('/customer/bookings', { serviceId: svc.id, scheduledDate: day(9), startTime: '10:00', locationId: village.id, address: '9 Secret Street' }), 201);
    expect((await c.post('/customer/me/delete', { password: 'wrong-pass-1' })).body.error.fields.password).toBeTruthy();
    expect((await c.post('/customer/me/delete', { password: PASSWORD })).status).toBe(409);
    expect((await c.post(`/customer/bookings/${b.id}/cancel`, { reason: 'Leaving' })).status).toBe(204);
    expect((await c.post('/customer/me/delete', { password: PASSWORD })).status).toBe(204);
    expect((await c.get('/customer/me')).status).toBe(401);
    expect(await one('SELECT full_name, phone, email, user_id FROM customers WHERE id = $1', [id])).toEqual({ full_name: 'Deleted customer', phone: null, email: null, user_id: null });
    expect(await one('SELECT address FROM bookings WHERE id = $1', [b.id])).toEqual({ address: '' });
    await app_('customer', '9000000901'); // the number and email are free again
    const p = await app_('provider', '9000000902'); expect((await p.post('/provider/me/delete', { password: PASSWORD })).status).toBe(204);
    expect(await one(`SELECT 1 FROM users WHERE phone = '9000000902'`)).toBeUndefined(); await app_('provider', '9000000902');
  });
});
describe('Google sign-in', () => {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const token = (sub: string, mail: string, over: object = {}, o: object = {}) => jwt.sign({ sub, email: mail, email_verified: true, name: 'Asha', ...over }, pair.privateKey, { algorithm: 'RS256', keyid: 'test', audience: 'test-client', issuer: 'https://accounts.google.com', expiresIn: '1h', ...o } as any);
  const post = (path: string, body: object) => http().post(`/api/v1/auth/${path}`).send(body);
  beforeAll(() => { config.GOOGLE_CLIENT_ID = 'test-client'; keys.set('test', pair.publicKey); });
  it('lets in only admins who already exist', async () => {
    expect((await post('google', { credential: token('a1', 'nobody@gmail.test') })).status).toBe(403);
    const r = await post('google', { credential: token('a1', 'Super_Admin@test.example') });
    expect((await client(ok(r).accessToken).get('/admin/me')).status).toBe(200);
  });
  it('refuses tokens that are forged, expired, unverified or made for another site', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const mail = 'super_admin@test.example';
    for (const credential of [token('x', mail, {}, { audience: 'another' }), token('x', mail, {}, { issuer: 'https://evil.test' }), token('x', mail, {}, { expiresIn: '-1h' }), token('x', mail, { email_verified: false }),
      jwt.sign({ sub: 'x', email: mail, email_verified: true }, other.privateKey, { algorithm: 'RS256', keyid: 'test', audience: 'test-client', issuer: 'https://accounts.google.com' }),
      jwt.sign({ sub: 'x', email: mail, email_verified: true }, 'secret', { keyid: 'test', audience: 'test-client', issuer: 'https://accounts.google.com' })]) expect((await post('google', { credential })).status).toBe(401);
  });
  it('signs a customer in with Google for an assistant', async () => {
    const back = 'https://claude.ai/api/mcp/auth_callback', { client_id } = (await http().post('/mcp/register').send({ client_name: 'Claude', redirect_uris: [back] })).body;
    const ask = { response_type: 'code', client_id, redirect_uri: back, code_challenge: 'c'.repeat(43), code_challenge_method: 'S256' };
    expect((await http().get('/mcp/authorize').query(ask)).text).toContain('accounts.google.com/gsi/client');
    const send = (credential: string) => http().post('/mcp/authorize').type('form').send({ ...ask, credential });
    expect((await send('not-real-'.repeat(20))).status).toBeGreaterThanOrEqual(400);
    const r = await send(token('talk1', 'talker-google@gmail.test')); expect(r.status).toBe(303); expect(r.headers.location).toContain('https://claude.ai/api/mcp/auth_callback?code=');
  });
  it('gives a new customer an account at once, without a phone number', async () => {
    const proof = { credential: token('c1', 'asha@gmail.test') };
    const first = client(ok(await post('site/google', { proof, language: 'te' })).accessToken), again = client(ok(await post('site/google', { proof })).accessToken);
    const me = ok(await first.get('/customer/me')); expect(me).toMatchObject({ phone: null, email: 'asha@gmail.test', hasPassword: false });
    expect(ok(await again.get('/customer/me')).id).toBe(me.id);
    expect((await again.post('/customer/me/password', { newPassword: 'Fresh-password-1' })).status).toBeLessThan(300);
    expect((await again.post('/customer/me/password', { newPassword: 'Other-password-1' })).status).toBe(422);
    ok(await post('site/login', { login: 'Asha@Gmail.test', password: 'Fresh-password-1' })); // the password now works with the email too
    expect((await post('site/register', { fullName: 'X', phone: '9876500099', email: 'asha@gmail.test', password: PASSWORD })).body.error.fields.email).toMatch(/already exists/);
  });
  it('never opens an existing account from a typed phone number or email', async () => {
    await app_('customer', '9876500002', { email: 'victim@gmail.test' });
    const r = await post('site/google', { proof: { credential: token('c2', 'victim@gmail.test') } });
    expect(r.status).toBe(409); expect(r.body.error.message).toMatch(/sign in with your password/); expect(r.body.data).toBeUndefined();
    await pool.query(`INSERT INTO customers (full_name, phone, email) VALUES ('Walk-in', '9876500003', 'walkin@gmail.test')`);
    const walk = client(ok(await post('site/google', { proof: { credential: token('c3', 'walkin@gmail.test') } })).accessToken);
    expect(ok(await walk.get('/customer/me'))).toMatchObject({ fullName: 'Walk-in', phone: '9876500003' }); // Google proved the email that the office typed
    const proof = { credential: token('c4', 'old-app@gmail.test') };
    for (const phone of ['9876500002', '9876500003']) expect((await post('site/google/join', { proof, fullName: 'V', phone })).status).toBe(422);
    expect((await post('site/google/join', { proof, fullName: 'V', phone: '9876500004' })).status).toBe(201);
  });
  it('signs the phone apps in with Google and gives them their own tokens', async () => {
    const proof = { credential: token('m1', 'mobile@gmail.test') };
    expect(ok(await post('mobile/google', { type: 'customer', proof }))).toMatchObject({ accessToken: expect.any(String), refreshToken: expect.any(String) });
    expect(ok(await post('mobile/google', { type: 'provider', proof }))).toMatchObject({ needsPhone: true, email: 'mobile@gmail.test' });
    expect((await post('mobile/google/join', { type: 'provider', proof, fullName: 'Mo' })).body.error.fields.phone).toBeTruthy();
    const joined = ok(await post('mobile/google/join', { type: 'provider', proof, fullName: 'Mo', phone: '9876500021' }), 201);
    expect(ok(await client(joined.accessToken).get('/provider/me')).phone).toBe('9876500021');
    expect((await post('mobile/google', { type: 'admin', proof })).status).toBe(422);
  });
  it('carries a sign-in to the Android app only with its secret', async () => {
    const secret = 's'.repeat(64), challenge = createHash('sha256').update(secret).digest('hex');
    const { pass } = ok(await post('partner/google/pass', { credential: token('p1', 'ravi@gmail.test'), challenge }));
    expect((await post('partner/google', { proof: { pass, secret: 'x'.repeat(64) } })).status).toBe(401);
    expect((await post('site/google', { proof: { pass, secret } })).status).toBe(401);
    const joined = ok(await post('partner/google/join', { proof: { pass, secret }, fullName: 'Ravi', phone: '9876500005', experienceYears: 4 }), 201);
    expect(ok(await client(joined.accessToken).get('/provider/me'))).toMatchObject({ status: 'pending', hasPassword: false });
  });
});

describe('signing up with email, phone number and password', () => {
  const post = (path: string, body: object) => http().post(`/api/v1${path}`).send(body);
  it('needs both, and never opens an account or a profile the office made', async () => {
    const join = { fullName: 'New Person', phone: '9000000711', email: 'new@people.test', password: PASSWORD };
    for (const p of ['site', 'partner']) for (const k of ['phone', 'email', 'password']) expect((await post(`/auth/${p}/register`, { ...join, [k]: '' })).body.error.fields[k]).toBeTruthy();
    ok(await post('/auth/site/register', join), 201); ok(await post('/auth/partner/register', { ...join, locationId: village.id }), 201);
    for (const p of ['site', 'partner']) for (const login of [join.phone, join.email]) ok(await post(`/auth/${p}/login`, { login, password: PASSWORD }));
    const made = ok(await root.post('/admin/customers', { fullName: 'Office made', phone: '9000000712', email: 'made@people.test' }), 201); ok(await root.post('/admin/providers', { fullName: 'Office made', phone: '9000000712', email: 'made@people.test' }), 201);
    const other = { ...join, phone: '9000000712', email: 'second@people.test' };
    expect((await post('/auth/partner/register', other)).body.error.fields.phone).toMatch(/emailed you a link/);
    const own = client(ok(await post('/auth/site/register', other), 201).accessToken); expect(ok(await own.get('/customer/me')).id).not.toBe(made.id); // a new profile, not the office's
  });
  it('lets the office give a password, which works once and replaces the old one', async () => {
    const p = ok(await root.post('/admin/providers', { fullName: 'Given one', phone: '9000000714', email: 'given@example.test' }), 201);
    expect((await support.post(`/admin/providers/${p.id}/password`)).status).toBe(403);
    const a = ok(await root.post(`/admin/providers/${p.id}/password`)); expect(a.phone).toBe('9000000714'); expect(a.password).toMatch(/^[a-z]{4}-\d{4}-[a-z]{4}$/);
    ok(await post('/auth/partner/login', a));
    const b = ok(await root.post(`/admin/providers/${p.id}/password`)); expect(b.password).not.toBe(a.password);
    expect((await post('/auth/partner/login', a)).status).toBe(401); ok(await post('/auth/partner/login', b));
    expect(await one(`SELECT made_by_office, email FROM users WHERE phone = '9000000714'`)).toEqual({ made_by_office: true, email: 'given@example.test' });
    expect(JSON.stringify(await rows(`SELECT * FROM audit_logs WHERE entity_id = $1`, [p.id]))).not.toContain(b.password);
  });
});

describe('email and password, with the phone number later', () => {
  const post = (path: string, body: object) => http().post(`/api/v1/auth${path}`).send(body);
  let n = 9000009000; const nextPhone = () => String(++n);
  const join = async (email: string, extra = {}) => client(ok(await post('/site/register', { fullName: 'Mail Person', email, phone: nextPhone(), password: PASSWORD, ...extra }), 201).accessToken);
  const can = async (login: string, path = '/site/login') => (await post(path, { login, password: PASSWORD, type: 'customer' })).status;
  it('signs up and in with an email address, on the website and in the apps', async () => {
    const a = await join('First@Mail.test');
    expect(ok(await a.get('/customer/me'))).toMatchObject({ email: 'first@mail.test', phone: '9000009001' });
    expect(await can(' FIRST@mail.test ')).toBe(200); expect(await can('first@mail.test', '/mobile/login')).toBe(201);
    expect((await post('/site/login', { login: 'first@mail.test', password: 'wrong-password-1' })).body.error.message).toMatch(/email and password/);
    for (const login of ['', 'nonsense', 'a@', '12345']) expect((await post('/site/login', { login, password: PASSWORD })).body.error.fields.login).toBeTruthy();
    expect((await post('/site/login', { phone: '123', password: PASSWORD })).body.error.fields.phone).toBeTruthy(); // apps from before
    expect((await post('/partner/login', { login: 'first@mail.test', password: PASSWORD })).status).toBe(401); // customers and providers stay apart
    expect((await post('/site/register', { fullName: 'B', phone: nextPhone(), email: 'FIRST@mail.test', password: PASSWORD })).body.error.fields.email).toMatch(/already exists/);
    expect((await post('/site/register', { fullName: 'B', phone: nextPhone(), password: PASSWORD })).body.error.fields.email).toBeTruthy();
    expect((await post('/partner/register', { fullName: 'B', email: 'prov@mail.test', password: PASSWORD })).body.error.fields.phone).toBeTruthy(); // providers must be reachable
  });
  it('lets a customer add, change and share a number without ever opening another account', async () => {
    const a = await join('phone-a@mail.test'), b = await join('phone-b@mail.test');
    ok(await a.patch('/customer/me', { phone: '+91 90000 00801' })); expect(await can('9000000801')).toBe(200);
    expect(ok(await b.patch('/customer/me', { phone: '9000000801' })).phone).toBe('9000000801'); // one phone at home
    expect((await post('/site/login', { login: '9000000801', password: PASSWORD })).status).toBe(200);
    expect(await rows(`SELECT email FROM users WHERE phone = '9000000801'`)).toEqual([{ email: 'phone-a@mail.test' }]);
    ok(await a.patch('/customer/me', { phone: '9000000802' })); expect(await can('9000000801')).toBe(401); expect(await can('9000000802')).toBe(200);
    expect((await a.patch('/customer/me', { phone: '12' })).body.error.fields.phone).toBeTruthy();
    expect(ok(await a.patch('/customer/me', { phone: '' })).phone).toBeNull(); expect(await can('phone-a@mail.test')).toBe(200);
    expect((await a.patch('/customer/me', { email: '' })).body.error.fields.email).toBeTruthy(); // the only way in
    expect((await a.patch('/customer/me', { email: 'phone-b@mail.test' })).body.error.fields.email).toMatch(/already exists/);
    ok(await a.patch('/customer/me', { email: 'phone-c@mail.test' })); expect(await can('phone-a@mail.test')).toBe(401); expect(await can('phone-c@mail.test')).toBe(200);
    const old = await app_('customer', '9000000803');
    expect((await old.patch('/customer/me', { email: '' })).body.error.fields.email).toMatch(/forget your password/);
    ok(await old.patch('/customer/me', { email: 'old@mail.test' })); expect(await can('old@mail.test')).toBe(200);
  });
  it('keeps an office profile closed to a number that was only typed', async () => {
    const made = ok(await root.post('/admin/customers', { fullName: 'Office Lady', phone: '9000000804', email: 'lady@mail.test' }), 201), c = await join('typed@mail.test');
    expect(ok(await c.patch('/customer/me', { phone: '9000000804' })).id).not.toBe(made.id);
    expect(await one(`SELECT phone FROM users WHERE email = 'typed@mail.test'`)).toEqual({ phone: null }); // their email still signs them in
    const given = ok(await root.post(`/admin/customers/${made.id}/password`)); expect(given).toMatchObject({ phone: '9000000804', email: 'lady@mail.test' });
    ok(await post('/site/login', { login: given.email, password: given.password }));
  });
  it('lets the office add and edit people by email, and moves their sign-in', async () => {
    expect((await root.post('/admin/customers', { fullName: 'Nobody', phone: '9000000899' })).body.error.fields.email).toBeTruthy();
    const c = ok(await root.post('/admin/customers', { fullName: 'Mail Only', email: 'only@mail.test' }), 201);
    const given = ok(await root.post(`/admin/customers/${c.id}/password`)); expect(given).toMatchObject({ phone: null, email: 'only@mail.test' });
    const s = client(ok(await post('/site/login', { login: given.email, password: given.password })).accessToken);
    expect((await root.put(`/admin/customers/${c.id}`, { fullName: 'Mail Only', email: 'typed@mail.test' })).body.error.fields.email).toMatch(/already exists/);
    ok(await root.put(`/admin/customers/${c.id}`, { fullName: 'Mail Only', email: 'moved@mail.test' })); expect((await s.get('/customer/me')).status).toBe(401);
    ok(await post('/site/login', { login: 'moved@mail.test', password: given.password }));
    expect((await root.post('/admin/customers', { fullName: 'Twice', phone: '9000000804', email: 'twice@mail.test' })).status).toBe(409);
    expect(ok(await root.get('/admin/search?q=moved@mail')).customers ?? []).toBeDefined(); ok(await root.get('/admin/customers/export')); ok(await root.get('/admin/customers?search=moved'));
  });
  it('asks for a phone number before any online payment, and never books or charges without one', async () => {
    const real = globalThis.fetch, asked: any[] = [];
    Object.assign(config, { CASHFREE_APP_ID: 'TEST-app', CASHFREE_SECRET_KEY: 'test-secret', CASHFREE_ENV: 'sandbox' });
    globalThis.fetch = (async (_u: string, init?: any) => { if (init?.body) asked.push(JSON.parse(init.body)); return new Response(JSON.stringify({ payment_session_id: 'ps', order_status: 'ACTIVE' })); }) as never;
    try {
      const s = ok(await manager.post('/admin/services', service(category, { allLocations: true, translations: { en: { name: 'Phone rule', shortDescription: 'x', description: 'x' } } })), 201);
      const set = (n: number) => pool.query('UPDATE services SET advance_amount = $2 WHERE id = $1', [s.id, n]); await set(20);
      const c = await join('payer@mail.test'); await c.patch('/customer/me', { phone: '' }); const want = { serviceId: s.id, scheduledDate: day(3), startTime: '10:00', locationId: village.id, address: '2 Pay street' }, count = async () => (await one('SELECT count(*)::int n FROM bookings WHERE service_id = $1', [s.id]))!.n;
      const no = await c.post('/customer/bookings', want); expect(no.status).toBe(422); expect(no.body.error).toMatchObject({ code: 'phone_required', fields: { phone: expect.any(String) } }); expect(await count()).toBe(0);
      expect((await c.post('/customer/bookings', { ...want, phone: '123' })).status).toBe(422);
      const b = ok(await c.post('/customer/bookings', { ...want, phone: '9000000805' }), 201); expect(b.advance).toBe(20);
      ok(await c.post(`/customer/bookings/${b.id}/pay`)); expect(asked.at(-1).customer_details.customer_phone).toMatch(/9000000805$/);
      expect((await c.patch('/customer/me', { phone: '' })).body.error.fields.phone).toMatch(/open booking/);
      await set(0); const d = await join('later@mail.test'); await d.patch('/customer/me', { phone: '' }); // no advance: they may book first, and pay online later
      const x = ok(await d.post('/customer/bookings', { ...want, startTime: '12:00' }), 201), n = asked.length;
      const provider = await one(`SELECT id FROM providers LIMIT 1`); await pool.query(`UPDATE bookings SET status = 'in_progress', provider_id = $2 WHERE id = $1`, [x.id, provider!.id]);
      const stop = await d.post(`/customer/bookings/${x.id}/pay`); expect(stop.status).toBe(422); expect(stop.body.error.code).toBe('phone_required'); expect(asked).toHaveLength(n);
      ok(await d.post(`/customer/bookings/${x.id}/pay`, { phone: '9000000805' })); expect(ok(await d.get('/customer/me')).phone).toBe('9000000805');
    } finally { globalThis.fetch = real; Object.assign(config, { CASHFREE_APP_ID: '', CASHFREE_SECRET_KEY: '' }); }
  });
});

describe('invitations and reports by providers', () => {
  const post = (path: string, body: object) => http().post(`/api/v1${path}`).send(body);
  /** The newest email to this address, and the token in its link. */
  const letter = async (to: string) => { await sendInvites(); for (let i = 0; i < 40 && !sent.some((m) => m.to === to); i++) await new Promise((r) => setTimeout(r, 25)); const m = sent.findLast((x) => x.to === to)!; return { ...m, token: /invite\/([0-9a-f]+)/.exec(m.text)![1]! }; };
  it('emails people whom the office adds a link that works once', async () => {
    for (const [of, type, site] of [['providers', 'provider', 'partner'], ['customers', 'customer', 'site']] as const) {
      const email = `invited-${type}@mail.test`, p = ok(await root.post(`/admin/${of}`, { fullName: 'Invited Person', phone: '9000000720', email }), 201), m = await letter(email);
      expect(['sending', 'sent']).toContain(p.invite.state); expect(m.html).toContain('cid:logo@homiwell'); expect(m.html).toContain('Invited Person'); expect(m.to).toBe(email);
      expect(ok(await root.get(`/admin/${of}/${p.id}`)).invite).toMatchObject({ state: 'sent', email }); expect(ok(await root.get(`/admin/${of}/${p.id}`)).invite.link).toBeUndefined();
      expect((await root.post(`/admin/${of}/${p.id}/invite`)).status).toBe(429);
      expect(ok(await http().get(`/api/v1/public/invites/${m.token}?type=${type}`))).toEqual({ state: 'open', name: 'Invited Person', email });
      expect((await http().get(`/api/v1/public/invites/${m.token}?type=${type === 'customer' ? 'provider' : 'customer'}`)).status).toBe(404);
      expect((await post('/auth/invite', { type, token: m.token.slice(0, -1) + (m.token.endsWith('0') ? '1' : '0'), password: PASSWORD })).status).toBe(404);
      expect((await post('/auth/invite', { type, token: m.token, password: 'short' })).body.error.fields.password).toBeTruthy();
      const both = await Promise.all([1, 2].map(() => post('/auth/invite', { type, token: m.token, password: PASSWORD }))); expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
      const me = client(ok(await post(`/auth/${site}/login`, { login: email, password: PASSWORD })).accessToken); expect(ok(await me.get(`/${type}/me`)).id).toBe(p.id);
      expect(ok(await root.get(`/admin/${of}/${p.id}`)).invite).toBeNull(); expect((await root.post(`/admin/${of}/${p.id}/invite`)).status).toBe(409);
      expect((await root.post(`/admin/${of}`, { fullName: 'Twin', phone: '9000000721', email: email.toUpperCase() })).body.error.fields.email).toMatch(/already exists/);
    }
  });
  it('replaces a link that ran out, and one to an old address', async () => {
    const p = ok(await root.post('/admin/providers', { fullName: 'Late One', phone: '9000000722', email: 'late@mail.test' }), 201), a = await letter('late@mail.test');
    await pool.query(`UPDATE invites SET expires_at = now() - interval '1 hour', created_at = now() - interval '8 days' WHERE profile_id = $1`, [p.id]);
    expect(ok(await root.get(`/admin/providers/${p.id}`)).invite.state).toBe('expired');
    expect((await post('/auth/invite', { type: 'provider', token: a.token, password: PASSWORD })).status).toBe(409);
    sent.length = 0; expect((await post('/auth/invite/again', { type: 'provider', token: a.token })).status).toBeLessThan(300); const b = await letter('late@mail.test'); expect(b.token).not.toBe(a.token);
    ok(await root.put(`/admin/providers/${p.id}`, { fullName: 'Late One', phone: '9000000722', email: 'right@mail.test' }));
    expect((await post('/auth/invite', { type: 'provider', token: b.token, password: PASSWORD })).status).toBe(409); // that mailbox may be somebody else's
    ok(await post('/auth/invite', { type: 'provider', token: (await letter('right@mail.test')).token, password: PASSWORD }));
  });
  it('lets a provider report a problem that the customer never sees', async () => {
    const guest = await app_('customer', '9000000730'), worker = await app_('provider', '9000000731'), stranger = await app_('provider', '9000000732'), who = ok(await worker.get('/provider/me')).id;
    const s = ok(await manager.post('/admin/services', service(category, { allLocations: true, translations: { en: { name: 'Report rule', shortDescription: 'x', description: 'x' } } })), 201);
    const b = ok(await guest.post('/customer/bookings', { serviceId: s.id, scheduledDate: day(3), startTime: '10:00', locationId: village.id, address: '9 Report street' }), 201);
    await pool.query(`UPDATE bookings SET status = 'provider_assigned', provider_id = $2 WHERE id = $1`, [b.id, who]);
    const say = { kind: 'behaviour', description: 'Shouted <b>at</b> me', bookingId: b.id }; sent.length = 0;
    expect((await stranger.post('/provider/issues', say)).status).toBe(404); expect((await worker.post('/provider/issues', { kind: 'other' })).body.error.fields.description).toBeTruthy();
    const two = await Promise.all([worker.post('/provider/issues', say), worker.post('/provider/issues', say)]); expect(two.filter((r) => r.status < 300)).toHaveLength(1); expect(two.some((r) => r.status === 409)).toBe(true);
    for (let i = 0; i < 40 && !sent.length; i++) await new Promise((r) => setTimeout(r, 25)); expect(sent[0]!.subject).toMatch(/^URGENT/); expect(sent[0]!.html).toContain('&lt;b&gt;'); expect(sent[0]!.html).toContain('cid:logo@homiwell');
    expect(ok(await guest.get(`/customer/bookings/${b.id}`)).issues).toEqual([]); expect(ok(await guest.get('/customer/issues'))).toEqual([]);
    expect(ok(await worker.get(`/provider/bookings/${b.id}`)).issues).toHaveLength(1);
    const [i] = ok(await root.get('/admin/issues?from=provider')); expect(i).toMatchObject({ kind: 'behaviour', raisedBy: 'provider', providerId: who }); expect(ok(await root.get(`/admin/issues?providerId=${who}`))).toEqual([]); // not a complaint about them
    ok(await root.patch(`/admin/issues/${i.id}`, { status: 'resolved', resolution: 'We called the customer' }));
    expect(ok(await worker.get('/provider/issues'))[0]).toMatchObject({ status: 'resolved', resolution: 'We called the customer', bookingId: b.id });
    expect(JSON.stringify(ok(await guest.get('/customer/notifications')))).not.toContain('misbehaved'); expect(JSON.stringify(ok(await worker.get('/provider/notifications')))).toContain('We called the customer');
  });
});

describe('group services', () => {
  const day2 = { startTime: '00:00', endTime: '23:59' }, whole = Array.from({ length: 7 }, (_, weekday) => ({ weekday, ...day2 }));
  let milk: any, dairy: any, cow: any, buyer: Client, seller: Client, sellerId: string, town: any;
  const buy = (over: object = {}) => buyer.post('/customer/bookings', { serviceId: cow.id, scheduledDate: day(2), startTime: '10:00', quantity: 1.5, locationId: town.id, address: '1 Milk street', ...over });
  beforeAll(async () => {
    milk = ok(await manager.post('/admin/categories', { kind: 'goods', units: ['litre', 'kg'], fields: [{ type: 'choice', required: true, label: { en: 'Pack', te: 'ప్యాక్' }, options: [{ en: 'Bottle', te: 'బాటిల్' }, { en: 'Can' }] }, { type: 'yesno', label: { en: 'Ring the bell?' } }], translations: { en: { name: 'Milk and meat' }, te: { name: 'పాలు' } } }), 201);
    dairy = ok(await manager.post('/admin/categories', { parentId: milk.id, translations: { en: { name: 'Dairy' } } }), 201);
    cow = ok(await manager.post('/admin/services', service(dairy.id, { allLocations: true, availability: whole, pricing: { model: 'unit', amount: 64, unit: 'litre', step: 0.5, maxQuantity: 10 }, translations: { en: { name: 'Cow milk', shortDescription: 'Milk', description: 'Milk.' } } })), 201);
    town = await one(`INSERT INTO locations (parent_id, type, name) VALUES ($1, 'town', 'Milk town') RETURNING *`, [await stateId('Telangana')]);
    buyer = await app_('customer', '9800000071'); seller = await app_('provider', '9810000071');
    sellerId = ok(await seller.get('/provider/me')).id;
    ok(await root.put(`/admin/providers/${sellerId}/services`, { serviceIds: [cow.id] })); ok(await root.post(`/admin/providers/${sellerId}/status`, { status: 'approved' }));
    await pool.query('INSERT INTO provider_areas (provider_id, location_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [sellerId, town.id]);
  });
  it('sells by quantity, in steps, and asks the questions of the group', async () => {
    expect(cow.pricing).toMatchObject({ unit: 'litre', step: 0.5, minQuantity: 0.5, maxQuantity: 10 });
    const shown = ok(await buyer.get(`/public/services/${cow.slug}?lang=te`));
    expect(shown).toMatchObject({ kind: 'goods', fields: [{ type: 'choice', required: true, label: 'ప్యాక్', options: [{ value: 'Bottle', label: 'బాటిల్' }, { value: 'Can', label: 'Can' }] }, { label: 'Ring the bell?' }] });
    expect(ok(await buyer.post('/customer/quote', { serviceId: cow.id, quantity: 1.5 })).price).toBe(96);
    const key = shown.fields[0].key, bell = shown.fields[1].key;
    for (const [over, field] of [[{ quantity: 0.75 }, 'quantity'], [{ quantity: 11 }, 'quantity'], [{ quantity: null }, 'quantity'], [{}, `answers.${key}`], [{ answers: [{ key, value: 'Bag' }] }, `answers.${key}`]] as const) { const r = await buy(over); expect(r.status).toBe(422); expect(r.body.error.fields).toHaveProperty([field]); }
    const id = ok(await buy({ answers: [{ key, value: 'Bottle' }, { key: bell, value: 'no' }], contactName: 'Amma', contactPhone: '9800000072' }), 201).id;
    expect(ok(await buyer.get(`/customer/bookings/${id}?lang=te`))).toMatchObject({ quantity: 1.5, unit: 'litre', price: 96, contactName: 'Amma', details: [{ label: 'ప్యాక్', value: 'బాటిల్' }, { label: 'Ring the bell?', value: 'కాదు' }] });
    ok(await root.post(`/admin/bookings/${id}/assign`, { providerId: sellerId, override: true }));
    // The provider meets the person at the address, and learns who booked.
    expect(ok(await seller.get(`/provider/bookings/${id}`))).toMatchObject({ quantity: 1.5, unit: 'litre', customerName: 'Amma', customer: { name: 'Amma', phone: '9800000072' }, details: [{ label: 'Pack', value: 'Bottle' }, { value: 'No' }] });
    // The answers stay with the booking when the group changes, and a form that does not know the group fields leaves them alone.
    ok(await manager.put(`/admin/categories/${milk.id}`, { translations: { en: { name: 'Milk and meat' }, te: { name: 'పాలు' } } })); expect((await one('SELECT kind, units FROM service_categories WHERE id = $1', [milk.id]))).toEqual({ kind: 'goods', units: ['litre', 'kg'] });
    ok(await manager.put(`/admin/categories/${milk.id}`, { fields: [], translations: { en: { name: 'Milk and meat' }, te: { name: 'పాలు' } } })); expect(ok(await buyer.get(`/customer/bookings/${id}`)).details).toHaveLength(2);
  });
  it('takes several things in one order, with one visit and one bill', async () => {
    const add = async (name: string, over: object = {}, price = 100) => ok(await manager.post('/admin/services', service(dairy.id, { allLocations: true, availability: whole, pricing: { model: 'unit', amount: price, unit: 'kg', step: 0.5, maxQuantity: 5 }, translations: { en: { name, shortDescription: name, description: name } }, ...over })), 201);
    const curd = await add('Curd', { availability: whole.map((d) => ({ ...d, startTime: '06:00', endTime: '12:00' })) }), ghee = await add('Ghee', { availability: whole.map((d) => ({ ...d, startTime: '09:00', endTime: '20:00' })), minAdvanceHours: 5 }, 600);
    await one(`UPDATE services SET commission_type = 'percent', commission_value = CASE id WHEN $1 THEN 10 ELSE 20 END WHERE id IN ($1, $2, $3) RETURNING 1`, [ghee.id, curd.id, cow.id]);
    const items = [{ serviceId: cow.id, quantity: 2 }, { serviceId: curd.id, quantity: 0.5 }, { serviceId: ghee.id, quantity: 1 }];
    // The strictest rules and the hours that all of them share.
    const basket = ok(await buyer.get(`/public/basket?slugs=${cow.slug},${curd.slug},${ghee.slug},nothing-like-this&lang=en`));
    expect(basket.items.map((x: any) => [x.name, x.groupId, x.kind])).toEqual([['Cow milk', milk.id, 'goods'], ['Curd', milk.id, 'goods'], ['Ghee', milk.id, 'goods']]); expect(basket.rules.minAdvanceHours).toBe(5); expect(basket.availability[0]).toEqual({ weekday: 0, startTime: '09:00', endTime: '12:00' });
    expect(ok(await buyer.get(`/public/services/${cow.slug},${curd.slug},${ghee.slug}/slots?date=${day(3)}`))).toEqual([{ startTime: '09:00', endTime: '12:00' }]); expect((await buyer.get(`/public/services/${cow.slug},nope/slots?date=${day(3)}`)).status).toBe(404);
    expect(ok(await buyer.post('/customer/quote', { items }))).toMatchObject({ price: 778, total: 778, items: [{ price: 128 }, { price: 50 }, { price: 600 }] });
    const order = (over: object = {}) => buyer.post('/customer/bookings', { items, scheduledDate: day(3), startTime: '10:00', locationId: town.id, address: '1 Milk street', ...over });
    // An error says which thing it is about.
    expect((await order({ items: [items[0], { ...items[1], quantity: 9 }] })).body.error.fields).toHaveProperty([`items.${curd.id}`]); expect((await order({ items: [items[0], items[0]] })).body.error.fields).toHaveProperty('items'); expect((await order({ items: [] })).status).toBe(422);
    // Closed right now, whatever time the clock shows: the order is refused and they learn when it opens.
    const hours = (from: string, to: string) => pool.query(`UPDATE service_availability SET start_time = ${from}, end_time = ${to} WHERE service_id = ANY($1)`, [[curd.id, ghee.id]]), NOW = "(now() AT TIME ZONE 'Asia/Kolkata')::time", can = async () => ok(await buyer.get(`/public/instant?slugs=${cow.slug},${curd.slug},${ghee.slug}&locationId=${town.id}`));
    await hours(`CASE WHEN ${NOW} < '12:00' THEN '13:00'::time ELSE '01:00' END`, `CASE WHEN ${NOW} < '12:00' THEN '14:00'::time ELSE '02:00' END`);
    expect((await order()).body.error.message).toContain('closed now'); const shut = await can(); expect(shut).toMatchObject({ open: false, why: 'closed' }); expect(['01:00', '13:00']).toContain(shut.opensAt);
    await hours("'00:00'", "'23:59'"); expect(await can()).toMatchObject({ open: true, why: null, opensAt: null });
    // Without anyone who delivers there no order is taken from a customer.
    const crew = (await pool.query("UPDATE providers SET kind = 'visit' WHERE kind = 'goods' RETURNING id")).rows.map((p) => p.id); expect(await can()).toMatchObject({ open: false, why: 'area' }); expect((await order()).body.error.message).toBe('This shop does not deliver to you now');
    await pool.query("UPDATE providers SET kind = 'goods' WHERE id = ANY($1)", [crew]); expect(await can()).toMatchObject({ open: true });
    const svcOfVisit = (await one("SELECT s.id FROM services s WHERE service_kind(s.id) = 'visit' AND s.status = 'published' AND s.deleted_at IS NULL AND s.online_booking LIMIT 1"))!;
    const lamp = await add('Lamp', { categoryId: (await one("SELECT id FROM service_categories WHERE parent_id IS NULL AND id <> $1 LIMIT 1", [milk.id]))!.id }); expect((await order({ items: [items[0]!, { serviceId: lamp.id, quantity: 1 }] })).body.error.fields).toHaveProperty('items');
    // An offer counts only for the things it is about.
    const offer = ok(await root.post('/admin/promotions', { name: 'Ghee days', type: 'service_offer', discountType: 'percent', discountValue: 10, startsAt: day(-1), endsAt: day(5), allServices: false, serviceIds: [ghee.id] }), 201);
    expect(ok(await buyer.post('/customer/quote', { items })).discount).toBe(60); expect(ok(await buyer.post('/customer/quote', { items: items.slice(0, 2) })).discount).toBe(0);
    const id = ok(await order({ scheduledDate: undefined, startTime: undefined }), 201).id; expect(ok(await order(), 201).id).toBe(id); // tapped twice
    // Nobody chooses a time for it, and a time that an older app sends does not count. It is free to cancel until somebody has taken it.
    expect(await one(`SELECT instant, scheduled_date = (now() AT TIME ZONE 'Asia/Kolkata')::date today, abs(extract(epoch FROM (now() AT TIME ZONE 'Asia/Kolkata')::time - start_time)) < 180 AS now FROM bookings WHERE id = $1`, [id])).toEqual({ instant: true, today: true, now: true });
    expect(ok(await buyer.get(`/customer/bookings/${id}`))).toMatchObject({ instant: true, canReschedule: false, canCancel: true, cancelFee: 0 });
    expect((await buyer.post('/customer/bookings', { serviceId: svcOfVisit.id, locationId: town.id, address: '1 Milk street' })).body.error.fields).toHaveProperty('scheduledDate'); // a visit still needs one
    expect(ok(await buyer.get(`/customer/bookings/${id}`))).toMatchObject({ serviceName: 'Cow milk +2', delivery: true, quantity: null, price: 778, total: 718, items: [{ name: 'Cow milk', quantity: 2, unit: 'litre', price: 128, slug: cow.slug, groupId: milk.id }, { name: 'Curd', quantity: 0.5 }, { name: 'Ghee' }] });
    expect(Number((await one('SELECT commission_value v FROM bookings WHERE id = $1', [id]))!.v)).toBe(12.29); // 20% of 178 and 10% of 600
    ok(await root.post(`/admin/bookings/${id}/price`, { price: 1556 })); expect(ok(await root.get(`/admin/bookings/${id}`))).toMatchObject({ discount: 120, items: [{ name: 'Cow milk' }, {}, {}] }); ok(await root.post(`/admin/bookings/${id}/price`, { price: 778 }));
    // Whoever delivers brings any order.
    ok(await root.post(`/admin/bookings/${id}/assign`, { providerId: sellerId, override: true }));
    expect(ok(await seller.get(`/provider/bookings/${id}`))).toMatchObject({ serviceName: 'Cow milk +2', items: [{ name: 'Cow milk', quantity: 2 }, { name: 'Curd', unit: 'kg' }, { name: 'Ghee' }] });
    expect(ok(await root.get(`/admin/bookings?serviceId=${ghee.id}`))).toMatchObject([{ id, serviceName: 'Cow milk +2' }]);
    expect((await buyer.post(`/customer/bookings/${id}/reschedule`, { scheduledDate: day(4), startTime: '11:00' })).status).toBe(409);
    ok(await root.post(`/admin/bookings/${id}/status`, { status: 'in_progress' })); ok(await root.post(`/admin/bookings/${id}/payments`, { kind: 'payment', amount: 718, method: 'upi' }), 201); ok(await root.post(`/admin/bookings/${id}/status`, { status: 'completed' }));
    const bill = ok(await buyer.get(`/public/bills/${(await one('SELECT token FROM bills WHERE booking_id = $1', [id]))!.token}`));
    expect(bill).toMatchObject({ price: 778, discount: 60, service: 'Cow milk • 2 litre, Curd • 500 gram, Ghee • 1 kg', items: [{ name: 'Cow milk • 2 litre', price: 128 }, { name: 'Curd • 500 gram', price: 50 }, { name: 'Ghee • 1 kg', price: 600 }] });
    const told = (ok(await buyer.get('/customer/notifications')) as any[]).map((n) => n.title); expect(told).toContain('Your order is delivered'); expect(told).not.toContain('Your job is done');
    const some = async (kind: string) => (ok(await root.get(`/admin/bookings?kind=${kind}&pageSize=100`)) as any[]); expect((await some('delivery')).some((b) => b.id === id)).toBe(true); expect((await some('visit')).every((b) => !b.delivery)).toBe(true);
    ok(await root.get(`/admin/reports/services?from=${day(-5)}&to=${day(9)}`)); await one('DELETE FROM promotions WHERE id = $1 RETURNING 1', [offer.id]);
    ok(await root.put(`/admin/providers/${sellerId}/services`, { serviceIds: [cow.id] }));
  });
  it('keeps service work and deliveries with different people', async () => {
    const visit = await one(`SELECT s.id, s.category_id FROM services s WHERE s.status = 'published' AND s.deleted_at IS NULL AND service_kind(s.id) = 'visit' LIMIT 1`), both = [cow.id, visit!.id], has = async () => ok(await seller.get('/provider/me')).services.map((s: any) => [s.id, s.kind]);
    for (const r of [await seller.put('/provider/services', { serviceIds: both }), await seller.post(`/provider/services/${visit!.id}`), await root.put(`/admin/providers/${sellerId}/services`, { serviceIds: both })]) { expect(r.status).toBe(422); expect(JSON.stringify(r.body)).toContain('One person cannot do both'); }
    expect(await has()).toEqual([[cow.id, 'goods']]);
    const g = ok(await root.get('/admin/categories')).find((c: any) => c.id === milk.id), turn = await root.put(`/admin/categories/${milk.id}`, { translations: g.translations, icon: g.icon, kind: 'visit', units: [], fields: g.fields }); expect(turn.status).toBe(409);
    // Once approved, their work is fixed: only the office changes it, and not while jobs are open.
    const turned = await seller.put('/provider/me/kind', { kind: 'visit' }); expect(turned.status).toBe(409); expect(turned.body.error.code).toBe('ask_office'); expect((await seller.put('/provider/services', { serviceIds: [visit!.id] })).status).toBe(422);
    const fresh = await app_('provider', '9810000075', { kind: 'goods' }), kind = async () => ok(await fresh.get('/provider/me')).kind; expect(await kind()).toBe('goods');
    ok(await fresh.put('/provider/me/kind', { kind: 'visit' }), 204); expect(await kind()).toBe('visit'); ok(await fresh.put('/provider/services', { serviceIds: [visit!.id] }));
    const me = ok(await fresh.get('/provider/me')); ok(await root.post(`/admin/providers/${me.id}/status`, { status: 'approved' })); expect((await fresh.put('/provider/me/kind', { kind: 'goods' })).status).toBe(409);
    ok(await root.put(`/admin/providers/${me.id}`, { fullName: me.fullName, phone: me.phone, email: me.email, kind: 'goods', monthlySalary: 12000 })); expect(ok(await fresh.get('/provider/me'))).toMatchObject({ kind: 'goods', services: [] });
    expect(ok(await buyer.get('/public/services?pageSize=100')).find((s: any) => s.id === cow.id).kind).toBe('goods');
  });
  it('sells the things of stalls, brings several orders at once and keeps the money apart', async () => {
    const add = async (name: string, over: object = {}) => ok(await root.post('/admin/stalls', { name, categoryId: milk.id, phone: '9820000001', address: 'Main road', opensAt: '00:00', closesAt: '23:59', commissionPercent: 10, ...over }), 201);
    expect((await root.post('/admin/stalls', { name: 'Wrong', categoryId: (await one("SELECT id FROM service_categories WHERE kind = 'visit' AND parent_id IS NULL LIMIT 1"))!.id })).status).toBe(422); expect((await support.post('/admin/stalls', { name: 'No', categoryId: milk.id })).status).toBe(403);
    const shop = await add('Ravi Dairy', { minOrder: 50 }), other = await add('Sai Chicken', { everywhere: false, areaIds: [await stateId('Kerala')] });
    const put = async (id: string, name: string, price: number, over: object = {}) => ok(await root.post(`/admin/stalls/${id}/items`, { name: { en: name }, price, unit: 'kg', step: 0.5, ...over }), 201);
    const paneer = await put(shop.id, 'Paneer', 400, { description: 'Soft', categoryId: dairy.id, fields: [{ type: 'choice', required: true, label: { en: 'Cut' }, options: [{ en: 'Cubes' }, { en: 'Block' }] }] }), butter = await put(shop.id, 'Butter', 500), leg = await put(other.id, 'Leg piece', 300);
    expect(paneer).toMatchObject({ name: 'Paneer', price: 400, unit: 'kg', inStock: true, names: { en: 'Paneer' }, categoryId: dairy.id, minQuantity: 0.5 });
    // Customers see the stalls that deliver to them, and what each has.
    const seen = async () => (ok(await buyer.get(`/public/stalls?locationId=${town.id}&categoryId=${milk.id}`)) as any[]).map((x) => x.name); expect(await seen()).toEqual(['Ravi Dairy']);
    const brings = async () => [ok(await buyer.get(`/public/stalls/${shop.id}?locationId=${town.id}`)).brings, (ok(await buyer.get(`/public/stalls?locationId=${town.id}&categoryId=${milk.id}`)) as any[])[0].brings];
    expect(await brings()).toEqual(['yes', 'yes']); const riders = (await pool.query("UPDATE providers SET kind = 'visit' WHERE kind = 'goods' RETURNING id")).rows.map((p) => p.id); expect(await brings()).toEqual(['area', 'area']); await pool.query("UPDATE providers SET kind = 'goods' WHERE id = ANY($1)", [riders]);
    expect(ok(await buyer.get(`/public/stalls/${shop.id}`))).toMatchObject({ itemCount: 2, minOrder: 50, isOpen: true }); expect(JSON.stringify(ok(await buyer.get(`/public/stalls/${shop.id}`)))).not.toContain('9820000001');
    const list = ok(await buyer.get(`/public/services?stallId=${shop.id}`)); expect(list.map((x: any) => x.name).sort()).toEqual(['Butter', 'Paneer']); expect(list.find((x: any) => x.name === 'Paneer')).toMatchObject({ stallName: 'Ravi Dairy', inStock: true, asks: true });
    const cut = ok(await buyer.get(`/public/services/${paneer.slug}`)).fields.find((f: any) => f.label === 'Cut');
    const order = (items: object[], over: object = {}) => buyer.post('/customer/bookings', { items, scheduledDate: day(5), startTime: '10:00', locationId: town.id, address: '1 Milk street', ...over });
    const both = [{ serviceId: paneer.id, quantity: 1, answers: [{ key: cut.key, value: 'Cubes' }] }, { serviceId: butter.id, quantity: 0.5 }];
    expect((await order([{ serviceId: paneer.id, quantity: 1 }])).status).toBe(422); // its own question is asked
    expect((await order([both[1]!, { serviceId: leg.id, quantity: 1 }])).body.error.message).toContain('one stall'); expect((await order([{ serviceId: leg.id, quantity: 1 }])).status).toBe(422); // does not deliver there
    ok(await root.patch(`/admin/stalls/${shop.id}/items/${butter.id}/stock`, { inStock: false })); expect((await order([both[1]!])).body.error.message).toContain('out of stock'); ok(await root.patch(`/admin/stalls/${shop.id}/items/${butter.id}/stock`, { inStock: true }));
    ok(await root.patch(`/admin/stalls/${shop.id}/open`, { isOpen: false })); expect((await order(both)).body.error.message).toContain('not taking orders'); ok(await root.patch(`/admin/stalls/${shop.id}/open`, { isOpen: true }));
    ok(await root.put(`/admin/stalls/${shop.id}`, { name: 'Ravi Dairy', categoryId: milk.id, phone: '9820000001', address: 'Main road', opensAt: '00:00', closesAt: '23:59', commissionPercent: 10, minOrder: 700 })); expect((await order(both)).body.error.message).toContain('₹700');
    ok(await root.put(`/admin/stalls/${shop.id}`, { name: 'Ravi Dairy', categoryId: milk.id, phone: '9820000001', address: 'Main road', opensAt: '09:00', closesAt: '20:00', commissionPercent: 10, minOrder: 50 }));
    expect(ok(await buyer.get(`/public/services/${paneer.slug},${butter.slug}/slots?date=${day(5)}&locationId=${town.id}`))[0].startTime).toBe('09:00');
    ok(await root.put(`/admin/stalls/${shop.id}`, { name: 'Ravi Dairy', categoryId: milk.id, phone: '9820000001', address: 'Main road', opensAt: '00:00', closesAt: '23:59', commissionPercent: 10, minOrder: 50 }));
    // Two orders at the same time go to the same person.
    const a = ok(await order(both), 201), b = ok(await order([both[1]!]), 201);
    for (const x of [a, b]) ok(await root.post(`/admin/bookings/${x.id}/assign`, { providerId: sellerId, override: true }));
    expect(ok(await buyer.get(`/customer/bookings/${a.id}`)).stall).toEqual({ id: shop.id, name: 'Ravi Dairy', photoUrl: null });
    expect(ok(await seller.get(`/provider/bookings/${a.id}`))).toMatchObject({ stall: { name: 'Ravi Dairy', phone: '9820000001', address: 'Main road' }, providerEarning: null, salaried: true });
    // Cash at the door: the customer gets their code, and we know who holds the money.
    expect((await seller.post(`/provider/bookings/${a.id}/cash`, { amount: 650 })).status).toBe(409);
    ok(await root.post(`/admin/bookings/${a.id}/status`, { status: 'in_progress' })); expect((await seller.post(`/provider/bookings/${a.id}/cash`, { amount: 600 })).status).toBe(422);
    expect(ok(await seller.post(`/provider/bookings/${a.id}/cash`, { amount: 650 })).amount).toBe(650); expect((await seller.post(`/provider/bookings/${a.id}/cash`, { amount: 650 })).status).toBe(409);
    // The next order waits while they are out, and rings the moment they are done.
    ok(await seller.patch('/provider/me', { locationId: town.id })); const c = ok(await order([{ ...both[1]!, quantity: 1 }]), 201), offers = async () => (ok(await seller.get('/provider/offers')) as any[]).filter((o) => o.stallName === 'Ravi Dairy');
    await ringJobs(); expect(await offers()).toEqual([]);
    ok(await root.post(`/admin/bookings/${a.id}/status`, { status: 'completed' }));
    await ringJobs(); expect(await offers()).toEqual([]); // the second one they hold comes first
    await pool.query("UPDATE bookings SET provider_id = NULL, status = CASE WHEN id = $1 THEN 'confirmed' ELSE 'cancelled' END, rings = false WHERE provider_id = $2 AND status IN ('provider_assigned','in_progress')", [b.id, sellerId]); await pool.query('UPDATE bookings SET ring_next_at = now() WHERE id = $1', [c.id]); // also what the tests before left with them
    await ringJobs(); expect(await offers()).toMatchObject([{ serviceName: 'Butter', instant: true, providerEarning: null, clash: false }]);
    // Nobody took it for ten minutes: the customer and the office hear it, and it keeps ringing.
    await pool.query("UPDATE bookings SET scheduled_date = (now() AT TIME ZONE 'Asia/Kolkata' - interval '20 minutes')::date, start_time = (now() AT TIME ZONE 'Asia/Kolkata' - interval '20 minutes')::time WHERE id = $1", [c.id]);
    await watchVisits(); expect((ok(await buyer.get('/customer/notifications')) as any[]).map((n) => n.title)).toContain('We are still looking for someone'); await ringJobs(); expect(await offers()).toHaveLength(1); ok(await buyer.post(`/customer/bookings/${c.id}/cancel`, { reason: 'Test' }), 204);
    await pool.query('DELETE FROM job_offers'); await pool.query('UPDATE bookings SET rings = false WHERE provider_id IS NULL'); // the ringing tests start from silence
    const mine = ok(await seller.get('/provider/delivery')); expect(mine.cash).toBe(650); expect(mine.month).toBeGreaterThan(0); expect((await seller.post('/provider/wallet/withdrawals', { amount: 100 })).status).toBe(409);
    const row = async () => ok(await root.get('/admin/delivery-team')).team.find((p: any) => p.id === sellerId); expect(await row()).toMatchObject({ cash: 650 });
    expect((await root.post(`/admin/delivery-team/${sellerId}/cash`, { amount: 700 })).status).toBe(422); expect(ok(await root.post(`/admin/delivery-team/${sellerId}/cash`, { amount: 650 })).cash).toBe(0);
    const s = ok(await seller.get('/provider/me')); ok(await root.put(`/admin/providers/${sellerId}`, { fullName: s.fullName, phone: s.phone, email: s.email, monthlySalary: 15000 }));
    const pay = { month: day(0).slice(0, 7), amount: 15000 }; ok(await root.post(`/admin/delivery-team/${sellerId}/salary`, pay), 201); expect((await root.post(`/admin/delivery-team/${sellerId}/salary`, pay)).status).toBe(422); expect(await row()).toMatchObject({ paid: 15000, monthlySalary: 15000, cash: 0 }); expect(ok(await seller.get('/provider/delivery')).salary).toHaveLength(1);
    // The stall gets its share of what customers paid, and not more.
    expect(ok(await root.get(`/admin/stalls/${shop.id}`))).toMatchObject({ categoryName: milk.name, earned: 585, owed: 585, openOrders: 1 }); expect((await root.post(`/admin/stalls/${shop.id}/payments`, { amount: 600 })).status).toBe(422);
    expect(ok(await root.post(`/admin/stalls/${shop.id}/payments`, { amount: 585, reference: 'UPI 1' }), 201).owed).toBe(0); expect(ok(await root.get(`/admin/stalls/${shop.id}/payments`)).payments).toHaveLength(1);
    expect((await root.del(`/admin/stalls/${shop.id}`)).status).toBe(409); ok(await root.post(`/admin/bookings/${b.id}/status`, { status: 'cancelled', note: 'Test' })); ok(await root.del(`/admin/stalls/${shop.id}`), 204); expect(await seen()).toEqual([]); expect((await buyer.get(`/public/services/${paneer.slug}`)).status).toBe(404);
    // An item keeps its own words when only the price changes.
    const again = ok(await root.put(`/admin/stalls/${other.id}/items/${leg.id}`, { name: { en: 'Leg piece', te: 'లెగ్ పీస్' }, price: 320, unit: 'kg', step: 0.5, inStock: false })); expect(again).toMatchObject({ id: leg.id, slug: leg.slug, price: 320, inStock: false, names: { en: 'Leg piece', te: 'లెగ్ పీస్' } });
    expect(ok(await root.get('/admin/search?q=Sai')).stalls).toMatchObject([{ title: 'Sai Chicken' }]);
  });
  it('lets the owner of a stall run it, and calls delivery people only after the stall says yes', async () => {
    const boss = await app_('owner', '9810000088'), rival = await app_('owner', '9810000089'), eleven = { name: 'Biryani House', type: 'restaurant', categoryId: milk.id, phone: '9820000088', address: 'Bus stand road', locationId: town.id, opensAt: '00:00', closesAt: '23:59' };
    expect(ok(await boss.get('/owner/me'))).toMatchObject({ phone: '9810000088', stall: null }); expect((await boss.get('/owner/items')).body.error.code).toBe('no_stall');
    for (const p of ['/admin/stalls', '/provider/me', '/customer/me']) expect((await boss.get(p)).status).toBeGreaterThanOrEqual(400);
    // They add it and fill the menu. Nobody sees it until the office says yes.
    const mineNow = ok(await boss.put('/owner/stall', eleven)).stall; expect(mineNow).toMatchObject({ state: 'pending', type: 'restaurant', commissionPercent: 10 });
    ok(await boss.put('/owner/stall', { ...eleven, minOrder: 100, commissionPercent: 0 })); expect(ok(await boss.get('/owner/me')).stall).toMatchObject({ id: mineNow.id, minOrder: 100, commissionPercent: 10 });
    const dish = ok(await boss.post('/owner/items', { name: { en: 'Chicken biryani' }, price: 220, unit: 'plate' }), 201), id = mineNow.id;
    const seen = async () => (ok(await buyer.get(`/public/stalls?locationId=${town.id}&categoryId=${milk.id}`)) as any[]).map((x) => x.name); expect(await seen()).not.toContain('Biryani House'); expect((await buyer.get(`/public/services/${dish.slug}`)).status).toBe(404);
    // Another owner reaches nothing of it.
    expect((await rival.put(`/owner/items/${dish.id}`, { name: { en: 'Mine' }, price: 1, unit: 'plate' })).status).toBe(404); ok(await rival.put('/owner/stall', { ...eleven, name: 'Rival' })); expect((await rival.patch(`/owner/items/${dish.id}`, { price: 1 })).status).toBe(404); expect((await rival.del(`/owner/items/${dish.id}`)).status).toBe(404); expect(ok(await rival.get('/owner/items'))).toEqual([]);
    // Sent back with a reason, changed, and accepted.
    expect((await support.post(`/admin/stalls/${id}/review`, { accept: true })).status).toBe(403); expect((await root.post(`/admin/stalls/${id}/review`, { accept: false })).status).toBe(422);
    ok(await root.post(`/admin/stalls/${id}/review`, { accept: false, reason: 'Add a photo' })); expect(ok(await boss.get('/owner/me')).stall).toMatchObject({ state: 'rejected', stateReason: 'Add a photo' }); expect(ok(await boss.put('/owner/stall', eleven)).stall.state).toBe('pending');
    ok(await root.post(`/admin/stalls/${id}/review`, { accept: true, commissionPercent: 20 })); expect(await seen()).toContain('Biryani House'); expect((await buyer.get(`/public/services/${dish.slug}`)).status).toBe(200);
    expect(ok(await boss.patch(`/owner/items/${dish.id}`, { price: 250 })).price).toBe(250); const tea = ok(await boss.post('/owner/items', { name: { en: 'Tea' }, price: 20, unit: 'cup' }), 201); expect((await buyer.get(`/public/services/${tea.slug}`)).status).toBe(200); ok(await boss.del(`/owner/items/${tea.id}`), 204);
    // An order rings at the stall only.
    ok(await seller.patch('/provider/me', { locationId: town.id })); const order = async () => ok(await buyer.post('/customer/bookings', { items: [{ serviceId: dish.id, quantity: 2 }], locationId: town.id, address: '1 Milk street' }), 201), offers = async () => (ok(await seller.get('/provider/offers')) as any[]).filter((o) => o.stallName === 'Biryani House');
    const a = await order(); pushed.length = 0; await ringJobs(); expect(await offers()).toEqual([]);
    const rang = ok(await boss.get('/owner/offers')); expect(rang).toMatchObject([{ id: a.id, stallAnswer: 'waiting', price: 500, ringing: true }]); expect(JSON.stringify(rang)).not.toContain('1 Milk street'); expect(ok(await rival.get('/owner/offers'))).toEqual([]);
    expect((await root.post(`/admin/bookings/${a.id}/assign`, { providerId: sellerId, override: true })).status).toBe(409); expect((await rival.post(`/owner/orders/${a.id}/accept`)).status).toBe(404); expect((await http().post(`/api/v1/owner/ringing/${a.id}/answer`).send({ key: 'x'.repeat(43), accept: true })).status).toBe(404);
    // Yes, from the lock screen. Now the delivery person rings.
    const say = (key: string, accept: boolean, order: string) => http().post(`/api/v1/owner/ringing/${order}/answer`).send({ key, accept }); expect((await http().post(`/api/v1/owner/ringing/${a.id}`).send({ key: rang[0].key })).body.data.ringing).toBe(true);
    expect((await say(rang[0].key, true, a.id)).status).toBe(200); expect((await boss.post(`/owner/orders/${a.id}/accept`)).status).toBe(200); expect(ok(await boss.get('/owner/offers'))).toEqual([]);
    await ringJobs(); expect(await offers()).toHaveLength(1); ok(await boss.post(`/owner/orders/${a.id}/ready`), 204);
    expect(ok(await seller.post(`/provider/offers/${(await offers())[0].id}/accept`, {}))).toBeTruthy(); expect((ok(await boss.get('/owner/notifications')) as any[])[0].title).toContain('is coming to collect'); expect(ok(await boss.get(`/owner/orders/${a.id}`)).rider.phone).toBeTruthy();
    ok(await root.post(`/admin/bookings/${a.id}/status`, { status: 'in_progress' })); await seller.post(`/provider/bookings/${a.id}/cash`, { amount: ok(await root.get(`/admin/bookings/${a.id}`)).total }); ok(await root.post(`/admin/bookings/${a.id}/status`, { status: 'completed' }));
    expect(ok(await boss.get('/owner/money'))).toMatchObject({ earned: 400, owed: 400, todayOrders: 1, todaySales: 500 }); expect(ok(await boss.get('/owner/orders?which=done'))).toHaveLength(1);
    // No: the customer pays nothing. No answer: the office hears it and answers for them.
    const b = await order(); ok(await boss.post(`/owner/orders/${b.id}/decline`, { reason: 'No rice left' })); expect(ok(await buyer.get(`/customer/bookings/${b.id}`))).toMatchObject({ status: 'cancelled', cancellationFee: 0, cancelReason: 'Biryani House: No rice left' });
    const c = await order(); await pool.query("UPDATE bookings SET created_at = now() - interval '4 minutes' WHERE id = $1", [c.id]); await ringJobs(); expect(await offers()).toEqual([]); expect(JSON.stringify(ok(await root.get('/admin/notifications')))).toContain(`Biryani House has not answered ${c.code}`);
    expect((await boss.post('/owner/me/delete', { password: PASSWORD })).status).toBe(409); ok(await root.post(`/admin/bookings/${c.id}/stall-answer`, { accept: true })); await ringJobs(); expect(await offers()).toHaveLength(1); ok(await buyer.post(`/customer/bookings/${c.id}/cancel`, { reason: 'Test' }), 204); expect((ok(await boss.get('/owner/notifications')) as any[]).map((n) => n.title)).toContain(`Order ${c.code} was cancelled`);
    // The owner's wallet: today's money tomorrow, one withdrawal at a time, and the office cannot pay the same money twice.
    const purse = async () => ok(await boss.get('/owner/wallet')), take = (amount: number) => boss.post('/owner/wallet/withdrawals', { amount });
    expect(await purse()).toMatchObject({ balance: 400, available: 0, later: 400, billed: 500, commission: 100, bank: null, waiting: null }); expect((await take(300)).body.error.code).toBe('needs_bank');
    ok(await boss.put('/owner/bank', { accountHolder: 'Test owner', bankName: 'Test Bank', ifsc: 'TEST0123456', accountNumber: '123456789012' }), 204); expect((await take(300)).status).toBe(422);
    await pool.query("UPDATE bookings SET completed_at = date_trunc('day', now()) - interval '1 second' WHERE id = $1", [a.id]); expect((await purse()).available).toBe(0); // done yesterday, paid today
    await pool.query("UPDATE payments SET created_at = date_trunc('day', now()) - interval '1 second' WHERE booking_id = $1", [a.id]); expect(await purse()).toMatchObject({ available: 400, later: 0 });
    const set = ok(await root.get('/admin/settings')); ok(await root.put('/admin/settings', { ...set, ownerWaitDays: 30 })); expect(await purse()).toMatchObject({ available: 0, later: 400, waitDays: 30 }); expect((await take(300)).status).toBe(422); ok(await root.put('/admin/settings', { ...set, ownerWaitDays: 1 }));
    expect((await take(401)).status).toBe(422); const asked = await Promise.all([take(300), take(300)]); expect(asked.map((r) => r.status).sort()).toEqual([201, 409]); const wd = asked.find((r) => r.status === 201)!.body.data;
    expect(await purse()).toMatchObject({ balance: 100, available: 100, waiting: { amount: 300, sentTo: 'Test Bank ••9012' } }); expect((await root.post(`/admin/stalls/${id}/payments`, { amount: 400 })).status).toBe(422);
    expect((await rival.post(`/owner/wallet/withdrawals/${wd.id}/cancel`)).status).toBe(404); expect((ok(await root.get('/admin/withdrawals?status=requested')) as any[])[0]).toMatchObject({ providerName: 'Biryani House', stallId: id });
    ok(await root.post(`/admin/withdrawals/${wd.id}/reject`, { reason: 'Wrong IFSC' })); expect((await purse()).available).toBe(400); const wd2 = ok(await take(300), 201); expect(ok(await root.get(`/admin/stalls/${id}/bank`))).toMatchObject({ accountLast4: '9012' });
    ok(await root.post(`/admin/withdrawals/${wd2.id}/paid`, { reference: 'UTR9' })); expect(await purse()).toMatchObject({ balance: 100, withdrawn: 300, waiting: null }); expect((ok(await boss.get('/owner/notifications')) as any[])[0].title).toBe('We sent you ₹300');
    const own = ok(await boss.get('/owner/wallet/entries')) as any[]; expect(own.map((e) => e.amount).sort()).toEqual([-300, 400]); expect(own.reduce((n, e) => n + e.amount, 0)).toBe(100);
    ok(await root.post(`/admin/stalls/${id}/payments`, { amount: 100 }), 201); ok(await boss.post('/owner/me/delete', { password: PASSWORD }), 204); expect(ok(await root.get(`/admin/stalls/${id}`))).toMatchObject({ owner: null, isOpen: false, name: 'Biryani House' });
    // The office adds one for somebody who finds it hard, and sends them the link.
    const made = ok(await root.post('/admin/stalls', { ...eleven, name: 'Amma Tiffins', ownerEmail: 'amma@test.example' }), 201); expect(made).toMatchObject({ state: 'live', owner: { email: 'amma@test.example', signedIn: false } }); expect((await root.post('/admin/stalls', { ...eleven, name: 'Second', ownerEmail: 'amma@test.example' })).status).toBe(409);
    await pool.query('DELETE FROM job_offers'); await pool.query('UPDATE bookings SET rings = false WHERE provider_id IS NULL');
  });
  it('hides everything in a group that is switched off, and tells its providers', async () => {
    const news = async () => (ok(await seller.get('/provider/notifications')) as any[]).map((n) => n.title), listed = async () => ok(await buyer.get('/public/services?pageSize=100')).some((s: any) => s.id === cow.id);
    expect(await listed()).toBe(true);
    ok(await manager.patch(`/admin/categories/${milk.id}/status`, { isActive: false })); ok(await manager.patch(`/admin/categories/${milk.id}/status`, { isActive: false }));
    expect(await listed()).toBe(false); expect(ok(await buyer.get('/public/categories')).some((c: any) => [milk.id, dairy.id].includes(c.id))).toBe(false);
    for (const p of [`/public/services/${cow.slug}`, `/public/services/${cow.slug}/slots?date=${day(2)}`]) expect((await buyer.get(p)).status).toBe(404);
    expect((await buyer.post('/customer/quote', { serviceId: cow.id, quantity: 1 })).status).toBe(422); expect((await buy({ quantity: 3 })).body.error.message).toBe('Milk and meat is switched off for now, so it cannot be booked');
    expect((await news()).filter((x) => x === 'Milk and meat is switched off for now')).toHaveLength(1);
    expect(ok(await seller.get('/provider/me')).services).toMatchObject([{ id: cow.id, on: false, group: 'Milk and meat' }]);
    ok(await seller.put('/provider/services', { serviceIds: [] })); expect(ok(await seller.get('/provider/me')).services).toHaveLength(1); // their list does not show it, so saving the list keeps it
    ok(await manager.patch(`/admin/categories/${milk.id}/status`, { isActive: true }));
    expect(await listed()).toBe(true); expect(await news()).toContain('Milk and meat is on again');
  });
  it('translates English by itself, once, and keeps what the office typed', async () => {
    const asked: string[] = [], fake = async (x: string, to: string) => { asked.push(`${to}:${x}`); return `${to === 'te' ? 'తె' : 'हि'} ${x}`; };
    for (let i = 0; i < 12; i++) await translateNew(fake);
    const name = async (lang: string) => { const s = ok(await buyer.get(`/public/services/${cow.slug}?lang=${lang}`)); return [s.name, s.categoryName, s.description]; };
    expect(await name('te')).toEqual(['తె Cow milk', 'తె Dairy', 'తె Milk.']); expect(await name('hi')).toEqual(['हि Cow milk', 'हि Dairy', 'हि Milk.']); expect(await name('en')).toEqual(['Cow milk', 'Dairy', 'Milk.']);
    expect(ok(await buyer.get('/public/categories?lang=te')).find((c: any) => c.id === milk.id).name).toBe('పాలు'); expect(asked).not.toContain('te:Milk and meat');
    const n = asked.length; await translateNew(fake); expect(asked).toHaveLength(n);
    expect(pieces(`${'One two. '.repeat(100)}`).every((p) => p.length <= 450)).toBe(true); expect(pieces('One. Two.\nThree').join(' ')).toBe('One. Two. Three');
  });
  it('keeps addresses of the customer and of others they book for', async () => {
    const one_ = { label: 'Home', locationId: town.id, address: '1 Milk street' }, other = await app_('customer', '9800000073');
    const a = ok(await buyer.post('/customer/addresses', one_), 201); ok(await buyer.post('/customer/addresses', one_), 201);
    expect((await buyer.post('/customer/addresses', { ...one_, label: 'Parents', contactName: 'Amma' })).body.error.fields).toHaveProperty('contactPhone');
    ok(await buyer.post('/customer/addresses', { ...one_, label: 'Parents', address: '2 Milk street', contactName: 'Amma', contactPhone: '9800000072' }), 201);
    expect(ok(await buyer.get('/customer/addresses'))).toMatchObject([{ label: 'Home', place: 'Milk town', contactName: null }, { label: 'Parents', contactPhone: '9800000072' }]);
    expect(ok(await other.get('/customer/addresses'))).toEqual([]); expect((await other.put(`/customer/addresses/${a.id}`, one_)).status).toBe(404); expect((await other.del(`/customer/addresses/${a.id}`)).status).toBe(404);
    ok(await buyer.put(`/customer/addresses/${a.id}`, { ...one_, label: 'Work' })); ok(await buyer.del(`/customer/addresses/${a.id}`), 204);
    expect(ok(await buyer.get('/customer/addresses'))).toHaveLength(1);
    // A number alone: their own home, but another phone to call.
    ok(await buyer.post('/customer/addresses', { ...one_, label: 'Work 2', contactPhone: '9800000074' }), 201);
    expect(ok(await buyer.get('/customer/addresses'))[1]).toMatchObject({ label: 'Work 2', contactName: null, contactPhone: '9800000074' });
    // A name is only for those who want one. The exact spot stays with the address.
    const plain = ok(await buyer.post('/customer/addresses', { locationId: town.id, address: '7 Milk street', contactPhone: '9800000074', latitude: 16.48, longitude: 79.43 }), 201);
    expect(ok(await buyer.get('/customer/addresses'))[2]).toMatchObject({ id: plain.id, label: '', latitude: 16.48, longitude: 79.43 }); ok(await buyer.post('/customer/addresses', { locationId: town.id, address: '7 milk street', contactPhone: '9800000074' }), 201); expect(ok(await buyer.get('/customer/addresses'))).toHaveLength(3);
  });
});

describe('ringing jobs', () => {
  let guest: Client, work: any, near: any, far: any; const people: { id: string; user: string; app: Client }[] = [];
  const calls = () => pushed.filter((p) => p.data.type !== 'news');
  const book = async (n = 2, startTime = '10:00') => ok(await guest.post('/customer/bookings', { serviceId: work.id, scheduledDate: day(n), startTime, locationId: near.id, address: '1 Temple street' }), 201).id as string;
  const ringing = async (i: number) => ok(await people[i]!.app.get('/provider/offers')) as any[];
  const later = (id: string) => pool.query(`UPDATE bookings SET ring_next_at = now() WHERE id = $1`, [id]);
  beforeAll(async () => {
    await pool.query('UPDATE bookings SET rings = false');
    work = ok(await manager.post('/admin/services', service(category, { allLocations: true, availability: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: '00:00', endTime: '23:59' })), translations: { en: { name: 'Fan repair', shortDescription: 'Fans', description: 'Repairs fans.' }, te: { name: 'ఫ్యాన్ మరమ్మతు' } } })), 201);
    await pool.query('UPDATE services SET min_advance_hours = 0 WHERE id = $1', [work.id]); // these tests book for today, also late in the evening
    const state = await stateId('Telangana');
    near = await one(`INSERT INTO locations (parent_id, type, name, latitude, longitude) VALUES ($1, 'town', 'Ring town', 16.48, 79.43) RETURNING *`, [state]);
    far = await one(`INSERT INTO locations (parent_id, type, name, latitude, longitude) VALUES ($1, 'town', 'Far town', 17.40, 78.38) RETURNING *`, [state]);
    guest = await app_('customer', '9800000001');
    for (const i of [0, 1, 2, 3, 4]) {
      const app = await app_('provider', `981000000${i}`, { language: i ? 'en' : 'te' }), me = ok(await app.get('/provider/me'));
      ok(await root.put(`/admin/providers/${me.id}/services`, { serviceIds: [work.id] }));
      ok(await root.post(`/admin/providers/${me.id}/status`, { status: 'approved' }));
      ok(await app.patch('/provider/me', { areaIds: [near.id], locationId: i === 4 ? far.id : near.id }));
      people.push({ id: me.id, user: me.userId, app });
      if (i < 4) expect((await app.put('/provider/me/position', { latitude: 16.48 + i / 100, longitude: 79.43 })).status).toBe(204);
    }
  });
  it('adds the doorstep cost and GST to a visit, and hides both at 0', async () => {
    const quote = async () => ok(await guest.post('/customer/quote', { serviceId: work.id })), plain = await quote(), was = ok(await root.get('/admin/settings')), set = (o: object) => root.put('/admin/settings', { ...was, ...o });
    expect(plain).toMatchObject({ price: 500, total: 500, doorstepFee: 0, gst: 0 });
    expect((await manager.put('/admin/settings', { ...was, doorstepFee: 50 })).status).toBe(403);
    expect((await set({ gstPercent: 18, gstin: '' })).body.error.fields).toHaveProperty('gstPercent');
    try {
      ok(await set({ doorstepFee: 50, gstPercent: 18, gstin: '36ABCDE1234F1Z5' }));
      expect(await quote()).toMatchObject({ price: 500, doorstepFee: 50, gstPercent: 18, gst: 99, total: 649 });
      const id = await book(3, '11:00'), seen = async () => ok(await root.get(`/admin/bookings/${id}`)); await pool.query('UPDATE bookings SET rings = false WHERE id = $1', [id]);
      // GST is never part of what we keep or what they earn. The person who comes gets the doorstep cost whole.
      expect(ok(await guest.get(`/customer/bookings/${id}`))).toMatchObject({ price: 500, doorstepFee: 50, gst: 99, total: 649 }); expect((await seen()).providerEarning).toBe(450);
      ok(await set({})); expect((await seen()).total).toBe(649); // what was agreed stays
      ok(await root.post(`/admin/bookings/${id}/price`, { price: 1000 })); expect(await seen()).toMatchObject({ doorstepFee: 50, gst: 189, total: 1239, providerEarning: 850 });
      ok(await set({ doorstepFee: 50, doorstepToProvider: false })); const other = await book(3, '12:00'); await pool.query('UPDATE bookings SET rings = false WHERE id = $1', [other]);
      expect(ok(await root.get(`/admin/bookings/${other}`))).toMatchObject({ total: 550, gst: 0, providerEarning: 400 });
      for (const x of [id, other]) await pool.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [x]);
    } finally { ok(await set({})); }
    expect(await quote()).toMatchObject({ total: 500, doorstepFee: 0, gst: 0 });
  });
  it('rings the three nearest first, then the others, never anyone too far away, and gives the job to the first who accepts', async () => {
    const id = await book(0, soon()); pushed.length = 0;
    await ringJobs();
    expect(calls().map((p) => p.userId)).toEqual([people[0]!.user, people[1]!.user, people[2]!.user]);
    expect(calls()[0]!.data).toMatchObject({ type: 'ring', service: 'ఫ్యాన్ మరమ్మతు', price: '₹400', distance: '0 km' });
    expect(JSON.stringify(calls())).not.toMatch(/Temple street|9800000001|Test customer/);
    await ringJobs(); expect(calls()).toHaveLength(3); // not yet time for the next ones
    await later(id); await ringJobs();
    expect(calls().slice(3).map((p) => p.userId)).toEqual([people[3]!.user, ...[0, 1, 2].map(() => expect.any(String))]); // the first three have not answered, so they are alerted once more
    const offers = await Promise.all(people.map((_, i) => ringing(i))); expect(offers.map((o) => o.length)).toEqual([1, 1, 1, 1, 0]); offers.pop(); // the last one chose this area too, but is 152 km away
    expect(JSON.stringify(offers)).not.toMatch(/Temple street|9800000001/);
    expect(offers.map((o) => o[0].distanceKm)).toEqual([0, 1.1, 2.2, 3.3]);
    // All at the same moment: exactly one wins.
    const all = await Promise.all(people.slice(0, 4).map((p, i) => p.app.post(`/provider/offers/${offers[i]![0].id}/accept`)));
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    const won = all.findIndex((r) => r.status === 200); pushed.length = 0;
    expect(ok(await people[won]!.app.get(`/provider/bookings/${id}`)).address).toBe('1 Temple street');
    await ringJobs();
    expect(calls().map((p) => p.data.type)).toEqual(['stop', 'stop', 'stop']);
    expect(pushed.filter((p) => p.data.type === 'news').map((p) => p.data)).toMatchObject([{ title: 'Hurray! Your booking is accepted', body: expect.stringMatching(/^Test provider accepted your booking MS-\d+\. We are coming soon!$/), link: id }, { title: expect.stringMatching(/^Your start code is \d{4}$/), link: id }]);
    expect((await ringing((won + 1) % 5))).toHaveLength(0);
    // Handing it back calls the others again, but not the one who gave it up.
    pushed.length = 0;
    ok(await people[won]!.app.post(`/provider/bookings/${id}/decline`, { reason: 'Ill' }), 204);
    await ringJobs();
    expect(calls()).toHaveLength(3); expect(calls().map((p) => p.userId)).not.toContain(people[won]!.user);
    ok(await guest.post(`/customer/bookings/${id}/cancel`, { reason: 'Changed my mind' }), 204);
    pushed.length = 0; await ringJobs(); expect(calls().map((p) => p.data.type)).toEqual(['stop', 'stop', 'stop']);
  });
  it('offers only the times when someone works and is free, and gives the provider the number of the address', async () => {
    const own = ok(await manager.post('/admin/services', service(category, { allLocations: true, availability: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: '08:00', endTime: '20:00' })), translations: { en: { name: 'Clock repair', shortDescription: 'Clocks', description: 'Repairs clocks.' } } })), 201);
    const times = async (query = `&locationId=${near.id}`) => (ok(await http().get(`/api/v1/public/services/${own.slug}/slots?date=${day(3)}${query}`)) as any[]).map((x) => `${x.startTime}-${x.endTime}`), week = (startTime: string, endTime: string) => Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime, endTime }));
    expect(await times()).toEqual(['08:00-20:00']); // nobody does this yet, so the office will find someone
    const app = await app_('provider', '9810000019'), me = ok(await app.get('/provider/me')); expect(me.anyTime).toBe(true);
    ok(await root.put(`/admin/providers/${me.id}/services`, { serviceIds: [own.id] })); ok(await root.post(`/admin/providers/${me.id}/status`, { status: 'approved' }));
    ok(await app.patch('/provider/me', { locationId: near.id })); expect(await times()).toEqual(['08:00-20:00']);
    expect(ok(await app.patch('/provider/me', { anyTime: false, availability: week('10:00', '14:00') }))).toMatchObject({ anyTime: false }); expect(await times()).toEqual(['10:00-14:00']); expect(await times('')).toEqual(['10:00-14:00']); expect(await times(`&locationId=${far.id}`)).toEqual(['08:00-20:00']); // too far for them
    const ask = (startTime: string) => guest.post('/customer/bookings', { serviceId: own.id, scheduledDate: day(3), startTime, locationId: near.id, address: '5 Clock street', contactPhone: '9800000075' });
    expect((await ask('16:00')).body.error.fields).toHaveProperty('startTime');
    const id = ok(await ask('12:00'), 201).id, seen = async () => ok(await guest.get(`/customer/bookings/${id}`)).calling; expect(await seen()).toBe(true); // before the first phone rings
    pushed.length = 0; await ringJobs(); expect(calls().map((p) => p.userId)).toEqual([me.userId]);
    const [offer] = ok(await app.get('/provider/offers')) as any[]; expect(JSON.stringify(offer)).not.toContain('9800000075'); ok(await app.post(`/provider/offers/${offer.id}/accept`));
    const job = ok(await app.get(`/provider/bookings/${id}`)); expect(job.customer).toMatchObject({ name: 'Test customer', phone: '9800000075', bookedBy: null }); expect(await seen()).toBe(false);
    expect(await times()).toEqual(['10:00-14:00']); // people may ask at any time; whoever is called decides
    const other = ok(await ask('12:30'), 201).id; await ringJobs(); const [next] = ok(await app.get('/provider/offers')) as any[]; expect(offer.clash).toBe(false); expect(next.clash).toBe(true); ok(await app.post(`/provider/offers/${next.id}/accept`)); ok(await guest.post(`/customer/bookings/${other}/cancel`, { reason: 'Test' }), 204); expect(await times(`&bookingId=${id}`)).toEqual(['10:00-14:00']); // moving it may overlap its old time
    ok(await app.patch('/provider/me', { anyTime: false, availability: week('00:00', '23:59') })); expect(await times(`&bookingId=${id}`)).toEqual(['08:00-20:00']); // 24 hours
    // Every day off, or the switch off: no times. Older apps send no hours for "any time".
    ok(await app.patch('/provider/me', { anyTime: false, availability: [] })); expect(await times()).toEqual([]);
    ok(await app.patch('/provider/me', { availability: [] })); expect(await times()).toEqual(['08:00-20:00']);
    ok(await app.post('/provider/me/activity', { active: false }), 204); expect(await times()).toEqual([]);
  });
  it('rings someone who chose no areas but lives close by, and nobody far away', async () => {
    const made: { id: string; user: string }[] = [];
    for (const [phone, locationId] of [['9810000011', near.id], ['9810000012', far.id]]) {
      const app = await app_('provider', phone!), me = ok(await app.get('/provider/me'));
      ok(await root.put(`/admin/providers/${me.id}/services`, { serviceIds: [work.id] })); ok(await root.post(`/admin/providers/${me.id}/status`, { status: 'approved' })); ok(await app.patch('/provider/me', { locationId }));
      made.push({ id: me.id, user: me.userId });
    }
    const [close, away] = made;
    await pool.query(`UPDATE providers SET status = 'inactive' WHERE id = ANY($1)`, [people.map((p) => p.id)]);
    pushed.length = 0; const id = await book(0, soon()); await ringJobs();
    expect(calls().map((p) => p.userId)).toEqual([close!.user]);
    ok(await guest.post(`/customer/bookings/${id}/cancel`, { reason: 'Test' }), 204); await ringJobs();
    await pool.query(`UPDATE providers SET status = 'inactive' WHERE id = ANY($1)`, [[close!.id, away!.id]]);
    await pool.query(`UPDATE providers SET status = 'approved' WHERE id = ANY($1)`, [people.map((p) => p.id)]);
  });
  it('checks again where someone is when they accept, and keeps time for the way between two jobs', async () => {
    const [a, , , , distant] = people;
    // For a visit in some days their home counts, not where they happen to be today.
    await a!.app.put('/provider/me/position', { latitude: 17.4, longitude: 78.38 });
    const some = async (id: string) => ok(await root.get(`/admin/bookings/${id}/candidates`)) as any[], who = (l: any[], p: any) => l.find((x) => x.id === p.id);
    const later_ = await book(4, '10:00'); expect(who(await some(later_), a)).toMatchObject({ distanceKm: 0, warnings: [] }); expect(who(await some(later_), distant).warnings).toEqual(['Too far away']);
    const now = await book(0, soon()); expect(who(await some(now), a).warnings).toEqual(['Too far away']);
    expect((await distant!.app.patch('/provider/me', { travelKm: 500 })).status).toBe(422); ok(await distant!.app.patch('/provider/me', { travelKm: 200 })); expect(who(await some(now), distant).warnings).toEqual([]); ok(await distant!.app.patch('/provider/me', { travelKm: 25 }));
    // The phone rang on an old position, and says the real one when they accept.
    await a!.app.put('/provider/me/position', { latitude: 16.48, longitude: 79.43 }); await ringJobs();
    const spotted = (await one('SELECT id FROM job_offers WHERE booking_id = $1 AND provider_id = $2', [now, a!.id]))!;
    const no = await a!.app.post(`/provider/offers/${spotted.id}/accept`, { latitude: 17.4, longitude: 78.38 }); expect(no.status).toBe(409); expect(no.body.error).toMatchObject({ code: 'too_far', message: expect.stringMatching(/^You are too far away now/) });
    expect((await one('SELECT status FROM job_offers WHERE id = $1', [spotted.id]))!.status).toBe('declined'); expect((await one('SELECT provider_id FROM bookings WHERE id = $1', [now]))!.provider_id).toBeNull();
    for (const id of [now, later_]) ok(await guest.post(`/customer/bookings/${id}/cancel`, { reason: 'Test' }), 204);
    await a!.app.put('/provider/me/position', { latitude: 16.48, longitude: 79.43 });
    // 20 km apart takes about 52 minutes: 11:30 after a job that ends at 11:00 is too soon, 12:00 is fine.
    const first = await book(5, '10:00'); ok(await root.post(`/admin/bookings/${first}/assign`, { providerId: a!.id, override: true }));
    const [close, fine] = [await book(5, '11:30'), await book(5, '12:00')]; await pool.query('UPDATE bookings SET latitude = 16.66, longitude = 79.43 WHERE id = ANY($1)', [[close, fine]]);
    expect(who(await some(close), a)).toMatchObject({ blockers: [], warnings: ['Not enough time to get there from another job'] }); expect(who(await some(fine), a).warnings).toEqual([]);
    expect((await root.post(`/admin/bookings/${close}/assign`, { providerId: a!.id })).status).toBe(409); ok(await root.post(`/admin/bookings/${close}/assign`, { providerId: a!.id, override: true })); // the office may still decide so
    await pool.query(`UPDATE bookings SET status = 'cancelled', rings = false WHERE id = ANY($1)`, [[first, close, fine]]); await ringJobs();
  });
  it('says when someone is on the way, reminds both an hour before, and warns when nobody starts', async () => {
    const a = people[0]!, id = await book(6, '10:00'), at = (ago: string) => pool.query(`UPDATE bookings SET scheduled_date = (localtimestamp + $2::interval)::date, start_time = date_trunc('minute', localtimestamp + $2::interval)::time, end_time = '23:59:59' WHERE id = $1`, [id, ago]);
    ok(await root.post(`/admin/bookings/${id}/assign`, { providerId: a.id, override: true })); await pool.query('DELETE FROM notifications');
    const go = (c = a) => c.app.post(`/provider/bookings/${id}/on-way`), titles = async (c: Client, t: string) => (ok(await c.get(`/${t}/notifications`)) as any[]).filter((n) => n.link === id).map((n) => n.title);
    expect(ok(await a.app.get(`/provider/bookings/${id}`))).toMatchObject({ canLeave: false, onWayAt: null }); expect((await go()).status).toBe(409); expect((await go(people[1])).status).toBe(404);
    await at('50 minutes'); await watchVisits(); expect(await titles(guest, 'customer')).toEqual([]); // they were sent a moment ago
    await pool.query(`UPDATE booking_status_history SET created_at = now() - interval '2 hours' WHERE booking_id = $1`, [id]);
    await Promise.all([watchVisits(), watchVisits()]); expect(await titles(guest, 'customer')).toEqual([expect.stringMatching(/^Your visit is at \d+:\d\d [AP]M$/)]); expect(await titles(a.app, 'provider')).toEqual([expect.stringMatching(/^మీ పని /)]);
    expect(ok(await a.app.get(`/provider/bookings/${id}`)).canLeave).toBe(true); expect((await go()).status).toBe(204); expect((await go()).status).toBe(204);
    expect((await titles(guest, 'customer')).filter((t) => t === 'Test provider is on the way')).toHaveLength(1); expect(ok(await guest.get(`/customer/bookings/${id}`)).onWayAt).toBeTruthy(); expect(ok(await root.get(`/admin/bookings/${id}`)).history.at(-1).event).toBe('on_the_way');
    const office = async (t: string) => (await rows('SELECT DISTINCT title, body FROM notifications WHERE link = $1 AND title LIKE $2', [`/bookings/${id}`, t]));
    await at('-20 minutes'); expect(ok(await guest.get(`/customer/bookings/${id}`)).onWayAt).toBeNull(); // a new time is a new visit
    await watchVisits(); await watchVisits(); expect(await office('%has not started')).toMatchObject([{ body: expect.stringContaining('has not said they are on the way') }]);
    await pool.query(`UPDATE bookings SET provider_id = NULL, status = 'confirmed' WHERE id = $1`, [id]); await watchVisits(); expect(await office('Nobody was found%')).toHaveLength(1); expect(await titles(guest, 'customer')).toContain('We are sorry, nobody could come yet');
    await pool.query(`UPDATE bookings SET status = 'cancelled', rings = false WHERE id = $1`, [id]);
  });
  it('makes one booking when the button is tapped twice', async () => {
    const [a, b] = await Promise.all([book(3), book(3)]);
    expect(a).toBe(b); expect(await book(3, '11:00')).not.toBe(a);
    ok(await guest.post(`/customer/bookings/${a}/cancel`, { reason: 'Test' }), 204);
    expect(await book(3)).not.toBe(a); // a cancelled one does not count
    await pool.query('UPDATE bookings SET rings = false');
  });
  it('saves a provider\'s whole list of services at once', async () => {
    const app = await app_('provider', '9810000021'), other = ok(await manager.post('/admin/services', service(category, { translations: { en: { name: 'Lamp repair', shortDescription: 'Lamps', description: 'Lamps.' } } })), 201);
    const mine = async () => ok(await app.get('/provider/me')).services.map((s: any) => [s.id, s.status]);
    expect(ok(await app.put('/provider/services', { serviceIds: [work.id, other.id] }))).toMatchObject({ added: 2, waiting: 2 });
    expect(ok(await app.put('/provider/services', { serviceIds: [work.id, other.id] })).added).toBe(0);
    ok(await app.put('/provider/services', { serviceIds: [other.id] })); expect(await mine()).toEqual([[other.id, 'pending']]);
    ok(await app.put('/provider/services', { serviceIds: ['00000000-0000-4000-8000-000000000000'] })); expect(await mine()).toEqual([]); // one that is gone is left out
  });
  it('answers from the lock screen only with the right key, and tells the office when everyone says no', async () => {
    await pool.query(`UPDATE providers SET status = 'inactive' WHERE id = ANY($1)`, [people.slice(2).map((p) => p.id)]);
    await pool.query('UPDATE locations SET latitude = NULL, longitude = NULL WHERE id = $1', [near.id]);
    const id = await book(0, soon()); pushed.length = 0; await ringJobs();
    expect(calls()).toHaveLength(2);
    expect(calls()[0]!.data.distance).toBe(''); // a place without a map position has no distance
    const mine = (await one('SELECT id FROM job_offers WHERE booking_id = $1 AND provider_id = $2', [id, people[0]!.id]))!.id; // pushes go out side by side, in any order
    const [a, b] = calls().map((p) => p.data).sort((x) => (x.id === mine ? -1 : 1)), post = (o: any, path: string, body: object) => http().post(`/api/v1/provider/ringing/${o.id}${path}`).send(body);
    expect((await post(a, '', { key: b!.key })).status).toBe(404); expect((await post(a, '/answer', { key: 'x'.repeat(43), accept: true })).status).toBe(404);
    expect(ok(await post(a, '', { key: a!.key }))).toEqual({ ringing: true });
    expect((await people[1]!.app.post(`/provider/offers/${a!.id}/accept`)).status).toBe(404);
    ok(await post(a, '/answer', { key: a!.key, accept: false })); expect(ok(await post(a, '', { key: a!.key }))).toEqual({ ringing: false });
    expect((await post(a, '/answer', { key: a!.key, accept: true })).status).toBe(409);
    ok(await people[1]!.app.post(`/provider/offers/${b!.id}/decline`));
    const told = async () => (await rows(`SELECT DISTINCT title FROM notifications WHERE link = $1 AND title LIKE 'No provider%'`, [`/bookings/${id}`])).length;
    expect(await told()).toBe(0); await ringJobs(); expect(await told()).toBe(1);
    expect(ok(await root.get(`/admin/bookings/${id}`)).offers.map((o: any) => o.status)).toEqual(['declined', 'declined']);
    await pool.query(`UPDATE bookings SET rings = false WHERE id = $1`, [id]);
    await pool.query(`UPDATE providers SET status = 'active' WHERE id = ANY($1)`, [people.map((p) => p.id)]);
  });
  it('lets a provider whom the office added sign in with Google', async () => {
    await pool.query(`INSERT INTO providers (full_name, phone, email, status) VALUES ('Office added', '9820000001', 'Office@gmail.test', 'approved')`);
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048 }), was = config.GOOGLE_CLIENT_ID; keys.set('ring', pair.publicKey); config.GOOGLE_CLIENT_ID = 'test-client';
    const credential = (sub: string, email: string) => jwt.sign({ email, email_verified: true, name: 'X' }, pair.privateKey, { algorithm: 'RS256', keyid: 'ring', subject: sub, audience: 'test-client', issuer: 'https://accounts.google.com', expiresIn: '5m' });
    const go = async (sub: string, email: string) => ok(await http().post('/api/v1/auth/partner/google').send({ proof: { credential: credential(sub, email) } }));
    expect((await go('g8', 'other@gmail.test')).needsPhone).toBe(true);
    for (const _ of [1, 2]) expect(ok(await client((await go('g9', 'office@gmail.test')).accessToken).get('/provider/me'))).toMatchObject({ fullName: 'Office added', status: 'approved', phone: '9820000001' });
    expect((await http().post('/api/v1/auth/partner/google').send({ proof: { credential: credential('g10', 'office@gmail.test') } })).status).toBe(409); // a second Google account cannot take it over
    config.GOOGLE_CLIENT_ID = was;
  });
});

describe('alerts when something breaks', () => {
  it('tells the office once, counts repeats, keeps nothing private and opens again after a fix', async () => {
    const send = (message: string, o = {}) => http().post('/api/v1/public/problems').send({ source: 'customer_app', message, version: '9.9.9', ...o });
    const alerts = async () => ok(await root.get('/admin/notifications')).items.filter((n: any) => n.type === 'alert').length;
    const said = warned.length;
    for (let i = 0; i < 3; i++) expect((await send(`Cannot read row ${i}`, { detail: 'ravi@home.test 9876543210', place: '/bookings/1?token=abc' })).status).toBe(204);
    const [p] = ok(await root.get('/admin/problems')); expect(p).toMatchObject({ source: 'customer_app', times: 3, detail: '(email) (number)', place: '/bookings/1', fixedAt: null });
    expect(await alerts()).toBe(1); expect(warned.length).toBe(said + 1);
    ok(await root.post(`/admin/problems/${p.id}/fixed`)); await send('Cannot read row 7'); expect(await alerts()).toBe(2);
    expect((await support.get('/admin/problems')).status).toBe(403); expect((await send('x', { source: 'server' })).status).toBe(422);
    await Promise.all(Array.from({ length: 5 }, () => reportProblem({ source: 'server', message: 'Down' }))); expect(await alerts()).toBe(3);
    expect(clean('at f (index.android.bundle:1:1234567)', 99)).toBe('at f (index.android.bundle:1:1234567)');
  });
});
describe('storage limit', () => {
  it('refuses new records when the database is full, but still reads', async () => {
    config.DB_LIMIT_MB = 1;
    expect((await checkSpace()).full).toBe(true);
    expect((await manager.post('/admin/categories', { translations: { en: { name: 'Too much' } } })).status).toBe(507);
    expect((await manager.get('/admin/categories')).status).toBe(200);
    config.DB_LIMIT_MB = 0; await checkSpace();
  });
});
