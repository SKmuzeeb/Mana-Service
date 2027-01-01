import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { insert, one, rows, tx, Where, type Db } from '../db.ts';
import { forbidden, notFound } from '../errors.ts';
import { csvList, isoDate, limit, listQuery, optText, orderBy, Page, route, text, time, uuid } from '../http.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { assignProvider, BOOKING_STATUSES, candidates, createBooking, extrasFor, findDiscount, quote, recordPayment, rescheduleBooking, setBookingStatus, setPrice, sumUp, TRANSITIONS, type Actor, type BookingStatus } from '../lib/booking.ts';
import { cashfreeOn } from '../lib/cashfree.ts';
import { onlineLeft, refundOnline } from '../lib/refunds.ts';
import { ringSoon } from '../lib/offers.ts';
import { sendCsv } from '../lib/csv.ts';
import { answers, DELIVERY, itemsIn } from '../lib/groups.ts';
import { jobNameOf, nameOf, placeOf } from '../lib/i18n.ts';

const tag = 'Bookings';
const actorOf = (u: AuthUser): Actor => ({ id: u.id, name: u.name, type: u.type as Actor['type'] });
const query = listQuery.extend({ status: csvList, paymentStatus: z.string().optional(), providerId: uuid.optional(), customerId: uuid.optional(), serviceId: uuid.optional(), locationId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional(), kind: z.enum(['visit', 'delivery']).optional(), unassigned: z.string().optional(), stallId: uuid.optional() });
const from = 'FROM bookings b JOIN customers c ON c.id = b.customer_id LEFT JOIN providers p ON p.id = b.provider_id';
const listSelect = `SELECT b.id, b.code, b.status, b.payment_status, b.instant, b.scheduled_date, b.start_time, b.end_time, b.price, b.discount, b.total, b.created_at, b.source, b.customer_id, c.full_name customer_name, c.phone customer_phone, b.provider_id, p.full_name provider_name, p.photo_url provider_photo, b.service_id, ${jobNameOf()} service_name, (SELECT string_agg(${nameOf('service', 'i.service_id')} || ' ' || i.quantity::float8 || ' ' || i.unit, ', ' ORDER BY i.position) FROM booking_items i WHERE i.booking_id = b.id) items_text, b.quantity, b.unit, b.stall_id, (SELECT name FROM stalls WHERE id = b.stall_id) stall_name, ${DELIVERY} delivery, ${placeOf('b.location_id')} place`;
const filters = (q: z.infer<typeof query>) => new Where().search(q.search, 'b.code', 'c.full_name', 'c.phone', 'p.full_name', nameOf('service', 'b.service_id'))
  .when(q.status?.length, 'b.status = ANY(?)', q.status).when(q.paymentStatus, 'b.payment_status = ?', q.paymentStatus).when(q.providerId, 'b.provider_id = ?', q.providerId).when(q.customerId, 'b.customer_id = ?', q.customerId)
  .when(q.serviceId, 'EXISTS (SELECT 1 FROM booking_lines n WHERE n.booking_id = b.id AND n.service_id = ?)', q.serviceId).when(q.from, 'b.scheduled_date >= ?', q.from).when(q.to, 'b.scheduled_date <= ?', q.to)
  .when(q.kind, `${DELIVERY} = ?`, q.kind === 'delivery').when(q.unassigned === 'true', `b.provider_id IS NULL AND b.status NOT IN ('cancelled','rejected')`)
  .when(q.stallId, 'b.stall_id = ?', q.stallId).when(q.locationId, 'EXISTS (SELECT 1 FROM locations l WHERE l.id = b.location_id AND l.path @> ARRAY[?::uuid])', q.locationId);
const sorts = { code: 'b.code', scheduled: 'b.scheduled_date + b.start_time', createdAt: 'b.created_at', price: 'b.total', status: 'b.status', customer: 'c.full_name' };

export async function bookingDetail(id: string, db?: Db) {
  const b = await one(`SELECT b.*, ${DELIVERY} delivery, ${placeOf('b.location_id')} place, pr.name promotion_name, cp.code coupon_code,
    jsonb_build_object('id', c.id, 'full_name', c.full_name, 'phone', c.phone, 'email', c.email, 'status', c.status) customer,
    CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'photo_url', p.photo_url, 'rating_avg', p.rating_avg, 'rating_count', p.rating_count) END provider,
    jsonb_build_object('id', s.id, 'name', ${nameOf('service', 's.id')}, 'thumbnail_url', s.thumbnail_url, 'service_type', s.service_type, 'icon', k.icon, 'category_name', ${nameOf('category', 's.category_id')}, 'pricing_model', pc.model) service, (SELECT jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.phone, 'address', x.address, 'photo_url', x.photo_url) FROM stalls x WHERE x.id = b.stall_id) stall, ${itemsIn(`'en'`)} items,
    (SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.id), '[]') FROM booking_status_history h WHERE h.booking_id = b.id) history,
    (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.created_at), '[]') FROM booking_messages m WHERE m.booking_id = b.id) messages,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'stage', f.stage, 'url', f.url) ORDER BY f.created_at), '[]') FROM booking_photos f WHERE f.booking_id = b.id) photos,
    (SELECT coalesce(jsonb_agg(to_jsonb(y) ORDER BY y.created_at), '[]') FROM payments y WHERE y.booking_id = b.id) payments,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'amount', f.amount, 'status', f.status, 'problem', f.problem, 'created_at', f.created_at) ORDER BY f.created_at), '[]') FROM refunds f WHERE f.booking_id = b.id AND f.status <> 'done') refunds, ${onlineLeft('b.id')} online_left,
    (SELECT to_jsonb(r) FROM reviews r WHERE r.booking_id = b.id) review, (SELECT jsonb_build_object('number', l.number, 'token', l.token, 'mailed_at', l.mailed_at, 'mail_due', l.mail_due) FROM bills l WHERE l.booking_id = b.id) bill,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'provider_id', o.provider_id, 'name', op.full_name, 'status', o.status, 'distance_km', o.distance_km, 'created_at', o.created_at) ORDER BY o.created_at, o.distance_km), '[]') FROM job_offers o JOIN providers op ON op.id = o.provider_id WHERE o.booking_id = b.id) offers
    ${from} JOIN services s ON s.id = b.service_id JOIN service_categories k ON k.id = s.category_id LEFT JOIN pricing_configurations pc ON pc.service_id = s.id LEFT JOIN promotions pr ON pr.id = b.promotion_id LEFT JOIN coupons cp ON cp.id = b.coupon_id WHERE b.id = $1`, [id], db);
  if (!b) throw notFound('Booking');
  const { finish_code, finish_tries: _t, finish_locked_until: _l, start_code: _s, start_tries: _u, start_locked_until: _m, ...shown } = b; // the code belongs to the customer alone
  return { ...shown, online_left: cashfreeOn() ? b.online_left : 0, finish_ready: !!finish_code, next_statuses: TRANSITIONS[b.status as BookingStatus].filter((s) => s !== 'provider_assigned') };
}
/** Runs a booking action, writes the audit entry and returns the fresh booking. */
const act = (id: string, user: AuthUser, summary: string, fn: (db: Db, actor: Actor) => Promise<unknown>) => tx(async (db) => {
  await fn(db, actorOf(user));
  const b = await bookingDetail(id, db);
  await audit(user, 'update', 'booking', id, `${(b as any).code}: ${summary}`, undefined, db);
  return b;
}).then((b) => { ringSoon(); return b; });

route('get', '/admin/bookings', { tag, summary: 'List bookings', auth: 'admin', perm: 'bookings.view', query }, async ({ query: q }) => {
  const w = filters(q);
  const [data, total] = await Promise.all([rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 'b.created_at DESC, b.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/bookings/counts', { tag, summary: 'Number of bookings in each status', auth: 'admin', perm: 'bookings.view', query: z.object({ kind: z.enum(['visit', 'delivery']).optional() }) }, ({ query: q }) => one(`SELECT count(*) "all", ${BOOKING_STATUSES.map((s) => `count(*) FILTER (WHERE status = '${s}') ${s}`).join(', ')} FROM bookings b WHERE $1::text IS NULL OR ${DELIVERY} = ($1 = 'delivery')`, [q.kind ?? null]));
route('get', '/admin/bookings/export', { tag, summary: 'Export filtered bookings as CSV', auth: 'admin', perm: 'bookings.view', query }, async ({ query: q, res, user }) => {
  const w = filters(q);
  const data = await rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 'b.created_at DESC, b.id')} LIMIT 50000`, w.values);
  await audit(user, 'export', 'booking', null, `Exported ${data.length} bookings`);
  sendCsv(res, 'bookings', [['Booking', 'code'], ['Delivery', 'delivery'], ['Customer', 'customer_name'], ['Phone', 'customer_phone'], ['Service', 'service_name'], ['Quantity', 'quantity'], ['Unit', 'unit'], ['Items', 'items_text'], ['Provider', 'provider_name'], ['Date', 'scheduled_date'], ['Time', 'start_time'], ['Place', 'place'], ['Price', 'price'], ['Discount', 'discount'], ['Total', 'total'], ['Payment', 'payment_status'], ['Status', 'status'], ['Created', 'created_at']], data);
});
const create = z.object({ customerId: uuid, serviceId: uuid, scheduledDate: isoDate.nullish(), startTime: time.nullish(), hours: z.number().min(0.5).max(24).nullish(), quantity: z.number().positive().max(10_000).nullish(), answers, locationId: uuid.nullish(), address: optText(300), customerNotes: optText(1000), couponCode: z.string().trim().max(20).nullish(), price: z.number().min(0).max(10_000_000).nullish() });
route('post', '/admin/bookings', { tag, summary: 'Create a booking for a customer, for example by phone', auth: 'admin', perm: 'bookings.manage', body: create }, ({ body: b, user }) => tx(async (db) => {
  const x = await createBooking(db, b, actorOf(user));
  await audit(user, 'create', 'booking', x.id, `Created booking ${x.code}`, undefined, db);
  return bookingDetail(x.id, db);
}).then((x) => { ringSoon(); return x; }));
route('post', '/admin/bookings/quote', { tag, summary: 'Price and discount preview before booking', auth: 'admin', perm: 'bookings.manage', body: z.object({ serviceId: uuid, customerId: uuid.nullish(), hours: z.number().nullish(), quantity: z.number().positive().nullish(), couponCode: z.string().nullish(), price: z.number().min(0).nullish() }) }, ({ body: b, res }) => tx(async (db) => {
  const price = b.price ?? quote(await one('SELECT * FROM pricing_configurations WHERE service_id = $1', [b.serviceId], db), b.hours, b.quantity);
  const offer = await findDiscount(db, [{ serviceId: b.serviceId, price }], b.customerId ?? null, b.couponCode);
  res.locals.ok = true;
  const s = await one('SELECT service_type, service_kind(id) kind FROM services WHERE id = $1', [b.serviceId], db);
  return { price, discount: offer?.discount ?? 0, ...sumUp(price, offer?.discount ?? 0, await extrasFor(s ?? {})), offer: offer?.name ?? null };
}));
route('get', '/admin/bookings/:id', { tag, summary: 'Booking with timeline, messages and payments', auth: 'admin', perm: 'bookings.view' }, ({ params }) => bookingDetail(params.id!));
route('get', '/admin/bookings/:id/candidates', { tag, summary: 'Providers who could take this booking, best match first', auth: 'admin', perm: ['bookings.manage', 'bookings.assign'] }, ({ params }) => tx(async (db) => candidates(db, await bookingDetail(params.id!, db))));
route('post', '/admin/bookings/:id/status', { tag, summary: 'Move a booking to its next status. Rejecting and cancelling need the right to manage bookings.', auth: 'admin', perm: ['bookings.manage', 'bookings.assign'], body: z.object({ status: z.enum(BOOKING_STATUSES), note: optText(500) }) }, ({ params, body: b, user, res }) => { if (!user.permissions.has('bookings.manage') && !['confirmed', 'in_progress', 'completed'].includes(b.status)) throw forbidden(); res.locals.ok = true; return act(params.id!, user, `status changed to ${b.status.replaceAll('_', ' ')}`, (db, a) => setBookingStatus(db, params.id!, b.status, a, b.note)); });
route('post', '/admin/bookings/:id/assign', { tag, summary: 'Assign or change the provider. Set `override` to accept warnings.', auth: 'admin', perm: ['bookings.manage', 'bookings.assign'], body: z.object({ providerId: uuid, override: z.boolean().default(false) }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return act(params.id!, user, 'provider assigned', (db, a) => assignProvider(db, params.id!, b.providerId, a, b.override)); });
route('post', '/admin/bookings/:id/reschedule', { tag, summary: 'Move a booking to another time', auth: 'admin', perm: 'bookings.manage', body: z.object({ scheduledDate: isoDate, startTime: time, note: optText(500) }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return act(params.id!, user, `rescheduled to ${b.scheduledDate} ${b.startTime}`, (db, a) => rescheduleBooking(db, params.id!, b.scheduledDate, b.startTime, a, b.note)); });
route('post', '/admin/bookings/:id/price', { tag, summary: 'Set the quoted or final price', auth: 'admin', perm: 'bookings.manage', body: z.object({ price: z.number('Enter a price').min(0).max(10_000_000), note: optText(500) }) }, ({ params, body: b, user, res }) => { res.locals.ok = true; return act(params.id!, user, `price set to ₹${b.price}`, (db, a) => setPrice(db, params.id!, b.price, a, b.note)); });
route('post', '/admin/bookings/:id/payments', { tag, summary: 'Record a payment or refund', auth: 'admin', perm: 'payments.manage', body: z.object({ kind: z.enum(['payment', 'refund']), amount: z.number('Enter an amount').positive('Enter an amount'), method: z.enum(['cash', 'upi', 'card', 'bank_transfer']), reference: optText(100), /** The customer gave it to the provider, who still has it. */ keptByProvider: z.boolean().default(false) }).refine((b) => !b.keptByProvider || (b.kind === 'payment' && ['cash', 'upi'].includes(b.method)), { path: ['keptByProvider'], message: 'Only cash or UPI paid to the provider can stay with them' }) }, ({ params, body: b, user }) => act(params.id!, user, `${b.kind} of ₹${b.amount} recorded`, (db, a) => recordPayment(db, params.id!, b, a)));
route('post', '/admin/bookings/:id/refund', { tag, summary: 'Send money back to the customer through Cashfree, the way they paid. Managers can until the work is finished.', auth: 'admin', perm: ['refunds.before', 'refunds.after'], body: z.object({ amount: z.number('Enter an amount').positive('Enter an amount').multipleOf(0.01, 'Use at most two decimals') }) }, async ({ params, body: b, user, res }) => {
  const x = await one('SELECT code FROM bookings WHERE id = $1', [params.id]);
  if (!x) throw notFound('Booking');
  const sent = await refundOnline(params.id!, b.amount, { id: user.id, after: user.permissions.has('refunds.after') });
  await audit(user, 'update', 'booking', params.id!, `${x.code}: online refund of ₹${b.amount} asked`);
  ringSoon(); res.locals.ok = true;
  return { status: sent.some((r) => r.status === 'failed') ? 'failed' : sent.some((r) => r.status === 'open') ? 'open' : 'done', problem: sent.find((r) => r.problem)?.problem ?? '' };
});
route('post', '/admin/bookings/:id/messages', { tag, summary: 'Message the customer and provider, or add a staff-only note', auth: 'admin', perm: 'bookings.manage', body: z.object({ body: text(2000, 'Message'), isInternal: z.boolean().default(false) }) }, async ({ params, body: b, user }) => {
  const x = await one('SELECT code, customer_id, provider_id FROM bookings WHERE id = $1', [params.id]);
  if (!x) throw notFound('Booking');
  await insert('booking_messages', { bookingId: params.id, senderType: 'admin', senderName: user.name, senderId: user.id, ...b });
  if (!b.isInternal) for (const [t, id] of [['customers', x.customer_id], ['providers', x.provider_id]] as const) await notifyProfile(t, id, { type: 'message', title: `Message about ${x.code}`, body: b.body.slice(0, 140), link: params.id });
  return bookingDetail(params.id!);
});
