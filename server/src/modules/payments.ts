// Customers pay for their own bookings through Cashfree. What the browser says is never trusted: every result is asked from Cashfree.
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.ts';
import { insert, one, rows, tx } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { phone, route } from '../http.ts';
import { notifyTeam, tellCustomer } from '../lib/activity.ts';
import { amountDue, lock, dropUnpaid, recordPayment, type Actor } from '../lib/booking.ts';
import { cashfreeOn, createOrder, endOrder, getOrder, getPayments, signatureValid } from '../lib/cashfree.ts';
import { payFromWallet } from '../lib/customer-wallet.ts';
import { ringSoon } from '../lib/offers.ts';
import { phoneForPaying } from '../lib/customer.ts';
import { getSettings } from '../lib/settings.ts';
import { logger } from '../logger.ts';

const c = 'Customer app', cashfree: Actor = { id: null, name: 'Cashfree', type: 'system' };
const limited = rateLimit({ windowMs: 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } });
export const payOnline = async () => cashfreeOn() && (await getSettings()).paymentsEnabled;

/** Asks Cashfree about an order and counts its money once, whoever asks and however often. */
async function settle(id: string): Promise<'open' | 'paid' | 'closed'> {
  const known = await one('SELECT status, amount FROM payment_orders WHERE id = $1', [id]);
  if (!known || known.status === 'paid') return known ? 'paid' : 'closed';
  const order = await getOrder(id);
  if (order.order_status !== 'PAID') {
    const closed = ['EXPIRED', 'TERMINATED'].includes(order.order_status);
    if (closed) await rows(`UPDATE payment_orders SET status = 'closed', updated_at = now() WHERE id = $1 AND status = 'open'`, [id]);
    return closed ? 'closed' : 'open';
  }
  const paid = (await getPayments(id)).find((p) => p.payment_status === 'SUCCESS');
  if (!paid || order.order_currency !== 'INR' || Number(order.order_amount) !== Number(known.amount)) { logger.error({ order: id }, 'A paid Cashfree order does not match ours'); return 'open'; }
  await tx(async (db) => {
    const o = (await one('SELECT * FROM payment_orders WHERE id = $1 FOR UPDATE', [id], db))!;
    if (o.status === 'paid') return;
    const paymentId = await recordPayment(db, o.booking_id, { kind: 'payment', amount: Number(o.amount), method: 'gateway', reference: String(paid.cf_payment_id) }, cashfree);
    await db.query(`UPDATE payment_orders SET status = 'paid', payment_id = $2, updated_at = now() WHERE id = $1`, [id, paymentId]);
    const b = (await one('SELECT id, code, customer_id FROM bookings WHERE id = $1', [o.booking_id], db))!;
    await tellCustomer(b, 'paid', { amount: `₹${o.amount}` }, db);
    await notifyTeam('payments.manage', { type: 'booking', title: `${b.code}: ₹${o.amount} paid online`, link: `/bookings/${b.id}` }, db);
  });
  ringSoon();
  return 'paid';
}
const settleAll = async (bookingId: string) => { for (const o of await rows(`SELECT id FROM payment_orders WHERE booking_id = $1 AND status = 'open'`, [bookingId])) await settle(o.id); };
/** Clears bookings whose advance did not come within half an hour. Cashfree is asked first, in case the money is already there. */
export async function clearUnpaid() {
  for (const b of await rows(`SELECT id FROM bookings WHERE advance_waiting AND created_at < now() - interval '30 minutes' ORDER BY created_at LIMIT 20`)) {
    if (cashfreeOn()) await settleAll(b.id);
    if (await one(`SELECT 1 FROM payment_orders WHERE booking_id = $1 AND status = 'open'`, [b.id])) continue; // still on the payment page
    await tx((db) => dropUnpaid(db, b.id));
  }
}
const own = async (id: string, customerId: string | null) => { if (!(await one('SELECT 1 FROM bookings WHERE id = $1 AND customer_id = $2', [id, customerId]))) throw notFound('Booking'); };

route('post', '/customer/bookings/:id/pay', { tag: c, summary: 'Start an online payment for what is due. Open Cashfree checkout with the session it returns.', auth: 'customer', use: [limited], body: z.object({ phone: phone.nullish() }) }, async ({ user, params, body, res }) => {
  await own(params.id!, user.profileId);
  if (!(await payOnline())) throw conflict('Online payment is not available');
  await tx((db) => phoneForPaying(user, body.phone, db));
  await settleAll(params.id!); // an earlier try may have gone through
  res.locals.ok = true;
  return tx(async (db) => {
    const b = await lock(db, params.id!), due = await amountDue(db, b);
    if (due <= 0) throw conflict('Nothing is due on this booking');
    const mode = config.CASHFREE_ENV;
    // Going back to the same order keeps two open windows from charging twice.
    const open = await one(`SELECT id, session_id FROM payment_orders WHERE booking_id = $1 AND status = 'open' AND amount = $2 AND created_at > now() - interval '20 minutes' ORDER BY created_at DESC LIMIT 1`, [b.id, due], db);
    if (open) return { order_id: open.id, session_id: open.session_id, mode, amount: due };
    const who = (await one('SELECT full_name, phone FROM customers WHERE id = $1', [b.customer_id], db))!;
    const id = `${b.code}-${randomBytes(6).toString('hex')}`, https = config.SITE_URL.startsWith('https://');
    const order = await createOrder({ id, amount: due, note: `Booking ${b.code}`, customer: { id: b.customer_id, name: who.full_name, phone: who.phone },
      returnUrl: https ? `${config.SITE_URL}/pay/done` : undefined, notifyUrl: https ? `${config.SITE_URL}/api/v1/payments/cashfree` : undefined });
    await insert('payment_orders', { id, bookingId: b.id, amount: due, sessionId: order.payment_session_id }, db);
    return { order_id: id, session_id: order.payment_session_id, mode, amount: due };
  });
});
route('post', '/customer/bookings/:id/pay/check', { tag: c, summary: 'Ask Cashfree whether the open payments of a booking went through', auth: 'customer', use: [limited] }, async ({ user, params, res }) => {
  await own(params.id!, user.profileId);
  if (cashfreeOn()) await settleAll(params.id!);
  res.locals.ok = true;
  return one('SELECT payment_status FROM bookings WHERE id = $1', [params.id]);
});
route('post', '/customer/bookings/:id/pay/wallet', { tag: c, summary: 'Pay what is due out of the own wallet, as far as it reaches', auth: 'customer', use: [limited] }, async ({ user, params, res }) => {
  const id = params.id!;
  await own(id, user.profileId);
  // An open payment page still asks for the whole amount, so it is closed first. Nobody pays the same rupee twice.
  if (cashfreeOn()) for (const o of await rows(`SELECT id FROM payment_orders WHERE booking_id = $1 AND status = 'open'`, [id])) {
    if (await settle(o.id) !== 'open') continue;
    if ((await endOrder(o.id)).order_status !== 'TERMINATED' && (await settle(o.id)) === 'open') throw conflict('A payment is still open. Please try again in a minute.');
    await rows(`UPDATE payment_orders SET status = 'closed', updated_at = now() WHERE id = $1 AND status = 'open'`, [o.id]);
  }
  const done = await tx((db) => payFromWallet(db, id, { id: user.id, name: user.name, type: 'customer' }));
  ringSoon();
  res.locals.ok = true;
  return done;
});
/** When each booking was last asked about, so that nobody's phone is flooded. */
const askedToPay = new Map<string, number>();
route('post', '/customer/bookings/:id/pay/alert', { tag: c, summary: 'Send an alert to the own phone that opens the booking to pay what is due', auth: 'customer', use: [limited] }, async ({ user, params, res }) => {
  const id = params.id!;
  await own(id, user.profileId);
  if (!(await payOnline())) throw conflict('Online payment is not available');
  await settleAll(id);
  res.locals.ok = true;
  const sent = await tx(async (db) => {
    const b = await lock(db, id), due = await amountDue(db, b);
    if (due <= 0) return { amount: 0, sent: false, why: 'Nothing is due on this booking now' };
    for (const [k, at] of askedToPay) if (Date.now() - at > 60_000) askedToPay.delete(k);
    if (askedToPay.has(id)) return { amount: due, sent: false, why: 'An alert was sent less than a minute ago' };
    if (!(await one('SELECT 1 FROM devices d JOIN sessions s ON s.id = d.session_id AND s.revoked_at IS NULL WHERE d.user_id = $1', [user.id], db))) return { amount: due, sent: false, why: 'No phone is signed in to the Shaan app. Pay on the website instead.' };
    askedToPay.set(id, Date.now());
    await tellCustomer(b, 'payask', { amount: `₹${due.toLocaleString('en-IN')}` }, db);
    return { amount: due, sent: true };
  });
  if (sent.sent) ringSoon();
  return sent;
});
// Cashfree calls this when a payment ends, so it counts even if the customer closed the page.
route('post', '/payments/cashfree', { tag: 'Payments', summary: 'Cashfree webhook. Signed by Cashfree.' }, async ({ req, res }) => {
  const raw = (req as Request & { raw?: string }).raw ?? '';
  if (!cashfreeOn() || !signatureValid(req.get('x-webhook-timestamp') ?? '', raw, req.get('x-webhook-signature') ?? '')) throw new AppError(400, 'bad_signature', 'The signature is not valid');
  res.locals.ok = true;
  const { data } = z.object({ data: z.object({ order: z.object({ order_id: z.string() }).optional() }).optional() }).parse(req.body);
  const id = data?.order?.order_id; // everything else is asked from Cashfree
  return { status: id && (await one('SELECT 1 FROM payment_orders WHERE id = $1', [id])) ? await settle(id) : 'ignored' };
});
