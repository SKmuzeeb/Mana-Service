// The wallet of a customer: money for inviting friends. It pays for bookings, and goes to their bank once one of their bookings is done and paid.
import { createHmac, randomInt } from 'node:crypto';
import { config } from '../config.ts';
import { insert, one, rows, tx, update, type Db } from '../db.ts';
import { AppError, conflict, invalid } from '../errors.ts';
import { notifyTeam, tellWallet } from './activity.ts';
import { amountDue, lock, recordPayment, type Actor } from './booking.ts';
import { getSettings } from './settings.ts';

const cents = (n: number) => Math.round(n * 100) / 100, rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
export const customerBalance = async (db: Db, id: string) => cents(Number((await one('SELECT coalesce(sum(amount), 0) n FROM customer_wallet_entries WHERE customer_id = $1', [id], db))!.n));
/** Two changes to one wallet wait for each other here. */
const lockWallet = (db: Db, id: string) => one('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [id], db);
const HAD_ONE = (customer: string) => `EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = ${customer} AND b.status = 'completed' AND b.total > 0 AND b.payment_status = 'paid')`;
export const hasBooked = async (db: Db, id: string) => !!(await one(`SELECT ${HAD_ONE('$1::uuid')} yes`, [id], db))!.yes;

/** Takes what is due out of the wallet, as far as it reaches. The rest is paid as always. */
export async function payFromWallet(db: Db, bookingId: string, actor: Actor) {
  const b = await lock(db, bookingId);
  await lockWallet(db, b.customer_id);
  const due = await amountDue(db, b), have = await customerBalance(db, b.customer_id), amount = cents(Math.min(due, have));
  if (due <= 0) throw conflict('Nothing is due on this booking');
  if (amount <= 0) throw conflict('Your wallet is empty');
  await recordPayment(db, b.id, { kind: 'payment', amount, method: 'wallet', reference: '' }, actor);
  return { used: amount, left: cents(due - amount) };
}

export async function askCustomerWithdrawal(db: Db, id: string, amount: number) {
  const c = (await lockWallet(db, id))!, { customerMinWithdrawal: min } = await getSettings();
  if (c.status !== 'active') throw conflict('Your account is on hold. Please contact our office about your money.');
  if (!(await hasBooked(db, id))) throw conflict('You can withdraw after your first booking is done and paid. Until then you can use the money for a booking.');
  if (await one(`SELECT 1 FROM withdrawals WHERE customer_id = $1 AND status = 'requested'`, [id], db)) throw conflict('You already have a withdrawal waiting. You can ask again once it is paid.');
  const d = await one('SELECT bank_name, account_last4 FROM customer_payment_details WHERE customer_id = $1', [id], db);
  if (!d) throw new AppError(409, 'needs_bank', 'Add your bank account first, so that we know where to send the money');
  const have = await customerBalance(db, id);
  if (amount > have) throw invalid('amount', have > 0 ? `You can withdraw up to ${rupees(have)} now` : 'There is nothing to withdraw yet');
  if (amount < min) throw invalid('amount', `The smallest withdrawal is ${rupees(min)}`);
  const w = await insert('withdrawals', { customerId: id, amount, sentTo: `${d.bank_name} ••${d.account_last4}` }, db);
  await insert('customer_wallet_entries', { customerId: id, withdrawalId: w.id, kind: 'withdrawal', amount: -amount }, db);
  await notifyTeam('wallet.manage', { type: 'wallet', title: `${c.full_name} (customer) wants to withdraw ${rupees(amount)}`, body: 'Send the money, then mark it as paid.', link: '/wallet' }, db);
  return w;
}

/* ---------- inviting friends ---------- */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
export async function inviteCodeOf(id: string): Promise<string> {
  const now = (await one('SELECT invite_code FROM customers WHERE id = $1', [id]))!.invite_code;
  if (now) return now;
  for (;;) {
    const code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    const made = await one(`UPDATE customers SET invite_code = coalesce(invite_code, $2) WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM customers WHERE invite_code = $2) RETURNING invite_code`, [id, code]);
    if (made) return made.invite_code;
  }
}
export const inviter = (code: string, db?: Db) => one(`SELECT id, split_part(full_name, ' ', 1) first_name FROM customers WHERE invite_code = upper($1) AND status = 'active' AND user_id IS NOT NULL`, [code.trim()], db);
/** Who invited a new customer. A wrong code is said, so that they can correct it. */
export async function invitedBy(code: string | null | undefined, db: Db) {
  if (!code?.trim()) return undefined;
  const x = await inviter(code, db);
  if (!x) throw invalid('inviteCode', 'We do not know this invite code. Check it, or leave it empty.');
  return x.id as string;
}
const scrambled = (phone: string) => createHmac('sha256', config.ENCRYPTION_KEY).update(`invite:${phone}`).digest('hex');
/** Gives the money for friends who came. Each friend counts once, and so does each phone number. Runs every minute. */
export async function payInvites() {
  const { inviteReward: amount, inviteWhen, inviteMax } = await getSettings();
  if (!amount) return;
  for (const { id } of await rows(`SELECT c.id FROM customers c WHERE c.invited_by IS NOT NULL AND c.invite_done_at IS NULL AND c.phone IS NOT NULL AND c.status = 'active' AND ($1 = 'join' OR ${HAD_ONE('c.id')}) ORDER BY c.created_at LIMIT 50`, [inviteWhen])) await tx(async (db) => {
    const friend = await one('SELECT id, full_name, phone, invited_by FROM customers WHERE id = $1 AND invite_done_at IS NULL AND phone IS NOT NULL FOR UPDATE SKIP LOCKED', [id], db);
    if (!friend) return;
    const host = await lockWallet(db, friend.invited_by);
    await update('customers', id, { inviteDoneAt: new Date() }, db);
    const had = Number((await one(`SELECT count(*) n FROM customer_wallet_entries WHERE customer_id = $1 AND kind = 'invite'`, [friend.invited_by], db))!.n);
    if (host?.status !== 'active' || !host.user_id || had >= inviteMax) return;
    if (!(await one('INSERT INTO invited_phones (hash) VALUES ($1) ON CONFLICT DO NOTHING RETURNING hash', [scrambled(friend.phone)], db))) return;
    await insert('customer_wallet_entries', { customerId: host.id, kind: 'invite', amount, friendId: id, note: friend.full_name.split(' ')[0] }, db);
    await tellWallet(host.id, 'friend', { amount: rupees(amount), name: friend.full_name.split(' ')[0] }, db);
  });
}
