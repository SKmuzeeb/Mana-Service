// The customer's own wallet, inviting friends, visits that repeat, where the helper is on the map, and counting how far people come.
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.ts';
import { insert, one, pool, rows, tx } from '../db.ts';
import { conflict, invalid, notFound } from '../errors.ts';
import { limit, listQuery, Page, route, text, uuid } from '../http.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { siteUrls } from '../lib/addresses.ts';
import { askCustomerWithdrawal, customerBalance, hasBooked, invitedBy, inviteCodeOf, inviter } from '../lib/customer-wallet.ts';
import { decrypt } from '../lib/crypto.ts';
import { jobName, jobNameOf, requestLanguage } from '../lib/i18n.ts';
import { changeRepeat, repeatsOf } from '../lib/repeats.ts';
import { getSettings } from '../lib/settings.ts';
import { closeWithdrawal } from '../lib/wallet.ts';
import { bankBody, saveCustomerBank } from './providers.ts';

const tag = 'Customer app';
const amount = z.number('Enter an amount').positive('Enter an amount').max(1_000_000).multipleOf(0.01, 'Use at most two decimals');
const few = (n: number) => rateLimit({ windowMs: 60_000, limit: n, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } });

/* ---------- own wallet ---------- */
/** Someone who signed up with Google could not type a code then, so they can for a week, until their first booking. */
const NEW = `c.invited_by IS NULL AND c.created_at > now() - interval '7 days' AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id)`;
route('get', '/customer/wallet', { tag, summary: 'Own balance, the waiting withdrawal, the invite code and what it brought', auth: 'customer' }, async ({ user }) => {
  const id = user.profileId!, { customerMinWithdrawal, inviteReward, inviteWhen, inviteMax } = await getSettings();
  const [booked, sums, friends, waiting, bank, code, sites] = await Promise.all([hasBooked(pool, id),
    one(`SELECT coalesce(sum(amount), 0) balance, coalesce(sum(amount) FILTER (WHERE kind = 'invite'), 0) earned, count(*) FILTER (WHERE kind = 'invite') paid_friends FROM customer_wallet_entries WHERE customer_id = $1`, [id]),
    one(`SELECT count(*) n, (SELECT ${NEW} FROM customers c WHERE c.id = $1) can_enter FROM customers WHERE invited_by = $1`, [id]),
    one(`SELECT id, amount, sent_to, created_at, payout_state IS NOT DISTINCT FROM 'sending' on_its_way FROM withdrawals WHERE customer_id = $1 AND status = 'requested'`, [id]),
    one('SELECT bank_name, account_last4 FROM customer_payment_details WHERE customer_id = $1', [id]), inviteCodeOf(id), siteUrls()]);
  return { balance: sums!.balance, can_withdraw: booked, min_withdrawal: customerMinWithdrawal, waiting: waiting ?? null, bank: bank ?? null,
    invite: { code, url: `${sites.customer}/join/${code}`, reward: inviteReward, when: inviteWhen, max: inviteMax, friends: friends!.n, can_enter: inviteReward > 0 && friends!.can_enter, paid_friends: sums!.paid_friends, earned: sums!.earned } };
});
const lines = (name: string) => `SELECT e.id, e.kind, e.amount, e.note, e.created_at, e.booking_id, b.code booking_code, ${name} service_name, w.status withdrawal_status, w.sent_to FROM customer_wallet_entries e LEFT JOIN bookings b ON b.id = e.booking_id LEFT JOIN withdrawals w ON w.id = e.withdrawal_id`;
route('get', '/customer/wallet/entries', { tag, summary: 'Every amount in and out of the own wallet, newest first', auth: 'customer', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ user, query: q, req }) => {
  const [data, total] = await Promise.all([rows(`${lines(jobName('$2'))} WHERE e.customer_id = $1 ORDER BY e.id DESC ${limit(q)}`, [user.profileId, await requestLanguage(req)]), one('SELECT count(*) n FROM customer_wallet_entries WHERE customer_id = $1', [user.profileId])]);
  return new Page(data, q, total!.n);
});
route('post', '/customer/wallet/withdrawals', { tag, summary: 'Ask for money from the own wallet. Possible once one booking is done and paid.', auth: 'customer', body: z.object({ amount }) }, async ({ user, body: b }) => { const w = await tx((db) => askCustomerWithdrawal(db, user.profileId!, b.amount)); return { id: w.id, amount: w.amount, status: w.status }; });
route('post', '/customer/wallet/withdrawals/:id/cancel', { tag, summary: 'Take back a withdrawal that is still waiting', auth: 'customer' }, async ({ user, params }) => { await tx((db) => closeWithdrawal(db, params.id!, 'cancelled', { id: user.id, customerId: user.profileId! })); });
route('put', '/customer/bank', { tag, summary: 'Save own bank details', auth: 'customer', body: bankBody }, async ({ user, body: b }) => { const id = user.profileId!; await tx(async (db) => {
  await db.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [id]);
  if (await one(`SELECT 1 FROM withdrawals WHERE customer_id = $1 AND status = 'requested'`, [id], db)) throw conflict('A withdrawal is waiting to be sent to your saved account. Cancel it first, then change the account.');
  await saveCustomerBank(id, b, db);
}); });
route('post', '/customer/invite', { tag, summary: 'Say who invited them, in the first week and before the first booking', auth: 'customer', use: [few(10)], body: z.object({ code: text(20, 'Invite code') }) }, ({ user, body: b, res }) => tx(async (db) => {
  res.locals.ok = true;
  const host = (await invitedBy(b.code, db))!;
  if (host === user.profileId) throw invalid('code', 'This is your own code. Send it to a friend.');
  if (await one('SELECT 1 FROM customers WHERE id = $1 AND invited_by = $2', [host, user.profileId], db)) throw invalid('code', 'You invited this person yourself');
  if (!(await one(`UPDATE customers c SET invited_by = $2 WHERE c.id = $1 AND ${NEW} RETURNING id`, [user.profileId, host], db))) throw conflict('A code can be added only in the first week, before the first booking');
  return { added: true };
}));
route('get', '/public/invite-codes/:code', { tag: 'Public catalogue', summary: 'Whose invite code this is', use: [few(20)] }, async ({ params }) => {
  const x = await inviter(params.code!);
  if (!x) throw notFound('Invite code');
  return { name: x.first_name };
});

/* ---------- visits that repeat ---------- */
route('get', '/customer/repeats', { tag, summary: 'Own visits that come again by themselves', auth: 'customer' }, async ({ user, req }) => repeatsOf(user.profileId!, await requestLanguage(req)));
for (const what of ['pause', 'resume', 'skip', 'stop'] as const) route('post', `/customer/repeats/:id/${what}`, { tag, summary: `${what[0]!.toUpperCase()}${what.slice(1)} a repeating visit. Visits already booked stay.`, auth: 'customer' }, async ({ user, params }) => { await changeRepeat(params.id!, user.profileId!, what); });

/* ---------- on the map ---------- */
route('get', '/customer/bookings/:id/live', { tag, summary: 'Where the helper is, only while they are on the way', auth: 'customer', use: [few(60)] }, async ({ user, params }) => {
  const b = await one(`SELECT b.status = 'provider_assigned' AND b.on_way_at IS NOT NULL OR b.status = 'in_progress' AND b.instant live, b.latitude, b.longitude, p.full_name, p.latitude at_lat, p.longitude at_lng, p.located_at, p.located_at > greatest(now() - interval '10 minutes', b.on_way_at - interval '2 minutes') fresh,
    km_between(p.latitude::float8, p.longitude::float8, b.latitude::float8, b.longitude::float8) km FROM bookings b LEFT JOIN providers p ON p.id = b.provider_id WHERE b.id = $1 AND b.customer_id = $2`, [params.id, user.profileId]);
  if (!b) throw notFound('Booking');
  if (!b.live) return { live: false };
  const here = b.fresh && b.at_lat != null;
  return { live: true, name: b.full_name.split(' ')[0], home: b.latitude == null ? null : { latitude: b.latitude, longitude: b.longitude }, here: here ? { latitude: b.at_lat, longitude: b.at_lng, at: b.located_at } : null,
    km: here && b.km != null ? Math.round(b.km * 10) / 10 : null, minutes: here && b.km != null ? Math.max(1, Math.ceil(b.km * 2.6)) : null };
});

/* ---------- how far people come ---------- */
route('post', '/public/steps', { tag: 'Public catalogue', summary: 'Count one step of a visit. `visitor` is a random number of the phone or browser, never a name.', use: [few(60)], body: z.object({ visitor: z.string().regex(/^[a-z0-9]{16,40}$/), step: z.enum(['open', 'service', 'book', 'time', 'booked']), serviceId: uuid.nullish(), source: z.enum(['app', 'website']) }) }, async ({ body: b, res }) => {
  res.locals.ok = true;
  await rows(`INSERT INTO visit_steps (day, visitor, step, service_id, source) SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date, $1, $2, (SELECT id FROM services WHERE id = $3), $4 ON CONFLICT DO NOTHING`, [b.visitor, b.step, b.step === 'open' ? null : b.serviceId ?? null, b.source]);
});

/* ---------- office ---------- */
const office = 'Customers';
const known = async (id: string, db?: Parameters<typeof one>[2], lock = '') => { const x = await one(`SELECT full_name, user_id FROM customers WHERE id = $1 ${lock}`, [id], db); if (!x) throw notFound('Customer'); return x; };
route('get', '/admin/customers/:id/wallet', { tag: office, summary: 'The wallet of a customer with its last lines and who they invited', auth: 'admin', perm: 'customers.view' }, async ({ params }) => {
  await known(params.id!);
  const [balance, entries, friends, host] = await Promise.all([customerBalance(pool, params.id!), rows(`${lines(jobNameOf())} WHERE e.customer_id = $1 ORDER BY e.id DESC LIMIT 100`, [params.id]), one('SELECT count(*) n FROM customers WHERE invited_by = $1', [params.id]),
    one('SELECT h.id, h.full_name AS name FROM customers c JOIN customers h ON h.id = c.invited_by WHERE c.id = $1', [params.id])]);
  return { balance, entries, friends: friends!.n, invited_by: host ?? null };
});
route('post', '/admin/customers/:id/wallet/adjust', { tag: office, summary: 'Add or take away money with a reason', auth: 'admin', perm: 'wallet.manage', body: z.object({ amount: z.number('Enter an amount').min(-100_000).max(100_000).multipleOf(0.01, 'Use at most two decimals').refine((n) => n !== 0, 'Enter an amount'), note: text(200, 'Reason') }) }, ({ params, body: b, user }) => tx(async (db) => {
  const x = await known(params.id!, db, 'FOR UPDATE');
  if (!x.user_id) throw conflict('This customer has no account of their own');
  const have = await customerBalance(db, params.id!);
  if (have + b.amount < 0) throw conflict(`Only ₹${have} is in this wallet`);
  await insert('customer_wallet_entries', { customerId: params.id, kind: 'adjustment', amount: b.amount, note: b.note, createdBy: user.id }, db);
  await audit(user, 'update', 'customer', params.id!, `${b.amount > 0 ? 'Added' : 'Took'} ₹${Math.abs(b.amount)} ${b.amount > 0 ? 'to' : 'from'} the wallet of "${x.full_name}"`, { note: b.note }, db);
  await notifyProfile('customers', params.id!, { type: 'wallet', title: `₹${Math.abs(b.amount)} ${b.amount > 0 ? 'added to' : 'taken from'} your wallet`, body: b.note, link: 'wallet' }, db);
  return { balance: await customerBalance(db, params.id!) };
}));
route('get', '/admin/customers/:id/bank', { tag: office, summary: 'Bank account of a customer, masked', auth: 'admin', perm: 'wallet.view' }, async ({ params }) => { await known(params.id!); return (await one('SELECT account_holder, bank_name, ifsc, account_last4, upi_encrypted IS NOT NULL has_upi FROM customer_payment_details WHERE customer_id = $1', [params.id])) ?? {}; });
route('post', '/admin/customers/:id/bank/reveal', { tag: office, summary: 'The full account number. Written into the audit log.', auth: 'admin', perm: 'providers.sensitive' }, async ({ params, user, res }) => {
  const x = await known(params.id!), d = await one('SELECT account_encrypted, upi_encrypted FROM customer_payment_details WHERE customer_id = $1', [params.id]);
  if (!d) throw notFound('Bank account');
  await audit(user, 'view', 'customer', params.id!, `Viewed the bank details of "${x.full_name}"`);
  res.locals.ok = true;
  return { account_number: decrypt(d.account_encrypted), upi_id: d.upi_encrypted ? decrypt(d.upi_encrypted) : null };
});
