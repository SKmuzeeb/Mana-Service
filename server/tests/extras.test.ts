import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { one, pool, rows, tx } from '../src/db.ts';
import { dropUnpaid } from '../src/lib/booking.ts';
import { payInvites } from '../src/lib/customer-wallet.ts';
import { runPayouts } from '../src/lib/payouts.ts';
import { after, bookRepeats } from '../src/lib/repeats.ts';
import { app_, day, http, mailOf, PASSWORD, resetDatabase, service, staff, stateId, type Client } from './helpers.ts';

const ok = (r: any, status = 200) => { if (r.status !== status) throw new Error(`Expected ${status}, got ${r.status}: ${JSON.stringify(r.body)}`); return r.body.data; };
let root: Client, manager: Client, guest: Client, friend: Client, worker: Client, svc: any, place: string, guestId: string, workerId: string;
const bank = { accountHolder: 'Ravi Kumar', bankName: 'Test Bank', ifsc: 'TEST0001234', accountNumber: '123456789012', upiId: '' };
const book = async (c: Client, over = {}) => ok(await c.post('/customer/bookings', { serviceId: svc.id, scheduledDate: day(5), startTime: '10:00', locationId: place, address: '1 Temple street', latitude: 16.48, longitude: 79.43, ...over }), 201).id as string;
const put = (id: string, status: string) => pool.query(`UPDATE bookings SET status = $2, provider_id = $3, completed_at = CASE WHEN $2 = 'completed' THEN now() END WHERE id = $1`, [id, status, workerId]);
const balance = async (c: Client) => ok(await c.get('/customer/wallet')).balance;
const settings = async (x: object) => ok(await root.put('/admin/settings', { ...ok(await root.get('/admin/settings')), ...x }));
const give = (amount: number) => pool.query(`INSERT INTO customer_wallet_entries (customer_id, kind, amount, note) VALUES ($1, 'adjustment', $2, 'test')`, [guestId, amount]);

beforeAll(async () => {
  Object.assign(config, { CASHFREE_APP_ID: '', CASHFREE_SECRET_KEY: '' }); // no real payments from here
  await resetDatabase();
  root = await staff('super_admin'); manager = await staff('service_manager');
  const category = (await one(`INSERT INTO service_categories (slug, icon) VALUES ('extras', 'wrench') RETURNING id`).catch(async () => one('SELECT id FROM service_categories LIMIT 1')))!.id;
  svc = ok(await manager.post('/admin/services', service(category, { allLocations: true })), 201);
  place = (await one(`INSERT INTO locations (parent_id, type, name, latitude, longitude) VALUES ($1, 'town', 'Map town', 16.48, 79.43) RETURNING id`, [await stateId('Telangana')]))!.id;
  guest = await app_('customer', '9700000001'); guestId = ok(await guest.get('/customer/me')).id;
  worker = await app_('provider', '9700000009'); workerId = ok(await worker.get('/provider/me')).id;
  ok(await root.put(`/admin/providers/${workerId}/services`, { serviceIds: [svc.id] })); ok(await root.post(`/admin/providers/${workerId}/status`, { status: 'approved' }));
});
afterAll(() => pool.end());

describe('inviting friends and the wallet of a customer', () => {
  it('pays once for each friend, and for each phone number', async () => {
    const { invite, balance: none } = ok(await guest.get('/customer/wallet'));
    expect(none).toBe(0); expect(invite).toMatchObject({ code: expect.stringMatching(/^[A-Z2-9]{6}$/), reward: 50, friends: 0 }); expect(invite.url).toContain(`/join/${invite.code}`);
    expect(ok(await http().get(`/api/v1/public/invite-codes/${invite.code.toLowerCase()}`))).toEqual({ name: 'Test' }); expect((await http().get('/api/v1/public/invite-codes/NOPE99')).status).toBe(404);
    const wrong = await http().post('/api/v1/auth/register/customer').send({ fullName: 'X', phone: '9700000002', email: mailOf('9700000002'), password: PASSWORD, inviteCode: 'NOPE99' });
    expect(wrong.status).toBe(422); expect(wrong.body.error.fields.inviteCode).toBeTruthy();
    expect((await guest.post('/customer/invite', { code: invite.code })).status).toBe(422); // their own
    friend = await app_('customer', '9700000002');
    expect(ok(await friend.get('/customer/wallet')).invite.canEnter).toBe(true); ok(await friend.post('/customer/invite', { code: invite.code.toLowerCase() })); expect((await friend.post('/customer/invite', { code: invite.code })).status).toBe(409);
    expect((await guest.post('/customer/invite', { code: ok(await friend.get('/customer/wallet')).invite.code })).status).toBe(422); // not in a circle
    await Promise.all([payInvites(), payInvites()]); await payInvites();
    expect(ok(await guest.get('/customer/wallet'))).toMatchObject({ balance: 50, canWithdraw: false, invite: { friends: 1, paidFriends: 1, earned: 50 } });
    expect((ok(await guest.get('/customer/notifications')) as any[])[0]).toMatchObject({ title: '₹50 added to your wallet', link: 'wallet' });
    ok(await friend.post('/customer/me/delete', { password: PASSWORD, confirm: true }).then((r: any) => (r.status === 204 ? { status: 200, body: {} } : r)));
    await app_('customer', '9700000002', { inviteCode: invite.code }); await payInvites();
    expect(await balance(guest)).toBe(50);
  });
  it('waits for the first booking when the office wants that, and stops at the most friends', async () => {
    await settings({ inviteWhen: 'booking', inviteMax: 2 });
    const { invite } = ok(await guest.get('/customer/wallet'));
    friend = await app_('customer', '9700000003', { inviteCode: invite.code }); await payInvites(); expect(await balance(guest)).toBe(50);
    const id = await book(friend); await put(id, 'completed'); await pool.query(`UPDATE bookings SET payment_status = 'paid' WHERE id = $1`, [id]);
    await payInvites(); expect(await balance(guest)).toBe(100);
    await settings({ inviteWhen: 'join' });
    await app_('customer', '9700000004', { inviteCode: invite.code }); await payInvites(); expect(await balance(guest)).toBe(100);
  });
  it('pays for a booking, and comes back when it does not go ahead', async () => {
    const id = await book(guest), pay = () => guest.post(`/customer/bookings/${id}/pay/wallet`);
    expect((await pay()).status).toBe(409); // nothing is due yet
    await put(id, 'in_progress');
    expect(ok(await guest.get(`/customer/bookings/${id}`))).toMatchObject({ due: 500, wallet: 100 });
    expect((await friend.post(`/customer/bookings/${id}/pay/wallet`)).status).toBe(404);
    const two = await Promise.all([pay(), pay()]); expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(ok(await guest.get(`/customer/bookings/${id}`))).toMatchObject({ due: 400, wallet: 0, paymentStatus: 'partially_paid' });
    const other = await book(guest, { startTime: '14:00' }); await give(60);
    await pool.query('UPDATE bookings SET advance = 200, advance_waiting = true WHERE id = $1', [other]);
    expect(ok(await guest.post(`/customer/bookings/${other}/pay/wallet`))).toEqual({ used: 60, left: 140 }); expect(await balance(guest)).toBe(0);
    await tx((db) => dropUnpaid(db, other)); expect(await balance(guest)).toBe(60);
    expect((ok(await guest.get('/customer/wallet/entries')) as any[])[0]).toMatchObject({ kind: 'returned', amount: 60 });
  });
  it('sends money to the bank only after one booking is done and paid', async () => {
    const ask = (amount: number) => guest.post('/customer/wallet/withdrawals', { amount });
    expect((await ask(50)).body.error.message).toMatch(/first booking/);
    await pool.query(`UPDATE bookings SET status = 'completed', payment_status = 'paid' WHERE id = (SELECT id FROM bookings WHERE customer_id = $1 AND status = 'in_progress')`, [guestId]);
    expect((await ask(50)).body.error.code).toBe('needs_bank');
    expect((await guest.put('/customer/bank', bank)).status).toBe(204);
    expect((await ask(40)).status).toBe(422); expect((await ask(61)).status).toBe(422);
    const w = ok(await ask(50), 201); expect(await balance(guest)).toBe(10); expect((await ask(50)).status).toBe(409);
    expect(ok(await root.get('/admin/withdrawals?status=requested'))).toMatchObject([{ id: w.id, providerName: 'Test customer', customerId: guestId }]);
    expect(ok(await root.get(`/admin/customers/${guestId}/bank`))).toMatchObject({ accountLast4: '9012' }); expect(ok(await root.post(`/admin/customers/${guestId}/bank/reveal`)).accountNumber).toBe(bank.accountNumber);
    expect((await friend.post(`/customer/wallet/withdrawals/${w.id}/cancel`)).status).toBe(404);
    expect((await guest.post(`/customer/wallet/withdrawals/${w.id}/cancel`)).status).toBe(204); expect(await balance(guest)).toBe(60);
    const b = ok(await ask(60), 201); const paid = await root.post(`/admin/withdrawals/${b.id}/paid`, { reference: 'UTR1' }); expect(paid.status).toBeLessThan(300);
    expect(await balance(guest)).toBe(0);
    ok(await root.post(`/admin/customers/${guestId}/wallet/adjust`, { amount: 200, note: 'Sorry for the delay' }), 201); expect((await root.post(`/admin/customers/${guestId}/wallet/adjust`, { amount: -201, note: 'x' })).status).toBe(409);
    expect(ok(await root.get(`/admin/customers/${guestId}/wallet`))).toMatchObject({ balance: 200, friends: 4 });
  });
});

describe('withdrawals sent by Cashfree', () => {
  const real = globalThis.fetch, seen: any[] = []; let answer: (o: { method: string; id: string; amount?: number }) => any;
  beforeAll(() => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
    Object.assign(config, { CASHFREE_PAYOUT_ID: 'TEST-pay', CASHFREE_PAYOUT_SECRET: 'test', CASHFREE_PAYOUT_KEY: publicKey, CASHFREE_ENV: 'sandbox' });
    globalThis.fetch = (async (url: string, o: any) => {
      expect(url).toMatch(/^https:\/\/sandbox\.cashfree\.com\/payout\/transfers/); expect(o.headers['x-cf-signature'].length).toBeGreaterThan(300);
      const b = o.body ? JSON.parse(o.body) : null, x = { method: o.method, id: b?.transfer_id ?? new URL(url).searchParams.get('transfer_id')!, amount: b?.transfer_amount };
      seen.push({ ...x, body: b }); const r = answer(x); if (r instanceof Error) throw r; return Response.json(r.body ?? r, { status: r.status200 ?? 200 });
    }) as typeof fetch;
  });
  afterAll(() => { globalThis.fetch = real; Object.assign(config, { CASHFREE_PAYOUT_ID: '', CASHFREE_PAYOUT_SECRET: '', CASHFREE_PAYOUT_KEY: '' }); });
  const waited = () => pool.query(`UPDATE withdrawals SET payout_checked_at = now() - interval '2 minutes'`);
  it('stays off until the office switches it on', async () => {
    ok(await guest.post('/customer/wallet/withdrawals', { amount: 60 }), 201); answer = () => { throw new Error('not asked'); };
    await runPayouts(); expect(seen).toHaveLength(0);
  });
  it('sends once, keeps asking after silence, and writes it down when the bank has it', async () => {
    await settings({ autoPayouts: true, autoPayoutLimit: 100 });
    answer = () => new Error('timeout'); await Promise.all([runPayouts(), runPayouts()]);
    expect(seen).toHaveLength(1); expect(seen[0].body).toMatchObject({ transfer_amount: 60, transfer_mode: 'banktransfer', beneficiary_details: { beneficiary_name: 'Ravi Kumar', beneficiary_instrument_details: { bank_account_number: bank.accountNumber, bank_ifsc: bank.ifsc } } }); expect(seen[0].id).toMatch(/^[A-Za-z0-9_]{1,40}$/);
    const w = (await one(`SELECT * FROM withdrawals WHERE status = 'requested'`))!;
    expect((await guest.post(`/customer/wallet/withdrawals/${w.id}/cancel`)).status).toBe(409); expect((await root.post(`/admin/withdrawals/${w.id}/paid`, { reference: 'x' })).status).toBe(409); expect((await root.post(`/admin/withdrawals/${w.id}/online`)).status).toBe(409);
    answer = (x) => ({ transfer_id: x.id, status: 'SUCCESS', status_code: 'SENT_TO_BENEFICIARY' }); await waited(); await runPayouts(); expect((await one('SELECT status FROM withdrawals WHERE id = $1', [w.id]))!.status).toBe('requested');
    answer = (x) => ({ transfer_id: x.id, transfer_amount: 60, status: 'SUCCESS', status_code: 'COMPLETED', transfer_utr: 'UTR77' }); await waited(); await Promise.all([runPayouts(), runPayouts()]);
    expect(await one('SELECT status, reference FROM withdrawals WHERE id = $1', [w.id])).toEqual({ status: 'paid', reference: 'UTR77' });
    expect(seen.filter((x) => x.method === 'POST')).toHaveLength(1); expect(await balance(guest)).toBe(140);
  });
  it('leaves big and failed ones to the office, which can try again', async () => {
    const w = ok(await guest.post('/customer/wallet/withdrawals', { amount: 120 }), 201); seen.length = 0;
    await runPayouts(); expect(seen).toHaveLength(0); // above the limit
    answer = (x) => (x.method === 'POST' ? { status200: 422, body: { code: 'x', message: 'Invalid IFSC' } } : {});
    ok(await root.post(`/admin/withdrawals/${w.id}/online`)); await runPayouts(); await new Promise((r) => setTimeout(r, 300));
    expect(await one('SELECT status, payout_state, payout_problem FROM withdrawals WHERE id = $1', [w.id])).toEqual({ status: 'requested', payout_state: 'failed', payout_problem: 'Invalid IFSC' });
    await runPayouts(); expect(seen).toHaveLength(1);
    answer = (x) => ({ transfer_id: x.id, transfer_amount: 120, status: 'SUCCESS', status_code: 'COMPLETED', transfer_utr: 'UTR78' });
    ok(await root.post(`/admin/withdrawals/${w.id}/online`)); await runPayouts(); await new Promise((r) => setTimeout(r, 300)); expect(seen[1].id).not.toBe(seen[0].id);
    expect((await one('SELECT status FROM withdrawals WHERE id = $1', [w.id]))!.status).toBe('paid');
  });
  it('sends providers what is ready, without anyone asking, and not what they earned today', async () => {
    seen.length = 0; expect((await worker.put('/provider/me/bank', bank)).status).toBeLessThan(300);
    const earn = (amount: number, at: string) => pool.query(`INSERT INTO wallet_entries (provider_id, kind, amount, created_at) VALUES ($1, 'adjustment', $2, now() - $3::interval)`, [workerId, amount, at]);
    await pool.query(`DELETE FROM wallet_entries WHERE provider_id = $1`, [workerId]); await earn(90, '3 days');
    await runPayouts(); expect(seen).toHaveLength(0); // too little
    await settings({ autoPayoutLimit: 5000 }); await earn(300, '3 days');
    await runPayouts(); expect(seen).toMatchObject([{ method: 'POST', amount: 390 }].map((x) => ({ ...x }))); await runPayouts(); expect(seen).toHaveLength(1);
    await settings({ autoPayouts: false });
  });
});

describe('visits that repeat', () => {
  it('counts weeks and months, also over short months', () => {
    expect([after('2027-01-31', 'month', 31), after('2027-02-28', 'month', 31), after('2027-12-31', 'week', 31), after('2027-03-01', '2weeks', 1)]).toEqual(['2027-02-28', '2027-03-31', '2028-01-07', '2027-03-15']);
  });
  it('books the next visit a few days before, once', async () => {
    const id = await book(guest, { scheduledDate: day(2), startTime: '11:00', repeat: 'week' }), list = async () => ok(await guest.get('/customer/repeats')) as any[];
    expect(ok(await guest.get(`/customer/bookings/${id}`)).repeats).toBe('week');
    const [r] = await list(); expect(r).toMatchObject({ every: 'week', nextDate: day(9), startTime: '11:00', serviceName: 'Tap repair', booked: { id } });
    await bookRepeats(); expect((await rows('SELECT 1 FROM bookings WHERE repeat_id = $1', [r.id]))).toHaveLength(1); // too early
    await pool.query('UPDATE booking_repeats SET next_date = $2 WHERE id = $1', [r.id, day(3)]);
    await Promise.all([bookRepeats(), bookRepeats()]);
    const made = await rows('SELECT scheduled_date, start_time, advance_waiting, contact_phone, address FROM bookings WHERE repeat_id = $1 ORDER BY scheduled_date', [r.id]); expect(made).toHaveLength(2); expect(made[1]).toMatchObject({ scheduled_date: day(3), start_time: '11:00', advance_waiting: false, address: '1 Temple street' });
    expect((await list())[0].nextDate).toBe(day(10)); expect((ok(await guest.get('/customer/notifications')) as any[]).some((n) => n.title === 'Your next visit is booked')).toBe(true);
    const go = (what: string, c = guest) => c.post(`/customer/repeats/${r.id}/${what}`);
    expect((await go('skip', friend)).status).toBe(404); expect((await go('skip')).status).toBe(204); expect((await list())[0].nextDate).toBe(day(17));
    await go('pause'); await pool.query('UPDATE booking_repeats SET next_date = $2 WHERE id = $1', [r.id, day(-1)]); await bookRepeats(); expect(await rows('SELECT 1 FROM bookings WHERE repeat_id = $1', [r.id])).toHaveLength(2);
    await go('resume'); expect((await list())[0]).toMatchObject({ status: 'active', nextDate: day(6) });
    await pool.query(`UPDATE services SET status = 'archived' WHERE id = $1`, [svc.id]); await pool.query('UPDATE booking_repeats SET next_date = $2 WHERE id = $1', [r.id, day(3)]); await bookRepeats();
    expect((await list())[0].nextDate).toBe(day(10)); expect((ok(await guest.get('/customer/notifications')) as any[])[0].title).toBe('We could not book your next visit');
    await pool.query(`UPDATE services SET status = 'published' WHERE id = $1`, [svc.id]);
    await go('stop'); expect(await list()).toEqual([]); expect((await go('resume')).status).toBe(409);
  });
});

describe('the map and the count of visits', () => {
  it('shows where the helper is only while they are on the way', async () => {
    const id = await book(guest, { scheduledDate: day(6) }), live = async (c = guest) => c.get(`/customer/bookings/${id}/live`); await put(id, 'provider_assigned');
    const here = (latitude: number) => worker.put('/provider/me/position', { latitude, longitude: 79.43 }); await here(16.5);
    expect(ok(await live())).toEqual({ live: false }); expect((await live(friend)).status).toBe(404);
    await pool.query(`UPDATE bookings SET on_way_at = now() WHERE id = $1`, [id]);
    expect(ok(await live())).toMatchObject({ live: true, name: 'Test', home: { latitude: 16.48 }, here: { latitude: 16.5 }, km: 2.2, minutes: 6 });
    await pool.query(`UPDATE providers SET located_at = now() - interval '11 minutes' WHERE id = $1`, [workerId]); expect(ok(await live())).toMatchObject({ live: true, here: null, minutes: null });
    await here(16.49); await put(id, 'in_progress'); expect(ok(await live())).toEqual({ live: false });
  });
  it('counts how far people come, without knowing who they are', async () => {
    const step = (visitor: string, s: string, serviceId?: string) => http().post('/api/v1/public/steps').send({ visitor: visitor.repeat(16), step: s, serviceId, source: 'app' });
    for (const s of ['open', 'open', 'service', 'book', 'time', 'booked']) expect((await step('a', s, svc.id)).status).toBeLessThan(300);
    await step('b', 'open'); await step('b', 'service', svc.id); await step('c', 'open'); expect((await step('!', 'open')).status).toBe(422);
    const r = ok(await root.get(`/admin/reports/steps?from=${day(-1)}&to=${day(0)}`));
    expect(r.funnel.map((x: any) => [x.people, x.left])).toEqual([[3, 1], [2, 1], [1, 0], [1, 0], [1, 0]]); expect(r.rows).toMatchObject([{ name: 'Tap repair', looked: 2, started: 1, booked: 1, rate: 50 }]); expect(r.summary).toMatchObject({ visits: 3, app: 3, booked: 1 });
  });
});
