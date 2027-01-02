import { z } from 'zod';
import { insert, one, rows, tx, Where } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { csvList, limit, listQuery, orderBy, Page, route, text, uuid } from '../http.ts';
import type { AuthUser } from '../auth.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { decrypt } from '../lib/crypto.ts';
import { sendCsv } from '../lib/csv.ts';
import { jobName, jobNameOf, nameOf, requestLanguage, tr } from '../lib/i18n.ts';
import { getSettings } from '../lib/settings.ts';
import { bankBody, saveOwnerBank } from './providers.ts';
import { approvePayout, payoutsReady, runPayouts } from '../lib/payouts.ts';
import { askStallWithdrawal, askWithdrawal, balanceOf, closeWithdrawal, providerMoney, stallMoney, TODAY } from '../lib/wallet.ts';

/* ---------- provider app ---------- */
const p = 'Provider app';
const amount = z.number('Enter an amount').positive('Enter an amount').max(10_000_000).multipleOf(0.01, 'Use at most two decimals');
const lines = (lang: string) => `SELECT e.id, e.kind, e.amount, e.note, e.created_at, e.booking_id, b.code booking_code, ${lang} service_name, b.total, b.provider_earning, w.status withdrawal_status, w.sent_to FROM wallet_entries e LEFT JOIN bookings b ON b.id = e.booking_id LEFT JOIN withdrawals w ON w.id = e.withdrawal_id`;
route('get', '/provider/wallet', { tag: p, summary: 'Own balance, earnings, our commission and the waiting withdrawal', auth: 'provider' }, async ({ user }) => {
  const id = user.profileId!, { minWithdrawal } = await getSettings();
  const [now, sums, waiting, bank, coming, last] = await Promise.all([
    tx((db) => providerMoney(db, id)),
    one(`SELECT coalesce(sum(amount) FILTER (WHERE kind = 'earning'), 0) earned, coalesce(sum(amount) FILTER (WHERE kind = 'earning' AND created_at >= date_trunc('month', now())), 0) earned_month,
      coalesce(sum(amount) FILTER (WHERE kind = 'earning' AND created_at >= date_trunc('day', now())), 0) earned_today, count(DISTINCT booking_id) jobs FROM wallet_entries WHERE provider_id = $1`, [id]),
    one(`SELECT id, amount, sent_to, created_at FROM withdrawals WHERE provider_id = $1 AND status = 'requested'`, [id]),
    one('SELECT bank_name, account_last4 FROM provider_payment_details WHERE provider_id = $1', [id]),
    one(`SELECT coalesce(sum(provider_earning), 0) n FROM bookings WHERE provider_id = $1 AND status IN ('provider_assigned','in_progress')`, [id]),
    one(`SELECT coalesce(sum(amount), 0) n FROM withdrawals WHERE provider_id = $1 AND status = 'paid'`, [id])]);
  const money = (await one(`SELECT coalesce(sum(b.total - b.gst), 0) billed, coalesce(sum(b.total - b.gst - b.provider_earning), 0) commission FROM bookings b WHERE b.provider_id = $1 AND b.status = 'completed' AND b.provider_earning IS NOT NULL`, [id]))!;
  return { ...now, ...sums, ...money, coming: coming!.n, withdrawn: last!.n, waiting: waiting ?? null, bank: bank ?? null, min_withdrawal: minWithdrawal };
});
route('get', '/provider/wallet/entries', { tag: p, summary: 'Every amount in and out of the own wallet, newest first', auth: 'provider', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ user, query: q, req }) => {
  const [data, total] = await Promise.all([rows(`${lines(jobName('$2'))} WHERE e.provider_id = $1 ORDER BY e.id DESC ${limit(q)}`, [user.profileId, await requestLanguage(req)]), one('SELECT count(*) n FROM wallet_entries WHERE provider_id = $1', [user.profileId])]);
  return new Page(data, q, total!.n);
});
route('get', '/provider/services/split', { tag: p, summary: 'What the provider receives and what Shaan keeps, for each own service', auth: 'provider' }, async ({ user, req }) => rows(`SELECT s.id, ${tr('service', 'name', 's.id', '$2')} AS name, s.commission_type, s.commission_value, c.model, c.amount FROM provider_services ps JOIN services s ON s.id = ps.service_id AND s.deleted_at IS NULL LEFT JOIN pricing_configurations c ON c.service_id = s.id WHERE ps.provider_id = $1 ORDER BY name`, [user.profileId, await requestLanguage(req)]));
route('post', '/provider/wallet/withdrawals', { tag: p, summary: 'Ask for money from the own wallet. The office sends it by hand.', auth: 'provider', body: z.object({ amount }) }, async ({ user, body: b }) => { const w = await tx((db) => askWithdrawal(db, user.profileId!, b.amount)); return { id: w.id, amount: w.amount, status: w.status }; });
route('post', '/provider/wallet/withdrawals/:id/cancel', { tag: p, summary: 'Take back a withdrawal that is still waiting', auth: 'provider' }, async ({ user, params }) => { await tx((db) => closeWithdrawal(db, params.id!, 'cancelled', { id: user.id, providerId: user.profileId! })); });

/* ---------- StallResto ---------- */
const o = 'StallResto';
const mine = async (u: AuthUser) => { const x = await one('SELECT id FROM stalls WHERE owner_id = $1 AND deleted_at IS NULL', [u.profileId]); if (!x) throw new AppError(404, 'no_stall', 'Add your stall or restaurant first'); return x.id as string; };
route('get', '/owner/wallet', { tag: o, summary: 'What the own stall earned, what can be taken out now, and the waiting withdrawal', auth: 'owner' }, async ({ user }) => {
  const id = await mine(user), { minWithdrawal } = await getSettings();
  const [now, sums, waiting, bank, last] = await Promise.all([tx((db) => stallMoney(db, id)),
    one(`SELECT stall_earned($1) earned, coalesce(sum(b.price - b.discount), 0) billed, coalesce(sum(b.price - b.discount - b.provider_earning), 0) commission, count(*) jobs, coalesce(sum(b.provider_earning) FILTER (WHERE b.completed_at >= ${TODAY}), 0) earned_today,
      coalesce(sum(b.provider_earning) FILTER (WHERE b.completed_at >= date_trunc('month', now())), 0) earned_month, (SELECT coalesce(sum(provider_earning), 0) FROM bookings WHERE stall_id = $1 AND stall_answer = 'accepted' AND status NOT IN ('completed','cancelled','rejected')) coming FROM bookings b WHERE b.stall_id = $1 AND b.status = 'completed'`, [id]),
    one(`SELECT id, amount, sent_to, created_at FROM withdrawals WHERE stall_id = $1 AND status = 'requested'`, [id]),
    one('SELECT bank_name, account_last4 FROM owner_payment_details WHERE owner_id = $1', [user.profileId]),
    one('SELECT coalesce(sum(amount), 0) n FROM stall_payments WHERE stall_id = $1', [id])]);
  return { ...now, ...sums, withdrawn: last!.n, waiting: waiting ?? null, bank: bank ?? null, min_withdrawal: minWithdrawal };
});
/** A stall has no lines of its own: they follow from its orders, what we sent, and what waits. */
const ownLines = (lang: string) => `(SELECT b.id::text id, 'earning' kind, round(b.provider_earning * CASE WHEN b.total > 0 THEN least(1, greatest(0, p.net / b.total)) ELSE 1 END, 2) amount, '' note, b.completed_at created_at, b.id booking_id, b.code booking_code, ${lang} service_name, b.price - b.discount total, b.provider_earning, NULL withdrawal_status, NULL sent_to
    FROM bookings b CROSS JOIN LATERAL (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net FROM payments WHERE booking_id = b.id) p WHERE b.stall_id = $1 AND b.status = 'completed'
  UNION ALL SELECT y.id::text, CASE WHEN w.id IS NULL THEN 'office_paid' ELSE 'withdrawal' END, -y.amount, y.reference, y.created_at, NULL, NULL, NULL, NULL, NULL, w.status, w.sent_to FROM stall_payments y LEFT JOIN withdrawals w ON w.id = y.withdrawal_id WHERE y.stall_id = $1
  UNION ALL SELECT w.id::text, 'withdrawal', -w.amount, '', w.created_at, NULL, NULL, NULL, NULL, NULL, w.status, w.sent_to FROM withdrawals w WHERE w.stall_id = $1 AND w.status = 'requested') e WHERE e.amount <> 0`;
route('get', '/owner/wallet/entries', { tag: o, summary: 'Every amount in and out of the own wallet, newest first', auth: 'owner', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ user, query: q, req }) => {
  const id = await mine(user), from = ownLines(jobName('$2')), values = [id, await requestLanguage(req)];
  const [data, total] = await Promise.all([rows(`SELECT e.* FROM ${from} ORDER BY e.created_at DESC, e.id ${limit(q)}`, values), one(`SELECT count(*) n FROM ${from}`, values)]);
  return new Page(data, q, total!.n);
});
route('post', '/owner/wallet/withdrawals', { tag: o, summary: 'Ask for money from the own wallet. The office sends it by hand.', auth: 'owner', body: z.object({ amount }) }, async ({ user, body: b }) => { const id = await mine(user), w = await tx((db) => askStallWithdrawal(db, id, user.profileId!, b.amount)); return { id: w.id, amount: w.amount, status: w.status }; });
route('post', '/owner/wallet/withdrawals/:id/cancel', { tag: o, summary: 'Take back a withdrawal that is still waiting', auth: 'owner' }, async ({ user, params }) => { const id = await mine(user); await tx((db) => closeWithdrawal(db, params.id!, 'cancelled', { id: user.id, stallId: id })); });
route('put', '/owner/bank', { tag: o, summary: 'Save own bank details', auth: 'owner', body: bankBody }, async ({ user, body: b }) => { const id = await mine(user); await tx(async (db) => {
  await db.query('SELECT 1 FROM stalls WHERE id = $1 FOR UPDATE', [id]);
  if (await one(`SELECT 1 FROM withdrawals WHERE stall_id = $1 AND status = 'requested'`, [id], db)) throw conflict('A withdrawal is waiting to be sent to your saved account. Cancel it first, then change the account.');
  await saveOwnerBank(user.profileId!, b, db);
}); });

/* ---------- office ---------- */
route('get', '/admin/stalls/:id/bank', { tag: 'Stalls', summary: 'Where the money of a stall goes. The number stays hidden.', auth: 'admin', perm: ['wallet.view', 'wallet.manage'] }, async ({ params }) => (await one('SELECT d.account_holder, d.bank_name, d.ifsc, d.account_last4, d.upi_encrypted IS NOT NULL has_upi FROM stalls x JOIN owner_payment_details d ON d.owner_id = x.owner_id WHERE x.id = $1', [params.id])) ?? { bank_name: null });
route('post', '/admin/stalls/:id/bank/reveal', { tag: 'Stalls', summary: 'Show the full bank number of a stall. Every use is recorded in the audit log.', auth: 'admin', perm: 'providers.sensitive' }, async ({ params, user, req, res }) => {
  const r = await one('SELECT d.account_encrypted a, d.upi_encrypted u FROM stalls x JOIN owner_payment_details d ON d.owner_id = x.owner_id WHERE x.id = $1', [params.id]);
  if (!r) throw new AppError(404, 'not_found', 'Nothing has been recorded yet');
  await audit(user, 'reveal', 'stall', params.id!, 'Viewed full bank details', undefined, undefined, req.ip);
  res.locals.ok = true; res.set('Cache-Control', 'no-store');
  return { accountNumber: decrypt(r.a), upiId: r.u ? decrypt(r.u) : null };
});
const tag = 'Wallet', view = ['wallet.view', 'wallet.manage'] as const, see = [...view];
route('get', '/admin/wallet/summary', { tag, summary: 'What we owe providers, what waits to be sent and what we earned', auth: 'admin', perm: see }, async () => ({ payouts: payoutsReady(),
  ...(await one('SELECT coalesce(sum(amount), 0) in_customer_wallets, coalesce(sum(amount) FILTER (WHERE kind = \'invite\'), 0) for_friends FROM customer_wallet_entries')),
  ...(await one(`SELECT count(*) FILTER (WHERE status = 'requested') waiting, coalesce(sum(amount) FILTER (WHERE status = 'requested'), 0) waiting_amount, coalesce(sum(amount) FILTER (WHERE status = 'paid' AND decided_at >= date_trunc('month', now())), 0) paid_month FROM withdrawals`)),
  ...(await one('SELECT coalesce(sum(n) FILTER (WHERE n > 0), 0) owed, coalesce(-sum(n) FILTER (WHERE n < 0), 0) owed_to_us FROM (SELECT sum(amount) n FROM wallet_entries GROUP BY provider_id) x')),
  ...(await one(`SELECT coalesce(sum(total - gst - provider_earning), 0) commission_month, coalesce(sum(provider_earning) FILTER (WHERE stall_id IS NULL), 0) shared_month FROM bookings WHERE status = 'completed' AND provider_earning IS NOT NULL AND payment_status = 'paid' AND completed_at >= date_trunc('month', now())`)),
}));
const wQuery = listQuery.extend({ status: csvList, providerId: uuid.optional() });
const wFrom = 'FROM withdrawals w LEFT JOIN providers p ON p.id = w.provider_id LEFT JOIN stalls s ON s.id = w.stall_id LEFT JOIN customers c ON c.id = w.customer_id LEFT JOIN users u ON u.id = w.decided_by';
const wFilter = (q: z.infer<typeof wQuery>) => new Where().search(q.search, 'coalesce(p.full_name, s.name, c.full_name)', 'coalesce(p.phone, s.phone, c.phone)', 'w.reference').when(q.status?.length, 'w.status = ANY(?)', q.status).when(q.providerId, 'w.provider_id = ?', q.providerId);
const wSelect = `SELECT w.*, coalesce(p.full_name, s.name, c.full_name) provider_name, coalesce(p.phone, s.phone, c.phone) provider_phone, coalesce(p.photo_url, s.photo_url) provider_photo, u.full_name decided_by_name ${wFrom}`;
route('get', '/admin/withdrawals', { tag, summary: 'Withdrawals, waiting ones first', auth: 'admin', perm: see, query: wQuery }, async ({ query: q }) => {
  const w = wFilter(q);
  const [data, total] = await Promise.all([rows(`${wSelect} ${w.sql} ORDER BY w.status <> 'requested', CASE WHEN w.status = 'requested' THEN w.created_at END, w.created_at DESC, w.id ${limit(q)}`, w.values), one(`SELECT count(*) n ${wFrom} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/withdrawals/export', { tag, summary: 'Export withdrawals as CSV', auth: 'admin', perm: see, query: wQuery }, async ({ query: q, res, user }) => {
  const w = wFilter(q), data = await rows(`${wSelect} ${w.sql} ORDER BY w.created_at DESC LIMIT 50000`, w.values);
  await audit(user, 'export', 'withdrawal', null, `Exported ${data.length} withdrawals`);
  sendCsv(res, 'withdrawals', [['Name', 'provider_name'], ['Phone', 'provider_phone'], ['Amount', 'amount'], ['Sent to', 'sent_to'], ['Status', 'status'], ['Reference', 'reference'], ['Reason', 'reason'], ['Asked', 'created_at'], ['Closed', 'decided_at'], ['Closed by', 'decided_by_name']], data);
});
route('post', '/admin/withdrawals/:id/paid', { tag, summary: 'Record that the money was sent', auth: 'admin', perm: 'wallet.manage', body: z.object({ reference: text(100, 'Reference') }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return tx(async (db) => { const w = await closeWithdrawal(db, params.id!, 'paid', { id: user.id }, b); await audit(user, 'update', 'withdrawal', w.id, `Marked ₹${w.amount} as sent`, { reference: b.reference }, db); return w; }); });
route('post', '/admin/withdrawals/:id/reject', { tag, summary: 'Refuse a withdrawal. The money goes back to the wallet.', auth: 'admin', perm: 'wallet.manage', body: z.object({ reason: text(300, 'Reason') }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return tx(async (db) => { const w = await closeWithdrawal(db, params.id!, 'rejected', { id: user.id }, b); await audit(user, 'update', 'withdrawal', w.id, `Refused a withdrawal of ₹${w.amount}`, { reason: b.reason }, db); return w; }); });

route('post', '/admin/withdrawals/:id/online', { tag, summary: 'Send a withdrawal through Cashfree Payouts, also above the limit or after it failed', auth: 'admin', perm: 'wallet.manage' }, async ({ params, user, res }) => { res.locals.ok = true; const w = (await approvePayout(params.id!))!; await audit(user, 'update', 'withdrawal', w.id, `Sent ₹${w.amount} online`); void runPayouts().catch(() => {}); return { id: w.id }; });

route('get', '/admin/wallets', { tag, summary: 'Providers with their balance', auth: 'admin', perm: see, query: listQuery }, async ({ query: q }) => {
  const w = new Where().add(`p.kind IS DISTINCT FROM 'goods' AND EXISTS (SELECT 1 FROM wallet_entries e WHERE e.provider_id = p.id)`).search(q.search, 'p.full_name', 'p.phone');
  const [data, total] = await Promise.all([rows(`SELECT p.id, p.full_name, p.phone, p.photo_url, x.* FROM providers p CROSS JOIN LATERAL (SELECT coalesce(sum(amount), 0) balance, coalesce(sum(amount) FILTER (WHERE kind = 'earning'), 0) earned, max(created_at) last_at FROM wallet_entries e WHERE e.provider_id = p.id) x ${w.sql} ${orderBy(q.sort, { name: 'p.full_name', balance: 'balance', earned: 'earned' }, 'x.balance DESC, p.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n FROM providers p ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/wallets/:id', { tag, summary: 'One provider\'s balance and last 200 lines', auth: 'admin', perm: see }, async ({ params }) => {
  const x = await one(`SELECT p.id, p.full_name, d.bank_name, d.ifsc, d.account_holder, d.account_last4, d.upi_encrypted IS NOT NULL has_upi FROM providers p LEFT JOIN provider_payment_details d ON d.provider_id = p.id WHERE p.id = $1`, [params.id]);
  if (!x) throw notFound('Provider');
  const [balance, entries] = await Promise.all([tx((db) => balanceOf(db, params.id!)), rows(`${lines(jobNameOf())} WHERE e.provider_id = $1 ORDER BY e.id DESC LIMIT 200`, [params.id])]);
  return { ...x, balance, entries };
});
route('post', '/admin/wallets/:id/adjust', { tag, summary: 'Add or take away money with a reason, for example a bonus or cash handed in', auth: 'admin', perm: 'wallet.manage', body: z.object({ amount: z.number('Enter an amount').min(-1_000_000).max(1_000_000).multipleOf(0.01, 'Use at most two decimals').refine((n) => n !== 0, 'Enter an amount'), note: text(200, 'Reason') }) }, ({ params, body: b, user }) => tx(async (db) => {
  const x = await one('SELECT full_name, phone FROM providers WHERE id = $1 FOR UPDATE', [params.id], db);
  if (!x) throw notFound('Provider');
  if (x.phone.startsWith('deleted-')) throw conflict('This account was deleted');
  await insert('wallet_entries', { providerId: params.id, kind: 'adjustment', amount: b.amount, note: b.note, createdBy: user.id }, db);
  await audit(user, 'update', 'provider', params.id!, `${b.amount > 0 ? 'Added' : 'Took'} ₹${Math.abs(b.amount)} ${b.amount > 0 ? 'to' : 'from'} the wallet of "${x.full_name}"`, { note: b.note }, db);
  await notifyProfile('providers', params.id!, { type: 'wallet', title: `₹${Math.abs(b.amount)} ${b.amount > 0 ? 'added to' : 'taken from'} your wallet`, body: b.note, link: 'wallet' }, db);
  return { balance: await balanceOf(db, params.id!) };
}));

/* ---------- commission for several services ---------- */
route('post', '/admin/services/commission', { tag: 'Services', summary: 'Set what Shaan keeps, for several services at once. New bookings use it; jobs already booked keep theirs.', auth: 'admin', perm: 'services.publish', body: z.object({ ids: z.array(uuid).min(1).max(200), type: z.enum(['percent', 'flat']), value: z.number('Enter an amount').min(0, 'Enter 0 or more').max(100_000) }).refine((b) => b.type === 'flat' || b.value <= 100, { path: ['value'], message: 'Cannot be more than 100%' }) }, ({ body: b, user, res }) => tx(async (db) => {
  res.locals.ok = true;
  const done = await rows('UPDATE services SET commission_type = $2, commission_value = $3, updated_at = now() WHERE id = ANY($1) AND deleted_at IS NULL RETURNING id', [b.ids, b.type, b.value], db);
  for (const s of done) await audit(user, 'update', 'service', s.id, `Commission set to ${b.type === 'percent' ? `${b.value}%` : `₹${b.value}`}`, undefined, db);
  return { succeeded: done.length };
}));
