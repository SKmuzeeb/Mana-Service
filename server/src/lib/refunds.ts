// Sends money back the way it came, through Cashfree. Someone in the office always asks for it; nothing is refunded by itself.
import { randomBytes } from 'node:crypto';
import { insert, one, rows, tx, type Row } from '../db.ts';
import { AppError, conflict, invalid } from '../errors.ts';
import { logger } from '../logger.ts';
import { notifyTeam, tellCustomer } from './activity.ts';
import { lock, paidSoFar, recordPayment, type Actor } from './booking.ts';
import { cashfreeOn, createRefund, getRefund, type CashfreeRefund } from './cashfree.ts';

const cents = (n: number) => Math.round(n * 100) / 100;
/** For each online payment, what has not been sent back yet. */
const left = `SELECT o.id, o.amount - coalesce((SELECT sum(r.amount) FROM refunds r WHERE r.order_id = o.id AND r.status <> 'failed'), 0) n FROM payment_orders o WHERE o.status = 'paid' AND o.booking_id = `;
export const onlineLeft = (booking: string) => `(SELECT coalesce(sum(x.n), 0) FROM (${left}${booking}) x)`;

export async function refundOnline(bookingId: string, amount: number, by: { id: string; /** May also return money for finished work. */ after: boolean }) {
  if (!cashfreeOn()) throw conflict('Online payment is not set up here');
  const ids = await tx(async (db) => {
    if ((await lock(db, bookingId)).status === 'completed' && !by.after) throw new AppError(403, 'forbidden', 'The work is finished, so only an admin can send the money back');
    const waiting = Number((await one(`SELECT coalesce(sum(amount), 0) n FROM refunds WHERE booking_id = $1 AND status = 'open'`, [bookingId], db))!.n);
    const orders = await rows(`${left}$1 ORDER BY o.created_at DESC`, [bookingId], db);
    const most = cents(Math.max(0, Math.min(await paidSoFar(db, bookingId) - waiting, orders.reduce((a, o) => a + Number(o.n), 0))));
    if (amount > most) throw invalid('amount', most > 0 ? `Up to ₹${most} can go back online` : 'Nothing is left to send back online');
    const made: string[] = [];
    for (let rest = amount, i = 0; rest > 0 && i < orders.length; i++) {
      const part = cents(Math.min(rest, Number(orders[i]!.n)));
      if (part <= 0) continue;
      made.push((await insert('refunds', { id: `R${randomBytes(12).toString('hex')}`, bookingId, orderId: orders[i]!.id, amount: part, askedBy: by.id }, db)).id);
      rest = cents(rest - part);
    }
    return made;
  });
  // Saved first, sent second: if we stop in between, checkRefunds goes on with the same id.
  for (const id of ids) await send(id);
  return rows('SELECT id, amount, status, problem FROM refunds WHERE id = ANY($1)', [ids]);
}
async function send(id: string) {
  const r = (await one('SELECT r.*, b.code FROM refunds r JOIN bookings b ON b.id = r.booking_id WHERE r.id = $1', [id]))!;
  const a = await createRefund(r.order_id, { id, amount: Number(r.amount), note: `Refund for ${r.code}` });
  if (a.ok) return apply(id, a.body);
  if (a.status === 409) { const now = await getRefund(r.order_id, id); if (now.ok) await apply(id, now.body); return; } // it was already asked
  if (a.status >= 400 && a.status < 500 && ![401, 403, 408, 429].includes(a.status)) await failed(id, a.problem); // anything else is tried again later
}
async function apply(id: string, c: CashfreeRefund) {
  if (['CANCELLED', 'REJECTED', 'FAILED'].includes(c.refund_status)) return failed(id, c.status_description || 'Cashfree did not send it');
  if (c.refund_status !== 'SUCCESS') return;
  await tx(async (db) => {
    const r = await one(`SELECT * FROM refunds WHERE id = $1 AND status = 'open' FOR UPDATE`, [id], db);
    if (!r) return;
    if (Number(c.refund_amount) !== Number(r.amount)) { logger.error({ refund: id }, 'A Cashfree refund does not match ours'); return; }
    const u = r.asked_by ? await one('SELECT id, full_name FROM users WHERE id = $1', [r.asked_by], db) : undefined, by: Actor = { id: u?.id ?? null, name: u?.full_name ?? 'Homiwell', type: u ? 'admin' : 'system' };
    const paymentId = await recordPayment(db, r.booking_id, { kind: 'refund', amount: Number(r.amount), method: 'gateway', reference: String(c.cf_refund_id) }, by);
    await db.query(`UPDATE refunds SET status = 'done', payment_id = $2, checked_at = now() WHERE id = $1`, [id, paymentId]);
    await tellCustomer((await one('SELECT id, code, customer_id FROM bookings WHERE id = $1', [r.booking_id], db)) as Row, 'refunded', { amount: `₹${Number(r.amount).toLocaleString('en-IN')}` }, db);
  });
}
const failed = (id: string, why: string) => tx(async (db) => {
  const r = await one(`UPDATE refunds SET status = 'failed', problem = $2, checked_at = now() WHERE id = $1 AND status = 'open' RETURNING *, (SELECT code FROM bookings WHERE id = booking_id) code`, [id, why.slice(0, 200)], db);
  if (r) await notifyTeam('refunds.before', { type: 'booking', title: `The refund of ₹${r.amount} for ${r.code} did not go through`, body: r.problem, link: `/bookings/${r.booking_id}` }, db);
});
/** Banks can take days, so refunds that are on their way are asked about now and then. */
export async function checkRefunds() {
  if (!cashfreeOn()) return;
  for (const r of await rows(`UPDATE refunds SET checked_at = now() WHERE id IN (SELECT id FROM refunds WHERE status = 'open' AND checked_at < now() - interval '4 minutes' ORDER BY checked_at LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING id, order_id`)) {
    const a = await getRefund(r.order_id, r.id);
    if (a.ok) await apply(r.id, a.body); else if (a.status === 404) await send(r.id); // our first request never arrived
  }
}
