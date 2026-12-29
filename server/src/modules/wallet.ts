import { z } from 'zod';
import { insert, one, rows, tx, Where } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { csvList, limit, listQuery, orderBy, Page, route, text, uuid } from '../http.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { sendCsv } from '../lib/csv.ts';
import { jobName, jobNameOf, nameOf, requestLanguage, tr } from '../lib/i18n.ts';
import { getSettings } from '../lib/settings.ts';
import { askWithdrawal, balanceOf, closeWithdrawal } from '../lib/wallet.ts';

/* ---------- provider app ---------- */
const p = 'Provider app';
const amount = z.number('Enter an amount').positive('Enter an amount').max(10_000_000).multipleOf(0.01, 'Use at most two decimals');
const lines = (lang: string) => `SELECT e.id, e.kind, e.amount, e.note, e.created_at, e.booking_id, b.code booking_code, ${lang} service_name, b.total, b.provider_earning, w.status withdrawal_status, w.sent_to FROM wallet_entries e LEFT JOIN bookings b ON b.id = e.booking_id LEFT JOIN withdrawals w ON w.id = e.withdrawal_id`;
route('get', '/provider/wallet', { tag: p, summary: 'Own balance, earnings, our commission and the waiting withdrawal', auth: 'provider' }, async ({ user }) => {
  const id = user.profileId!, { minWithdrawal } = await getSettings();
  const [sums, waiting, bank, coming, last] = await Promise.all([
    one(`SELECT coalesce(sum(amount), 0) balance, coalesce(sum(amount) FILTER (WHERE kind = 'earning'), 0) earned, coalesce(sum(amount) FILTER (WHERE kind = 'earning' AND created_at >= date_trunc('month', now())), 0) earned_month,
      coalesce(sum(amount) FILTER (WHERE kind = 'earning' AND created_at >= date_trunc('day', now())), 0) earned_today, count(DISTINCT booking_id) jobs FROM wallet_entries WHERE provider_id = $1`, [id]),
    one(`SELECT id, amount, sent_to, created_at FROM withdrawals WHERE provider_id = $1 AND status = 'requested'`, [id]),
    one('SELECT bank_name, account_last4 FROM provider_payment_details WHERE provider_id = $1', [id]),
    one(`SELECT coalesce(sum(provider_earning), 0) n FROM bookings WHERE provider_id = $1 AND status IN ('provider_assigned','in_progress')`, [id]),
    one(`SELECT coalesce(sum(amount), 0) n FROM withdrawals WHERE provider_id = $1 AND status = 'paid'`, [id])]);
  const money = (await one(`SELECT coalesce(sum(b.total), 0) billed, coalesce(sum(b.total - b.provider_earning), 0) commission FROM bookings b WHERE b.provider_id = $1 AND b.status = 'completed' AND b.provider_earning IS NOT NULL`, [id]))!;
  return { ...sums, ...money, coming: coming!.n, withdrawn: last!.n, waiting: waiting ?? null, bank: bank ?? null, min_withdrawal: minWithdrawal };
});
route('get', '/provider/wallet/entries', { tag: p, summary: 'Every amount in and out of the own wallet, newest first', auth: 'provider', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ user, query: q, req }) => {
  const [data, total] = await Promise.all([rows(`${lines(jobName('$2'))} WHERE e.provider_id = $1 ORDER BY e.id DESC ${limit(q)}`, [user.profileId, await requestLanguage(req)]), one('SELECT count(*) n FROM wallet_entries WHERE provider_id = $1', [user.profileId])]);
  return new Page(data, q, total!.n);
});
route('get', '/provider/services/split', { tag: p, summary: 'What the provider receives and what Homiwell keeps, for each own service', auth: 'provider' }, async ({ user, req }) => rows(`SELECT s.id, ${tr('service', 'name', 's.id', '$2')} AS name, s.commission_type, s.commission_value, c.model, c.amount FROM provider_services ps JOIN services s ON s.id = ps.service_id AND s.deleted_at IS NULL LEFT JOIN pricing_configurations c ON c.service_id = s.id WHERE ps.provider_id = $1 ORDER BY name`, [user.profileId, await requestLanguage(req)]));
route('post', '/provider/wallet/withdrawals', { tag: p, summary: 'Ask for money from the own wallet. The office sends it by hand.', auth: 'provider', body: z.object({ amount }) }, async ({ user, body: b }) => { const w = await tx((db) => askWithdrawal(db, user.profileId!, b.amount)); return { id: w.id, amount: w.amount, status: w.status }; });
route('post', '/provider/wallet/withdrawals/:id/cancel', { tag: p, summary: 'Take back a withdrawal that is still waiting', auth: 'provider' }, async ({ user, params }) => { await tx((db) => closeWithdrawal(db, params.id!, 'cancelled', { id: user.id, providerId: user.profileId! })); });

/* ---------- office ---------- */
const tag = 'Wallet', view = ['wallet.view', 'wallet.manage'] as const, see = [...view];
route('get', '/admin/wallet/summary', { tag, summary: 'What we owe providers, what waits to be sent and what we earned', auth: 'admin', perm: see }, async () => ({
  ...(await one(`SELECT count(*) FILTER (WHERE status = 'requested') waiting, coalesce(sum(amount) FILTER (WHERE status = 'requested'), 0) waiting_amount, coalesce(sum(amount) FILTER (WHERE status = 'paid' AND decided_at >= date_trunc('month', now())), 0) paid_month FROM withdrawals`)),
  ...(await one('SELECT coalesce(sum(n) FILTER (WHERE n > 0), 0) owed, coalesce(-sum(n) FILTER (WHERE n < 0), 0) owed_to_us FROM (SELECT sum(amount) n FROM wallet_entries GROUP BY provider_id) x')),
  ...(await one(`SELECT coalesce(sum(total - provider_earning), 0) commission_month, coalesce(sum(provider_earning) FILTER (WHERE stall_id IS NULL), 0) shared_month FROM bookings WHERE status = 'completed' AND provider_earning IS NOT NULL AND payment_status = 'paid' AND completed_at >= date_trunc('month', now())`)),
}));
const wQuery = listQuery.extend({ status: csvList, providerId: uuid.optional() });
const wFrom = 'FROM withdrawals w JOIN providers p ON p.id = w.provider_id LEFT JOIN users u ON u.id = w.decided_by';
const wFilter = (q: z.infer<typeof wQuery>) => new Where().search(q.search, 'p.full_name', 'p.phone', 'w.reference').when(q.status?.length, 'w.status = ANY(?)', q.status).when(q.providerId, 'w.provider_id = ?', q.providerId);
const wSelect = `SELECT w.*, p.full_name provider_name, p.phone provider_phone, p.photo_url provider_photo, u.full_name decided_by_name ${wFrom}`;
route('get', '/admin/withdrawals', { tag, summary: 'Withdrawals, waiting ones first', auth: 'admin', perm: see, query: wQuery }, async ({ query: q }) => {
  const w = wFilter(q);
  const [data, total] = await Promise.all([rows(`${wSelect} ${w.sql} ORDER BY w.status <> 'requested', CASE WHEN w.status = 'requested' THEN w.created_at END, w.created_at DESC, w.id ${limit(q)}`, w.values), one(`SELECT count(*) n ${wFrom} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/withdrawals/export', { tag, summary: 'Export withdrawals as CSV', auth: 'admin', perm: see, query: wQuery }, async ({ query: q, res, user }) => {
  const w = wFilter(q), data = await rows(`${wSelect} ${w.sql} ORDER BY w.created_at DESC LIMIT 50000`, w.values);
  await audit(user, 'export', 'withdrawal', null, `Exported ${data.length} withdrawals`);
  sendCsv(res, 'withdrawals', [['Provider', 'provider_name'], ['Phone', 'provider_phone'], ['Amount', 'amount'], ['Sent to', 'sent_to'], ['Status', 'status'], ['Reference', 'reference'], ['Reason', 'reason'], ['Asked', 'created_at'], ['Closed', 'decided_at'], ['Closed by', 'decided_by_name']], data);
});
route('post', '/admin/withdrawals/:id/paid', { tag, summary: 'Record that the money was sent', auth: 'admin', perm: 'wallet.manage', body: z.object({ reference: text(100, 'Reference') }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return tx(async (db) => { const w = await closeWithdrawal(db, params.id!, 'paid', { id: user.id }, b); await audit(user, 'update', 'withdrawal', w.id, `Marked ₹${w.amount} as sent`, { reference: b.reference }, db); return w; }); });
route('post', '/admin/withdrawals/:id/reject', { tag, summary: 'Refuse a withdrawal. The money goes back to the wallet.', auth: 'admin', perm: 'wallet.manage', body: z.object({ reason: text(300, 'Reason') }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return tx(async (db) => { const w = await closeWithdrawal(db, params.id!, 'rejected', { id: user.id }, b); await audit(user, 'update', 'withdrawal', w.id, `Refused a withdrawal of ₹${w.amount}`, { reason: b.reason }, db); return w; }); });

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
route('post', '/admin/services/commission', { tag: 'Services', summary: 'Set what Homiwell keeps, for several services at once. New bookings use it; jobs already booked keep theirs.', auth: 'admin', perm: 'services.publish', body: z.object({ ids: z.array(uuid).min(1).max(200), type: z.enum(['percent', 'flat']), value: z.number('Enter an amount').min(0, 'Enter 0 or more').max(100_000) }).refine((b) => b.type === 'flat' || b.value <= 100, { path: ['value'], message: 'Cannot be more than 100%' }) }, ({ body: b, user, res }) => tx(async (db) => {
  res.locals.ok = true;
  const done = await rows('UPDATE services SET commission_type = $2, commission_value = $3, updated_at = now() WHERE id = ANY($1) AND deleted_at IS NULL RETURNING id', [b.ids, b.type, b.value], db);
  for (const s of done) await audit(user, 'update', 'service', s.id, `Commission set to ${b.type === 'percent' ? `${b.value}%` : `₹${b.value}`}`, undefined, db);
  return { succeeded: done.length };
}));
