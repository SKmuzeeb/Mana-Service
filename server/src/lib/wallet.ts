// What each provider and stall has earned, been paid and can still withdraw. The office sends the money by hand; this only keeps the books.
import { insert, one, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { notifyProfile, notifyTeam, tellShop, tellWallet } from './activity.ts';
import { getSettings } from './settings.ts';

const cents = (n: number) => Math.round(n * 100) / 100;
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export const balanceOf = async (db: Db, providerId: string) => Number((await one('SELECT coalesce(sum(amount), 0) n FROM wallet_entries WHERE provider_id = $1', [providerId], db))!.n);
export const TODAY = `date_trunc('day', now())`;
/** Money can be taken out some whole days after it was earned, as the office has set. `since` is where the days that still wait begin. */
const since = (days: number) => `(${TODAY} - interval '${Math.max(0, Math.trunc(days) - 1)} days')`;
interface Purse { balance: number; available: number; later: number; laterOn: string | null; waitDays: number }
const purse = (balance: number, available: number, waitDays: number, laterOn: string | null): Purse => { const later = cents(Math.max(0, balance - available)); return { balance, available, later, laterOn: later ? laterOn : null, waitDays }; };
/** Cash kept from the same job is taken off its earning first. */
export async function providerMoney(db: Db, providerId: string) {
  const { providerWaitDays: days } = await getSettings();
  const x = (await one(`SELECT coalesce((SELECT sum(amount) FROM wallet_entries WHERE provider_id = $1), 0) balance, coalesce(sum(n), 0) held, to_char(min(at) + interval '${Math.trunc(days)} days', 'YYYY-MM-DD') later_on
    FROM (SELECT sum(amount) n, min(created_at) at FROM wallet_entries WHERE provider_id = $1 AND kind IN ('earning','cash_kept') AND created_at >= ${since(days)} GROUP BY booking_id HAVING sum(amount) > 0) t`, [providerId], db))!;
  return purse(cents(x.balance), cents(Math.max(0, x.balance - x.held)), days, x.later_on);
}
export async function stallMoney(db: Db, stallId: string) {
  const { ownerWaitDays: days } = await getSettings();
  const x = (await one(`SELECT stall_owed($1) owed, stall_earned_until($1, ${since(days)}) - (stall_earned($1) - stall_owed($1)) before, coalesce((SELECT sum(amount) FROM withdrawals WHERE stall_id = $1 AND status = 'requested'), 0) waiting,
    (SELECT to_char(min(greatest(b.completed_at, coalesce((SELECT max(created_at) FROM payments WHERE booking_id = b.id AND kind = 'payment'), b.completed_at))) + interval '${Math.trunc(days)} days', 'YYYY-MM-DD') FROM bookings b WHERE b.stall_id = $1 AND b.status = 'completed'
      AND greatest(b.completed_at, coalesce((SELECT max(created_at) FROM payments WHERE booking_id = b.id AND kind = 'payment'), b.completed_at)) >= ${since(days)}) later_on`, [stallId], db))!;
  const balance = cents(x.owed - x.waiting);
  return purse(balance, cents(Math.max(0, Math.min(balance, x.before - x.waiting))), days, x.later_on);
}
/** Too little, too much, or money that has not waited long enough. */
async function checkAmount(amount: number, m: Purse) {
  const { minWithdrawal } = await getSettings();
  if (amount > m.available) throw invalid('amount', m.available > 0 ? `You can withdraw up to ${rupees(m.available)} now` : m.later > 0 ? 'Your money is not ready to withdraw yet' : 'There is nothing to withdraw yet');
  if (amount < minWithdrawal) throw invalid('amount', `The smallest withdrawal is ${rupees(minWithdrawal)}`);
}
/** Two changes to one wallet wait for each other here. */
const lockWallet = (db: Db, providerId: string) => db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [providerId]);

/**
 * Brings the wallet in line with a finished booking: the provider's share of what the customer has really paid, less any cash they kept.
 * It adds only the difference, so it is safe to run after every payment and refund. The caller holds the lock on the booking.
 */
export async function settle(db: Db, bookingId: string) {
  const b = (await one('SELECT id, code, status, provider_id, total, provider_earning, salaried FROM bookings WHERE id = $1', [bookingId], db))!;
  if (!b.provider_id || (!b.salaried && (b.status !== 'completed' || b.provider_earning == null))) return; // finished before wallets existed
  await lockWallet(db, b.provider_id);
  const p = (await one(`SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net, coalesce(sum(amount) FILTER (WHERE kept_by_provider AND kind = 'payment'), 0) kept FROM payments WHERE booking_id = $1`, [bookingId], db))!;
  const had = (await one(`SELECT coalesce(sum(amount) FILTER (WHERE kind = 'earning'), 0) earning, coalesce(sum(amount) FILTER (WHERE kind = 'cash_kept'), 0) cash_kept FROM wallet_entries WHERE booking_id = $1`, [bookingId], db))!;
  const share = b.total > 0 ? Math.min(1, Math.max(0, p.net / b.total)) : 0;
  const more = { earning: b.salaried ? 0 : cents(b.provider_earning * share - had.earning), cash_kept: cents(-p.kept - had.cash_kept) };
  for (const kind of ['earning', 'cash_kept'] as const) if (more[kind]) await insert('wallet_entries', { providerId: b.provider_id, bookingId, kind, amount: more[kind] }, db);
  if (more.earning > 0) await notifyProfile('providers', b.provider_id, { type: 'wallet', title: `${rupees(more.earning)} added to your wallet`, body: `For ${b.code}`, link: 'wallet' }, db);
  else if (more.earning < 0) await notifyProfile('providers', b.provider_id, { type: 'wallet', title: `${rupees(-more.earning)} taken from your wallet`, body: `The customer got money back for ${b.code}`, link: 'wallet' }, db);
}

/** `quiet`: nobody in the office has to do anything, because it is sent by itself. */
export async function askWithdrawal(db: Db, providerId: string, amount: number, quiet = false) {
  await lockWallet(db, providerId);
  const p = (await one('SELECT full_name, status, kind FROM providers WHERE id = $1', [providerId], db))!;
  if (p.kind === 'goods') throw conflict('You are on a salary. Please contact our office about your money.');
  if (!['approved', 'active', 'inactive'].includes(p.status)) throw conflict('Your account is on hold. Please contact our office about your money.');
  if (await one(`SELECT 1 FROM withdrawals WHERE provider_id = $1 AND status = 'requested'`, [providerId], db)) throw conflict('You already have a withdrawal waiting. You can ask again once it is paid.');
  const d = await one('SELECT bank_name, account_last4 FROM provider_payment_details WHERE provider_id = $1', [providerId], db);
  if (!d) throw new AppError(409, 'needs_bank', 'Add your bank account first, so that we know where to send the money');
  await checkAmount(amount, await providerMoney(db, providerId));
  const w = await insert('withdrawals', { providerId, amount, sentTo: `${d.bank_name} ••${d.account_last4}` }, db);
  await insert('wallet_entries', { providerId, withdrawalId: w.id, kind: 'withdrawal', amount: -amount }, db);
  if (!quiet) await notifyTeam('wallet.manage', { type: 'wallet', title: `${p.full_name} wants to withdraw ${rupees(amount)}`, body: 'Send the money, then mark it as paid.', link: '/wallet' }, db);
  return w;
}

/** The same for the owner of a stall. The waiting amount is off the balance until the office sends it. */
export async function askStallWithdrawal(db: Db, stallId: string, ownerId: string, amount: number, quiet = false) {
  const x = (await one('SELECT name FROM stalls WHERE id = $1 FOR UPDATE', [stallId], db))!;
  if (await one(`SELECT 1 FROM withdrawals WHERE stall_id = $1 AND status = 'requested'`, [stallId], db)) throw conflict('You already have a withdrawal waiting. You can ask again once it is paid.');
  const d = await one('SELECT bank_name, account_last4 FROM owner_payment_details WHERE owner_id = $1', [ownerId], db);
  if (!d) throw new AppError(409, 'needs_bank', 'Add your bank account first, so that we know where to send the money');
  await checkAmount(amount, await stallMoney(db, stallId));
  const w = await insert('withdrawals', { stallId, amount, sentTo: `${d.bank_name} ••${d.account_last4}` }, db);
  if (!quiet) await notifyTeam('wallet.manage', { type: 'wallet', title: `${x.name} wants to withdraw ${rupees(amount)}`, body: 'Send the money, then mark it as paid.', link: '/wallet' }, db);
  return w;
}

/** Closes a waiting withdrawal once. Anything but "paid" puts the money back in the wallet. */
export async function closeWithdrawal(db: Db, id: string, to: 'paid' | 'rejected' | 'cancelled', by: { id: string | null; providerId?: string; stallId?: string; customerId?: string; /** Cashfree says so itself. */ payout?: boolean }, x: { reference?: string; reason?: string } = {}) {
  const w = await one('SELECT * FROM withdrawals WHERE id = $1 FOR UPDATE', [id], db);
  if (!w || (by.providerId && w.provider_id !== by.providerId) || (by.stallId && w.stall_id !== by.stallId) || (by.customerId && w.customer_id !== by.customerId)) throw notFound('Withdrawal');
  if (w.status !== 'requested') throw conflict(`This withdrawal is already ${w.status}`);
  if (w.payout_state === 'sending' && !by.payout) throw conflict('This money is already on its way to the bank');
  const done = (await update('withdrawals', id, { status: to, reference: x.reference, reason: x.reason, decidedBy: by.id, decidedAt: new Date() }, db))!;
  if (w.stall_id) {
    if (to === 'paid') await insert('stall_payments', { stallId: w.stall_id, withdrawalId: id, amount: w.amount, reference: x.reference ?? '', createdBy: by.id }, db);
    if (to !== 'cancelled') await tellShop(w.stall_id, to === 'paid' ? 'sent' : 'notsent', { amount: rupees(w.amount), to: w.sent_to, ref: x.reference ?? '', why: x.reason ?? '' }, db);
    return done as Row;
  }
  if (w.customer_id) {
    if (to !== 'paid') await insert('customer_wallet_entries', { customerId: w.customer_id, withdrawalId: id, kind: 'withdrawal_returned', amount: w.amount, createdBy: by.id }, db);
    if (to !== 'cancelled') await tellWallet(w.customer_id, to === 'paid' ? 'sent' : 'notsent', { amount: rupees(w.amount), to: w.sent_to, ref: x.reference ?? '', why: x.reason ?? '' }, db);
    return done as Row;
  }
  if (to !== 'paid') await insert('wallet_entries', { providerId: w.provider_id, withdrawalId: id, kind: 'withdrawal_returned', amount: w.amount, createdBy: by.id }, db);
  if (to === 'paid') await notifyProfile('providers', w.provider_id, { type: 'wallet', title: `We sent you ${rupees(w.amount)}`, body: [w.sent_to, x.reference && `Reference ${x.reference}`].filter(Boolean).join('. '), link: 'wallet' }, db);
  if (to === 'rejected') await notifyProfile('providers', w.provider_id, { type: 'wallet', title: `Your withdrawal of ${rupees(w.amount)} was not sent`, body: `${x.reason}. The money is back in your wallet.`, link: 'wallet' }, db);
  return done as Row;
}
