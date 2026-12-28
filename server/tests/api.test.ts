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
import { clearUnpaid } from '../src/modules/payments.ts';
import { checkSpace } from '../src/lib/space.ts';
import { message, outbox } from '../src/lib/mail.ts';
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
  it('copies a service as a draft', async () => {
    const copy = ok(await manager.post(`/admin/services/${svc.id}/duplicate`), 201);
    expect(copy).toMatchObject({ status: 'draft', slug: 'tap-repair-copy', name: 'Tap repair (copy)' });
    expect((await manager.del(`/admin/services/${copy.id}`)).status).toBe(204);
  });
  it('accepts real images only', async () => {
    const send = (buf: Buffer, name: string) => http().post('/api/v1/admin/uploads').set('Authorization', `Bearer ${manager.token}`).attach('file', buf, name);
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#287A43' } }).png().toBuffer();
    const up = ok(await send(png, 'a.png'), 201);
    expect(up.url).toMatch(/^\/uploads\/.+\.webp$/);
    expect((await http().get(up.url)).headers['content-type']).toBe('image/webp');
    expect((await send(Buffer.from('<svg onload="alert(1)"/>'), 'a.png')).status).toBe(400);
    expect((await http().post('/api/v1/admin/uploads').attach('file', png, 'a.png')).status).toBe(401);
  });
});

describe('roles', () => {
  it('keeps service managers away from money, people and security', async () => {
    for (const p of ['/admin/team', '/admin/audit', '/admin/customers', `/admin/reports/revenue?from=${day(-30)}&to=${day(0)}`]) expect((await manager.get(p)).status, p).toBe(403);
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
  it('writes a clear email from Homiwell', () => {
    const m = message('a@people.test', '012345', 10);
    expect(m.from.name).toBe('Homiwell'); expect(m.subject).toContain('012345'); expect(m.text).toContain('012345'); expect(m.html).toContain('012345');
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
    expect(r.status).toBe(200); expect(r.headers['content-type']).toBe('application/vnd.android.package-archive'); expect(r.headers['content-disposition']).toContain('homiwell.apk');
    expect(ok(await root.get('/admin/apps')).map((a: any) => [a.app, a.page.endsWith('/app'), !!a.build])).toEqual([['customer', true, true], ['provider', true, false]]);
    expect(ok(await http().get('/api/v1/public/apps/customer')).build).toMatchObject({ versionCode: 1, bytes: 7 }); // how an installed app knows that it is old
    expect((await http().get('/api/v1/admin/apps')).status).toBe(401);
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
    const second = ok(await stranger.post('/customer/bookings', book({ startTime: '10:30' })), 201);
    expect((await support.post(`/admin/bookings/${second.id}/assign`, { providerId })).status).toBe(422);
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
      orders.get(id).order_status = 'PAID';
      await Promise.all([hook(id), hook(id), stranger.post(`${at}/pay/check`)]);
      expect(ok(await hook(id)).status).toBe('paid');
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
    // Both keep a history that says who did the work, for whom, and how it was rated.
    expect(ok(await customer.get('/customer/bookings?status=completed,cancelled,rejected')).find((x: any) => x.id === booking.id)).toMatchObject({ providerName: 'Test provider', rating: 2, completedAt: expect.any(String) });
    expect(ok(await provider.get('/provider/bookings?status=completed'))[0]).toMatchObject({ customerName: 'Test customer', rating: 2 });
    expect(ok(await provider.get('/provider/reviews'))).toMatchObject([{ rating: 2, comment: 'Late', customerName: 'Test' }]);
    const events = ok(await root.get(`/admin/bookings/${booking.id}`)).history.map((h: any) => h.toStatus);
    expect(events).toEqual(['requested', 'confirmed', 'provider_assigned', 'provider_assigned', ...Array(5).fill('in_progress'), 'completed']); // starting, and four payments
  });
  it('gives one bill for a finished, paid job, and keeps what it said', async () => {
    const bill = ok(await customer.get(`/customer/bookings/${booking.id}`)).bill; expect(bill).toMatchObject({ number: 'HW-00001', token: expect.stringMatching(/^[0-9a-f]{48}$/) });
    expect(ok(await customer.get('/customer/notifications'))).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Your bill is ready', link: booking.id })]));
    const read = async (lang = 'en') => ok(await http().get(`/api/v1/public/bills/${bill.token}?lang=${lang}`)), b = await read();
    expect(b).toMatchObject({ number: 'HW-00001', code: booking.code, total: 420, paid: 440, refunded: 20, customer: { name: 'Test customer' }, provider: 'Test provider', business: { name: 'Homiwell', gstin: '' } });
    expect(JSON.stringify(b)).not.toMatch(/9\d{9}/); // nobody's phone number
    await pool.query(`UPDATE customers SET full_name = 'Somebody else' WHERE full_name = 'Test customer'`); expect((await read('te')).customer.name).toBe('Test customer');
    await pool.query(`UPDATE customers SET full_name = 'Test customer' WHERE full_name = 'Somebody else'`);
    for (const bad of ['0'.repeat(48), 'x', bill.number]) expect((await http().get(`/api/v1/public/bills/${bad}`)).status).toBe(404);
    const m = billMail('a@b.test', { ...b, customer: { name: '<b>Ravi</b>' }, business: { name: 'Homiwell' } }, 'hi', 'https://x.test'); expect(m.html).toContain(`https://x.test/bill/${bill.token}`); expect(m.html).not.toContain('<b>Ravi'); expect(m.subject).toContain('HW-00001');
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
    // Withdrawals
    const ask = (amount: number) => provider.post('/provider/wallet/withdrawals', { amount });
    expect((await ask(120)).body.error.code).toBe('needs_bank');
    const bank = { accountHolder: 'Test provider', bankName: 'Test Bank', ifsc: 'TEST0123456', accountNumber: '123456789012' };
    expect((await provider.put('/provider/me/bank', bank)).status).toBe(204);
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
    for (const p of ['/public/config', '/public/categories', '/public/home?lang=hi', '/public/locations?search=illa', `/public/services/tap-repair/slots?date=${day(2)}`, '/public/i18n/te', '/openapi.json']) { const x = await http().get(`/api/v1${p}`); expect(x.status, `${p}: ${JSON.stringify(x.body)}`).toBe(200); }
  });
  it('saves translations', async () => {
    ok(await manager.put(`/admin/translations/service/${svc.id}/hi`, { name: 'नल मरम्मत', shortDescription: 'नल', description: 'नल ठीक करना' }));
    expect(ok(await http().get('/api/v1/public/services/tap-repair').set('Accept-Language', 'hi')).name).toBe('नल मरम्मत');
    expect((await manager.put(`/admin/translations/service/${svc.id}/xx`, { name: 'x' })).status).toBe(400);
  });
  it('escapes spreadsheet formulas and keeps the audit log append-only', async () => {
    ok(await root.post('/admin/customers', { fullName: '=HYPERLINK("x")', phone: '9000000199' }), 201);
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
    expect(ok(await walk.get('/customer/me'))).toMatchObject({ phone: null }); // a new profile, not the office's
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
    const made = ok(await root.post('/admin/customers', { fullName: 'Office made', phone: '9000000712' }), 201); ok(await root.post('/admin/providers', { fullName: 'Office made', phone: '9000000712' }), 201);
    const other = { ...join, phone: '9000000712', email: 'second@people.test' };
    expect((await post('/auth/partner/register', other)).body.error.fields.phone).toMatch(/give you a password/);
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
    const made = ok(await root.post('/admin/customers', { fullName: 'Office Lady', phone: '9000000804' }), 201), c = await join('typed@mail.test');
    expect(ok(await c.patch('/customer/me', { phone: '9000000804' })).id).not.toBe(made.id);
    expect(await one(`SELECT phone FROM users WHERE email = 'typed@mail.test'`)).toEqual({ phone: null }); // their email still signs them in
    const given = ok(await root.post(`/admin/customers/${made.id}/password`)); expect(given).toMatchObject({ phone: '9000000804', email: null });
    ok(await post('/site/login', { login: given.phone, password: given.password }));
  });
  it('lets the office add and edit people by email, and moves their sign-in', async () => {
    expect((await root.post('/admin/customers', { fullName: 'Nobody' })).status).toBe(422);
    const c = ok(await root.post('/admin/customers', { fullName: 'Mail Only', email: 'only@mail.test' }), 201);
    const given = ok(await root.post(`/admin/customers/${c.id}/password`)); expect(given).toMatchObject({ phone: null, email: 'only@mail.test' });
    const s = client(ok(await post('/site/login', { login: given.email, password: given.password })).accessToken);
    expect((await root.put(`/admin/customers/${c.id}`, { fullName: 'Mail Only', email: 'typed@mail.test' })).status).toBe(422);
    ok(await root.put(`/admin/customers/${c.id}`, { fullName: 'Mail Only', email: 'moved@mail.test' })); expect((await s.get('/customer/me')).status).toBe(401);
    ok(await post('/site/login', { login: 'moved@mail.test', password: given.password }));
    expect((await root.post('/admin/customers', { fullName: 'Twice', phone: '9000000804' })).status).toBe(409);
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
  it('rings the three nearest first, then the others, and gives the job to the first who accepts', async () => {
    const id = await book(0, soon()); pushed.length = 0;
    await ringJobs();
    expect(calls().map((p) => p.userId)).toEqual([people[0]!.user, people[1]!.user, people[2]!.user]);
    expect(calls()[0]!.data).toMatchObject({ type: 'ring', service: 'ఫ్యాన్ మరమ్మతు', price: '₹400', distance: '0 km' });
    expect(JSON.stringify(calls())).not.toMatch(/Temple street|9800000001|Test customer/);
    await ringJobs(); expect(calls()).toHaveLength(3); // not yet time for the next ones
    await later(id); await ringJobs();
    expect(calls().slice(3).map((p) => p.userId)).toEqual([people[3]!.user, people[4]!.user, ...[0, 1, 2].map(() => expect.any(String))]); // the first three have not answered, so they are alerted once more
    const offers = await Promise.all(people.map((_, i) => ringing(i))); expect(offers.map((o) => o.length)).toEqual([1, 1, 1, 1, 1]);
    expect(JSON.stringify(offers)).not.toMatch(/Temple street|9800000001/);
    expect(offers.map((o) => o[0].distanceKm)).toEqual([0, 1.1, 2.2, 3.3, expect.closeTo(152, -1)]);
    // All at the same moment: exactly one wins.
    const all = await Promise.all(people.map((p, i) => p.app.post(`/provider/offers/${offers[i]![0].id}/accept`)));
    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
    const won = all.findIndex((r) => r.status === 200); pushed.length = 0;
    expect(ok(await people[won]!.app.get(`/provider/bookings/${id}`)).address).toBe('1 Temple street');
    await ringJobs();
    expect(calls().map((p) => p.data.type)).toEqual(['stop', 'stop', 'stop', 'stop']);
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
