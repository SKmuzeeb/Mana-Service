// Booking rules shared by the admin console and the customer and provider apps.
import { insert, one, rows, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { notifyProfile, notifyTeam } from './activity.ts';
import { nameOf } from './i18n.ts';

export const BOOKING_STATUSES = ['requested', 'pending_confirmation', 'confirmed', 'provider_assigned', 'in_progress', 'completed', 'cancelled', 'rejected'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ['pending_confirmation', 'confirmed', 'rejected', 'cancelled'], pending_confirmation: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['provider_assigned', 'cancelled'], provider_assigned: ['confirmed', 'in_progress', 'cancelled'], in_progress: ['completed', 'cancelled'], completed: [], cancelled: [], rejected: [],
};
export interface Actor { id: string | null; name: string; type: 'admin' | 'customer' | 'provider' | 'system' }
const label = (s: string) => s.replaceAll('_', ' ');

export const history = (db: Db, bookingId: string, actor: Actor, event: string, from: string | null, to: string | null, note = '') =>
  insert('booking_status_history', { bookingId, event, fromStatus: from, toStatus: to, note, actorId: actor.id, actorName: actor.name, actorType: actor.type }, db);
export async function lock(db: Db, id: string) {
  const b = await one('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id], db);
  if (!b) throw notFound('Booking');
  return b;
}

/* ---------- discounts ---------- */
const eligible = `p.is_active AND current_date BETWEEN p.starts_at AND p.ends_at AND p.discount_value IS NOT NULL AND (p.all_services OR EXISTS (SELECT 1 FROM promotion_services ps WHERE ps.promotion_id = p.id AND ps.service_id = $1))`;
const amountOff = (p: Row, price: number) => {
  const raw = p.discount_type === 'percent' ? (price * p.discount_value) / 100 : p.discount_value;
  return Math.round(Math.min(raw, p.max_discount ?? Infinity, price) * 100) / 100;
};
/** A coupon, when given, is used alone. Otherwise the best running offer applies. Offers never stack. */
export async function findDiscount(db: Db, serviceId: string, customerId: string | null, price: number | null, code?: string | null, ignoreBooking?: string) {
  if (code) {
    const c = await one(`SELECT c.id coupon_id, c.usage_limit, c.per_customer_limit, p.*, ${eligible} AS eligible FROM coupons c JOIN promotions p ON p.id = c.promotion_id WHERE c.code = $2 FOR UPDATE OF c`, [serviceId, code.trim().toUpperCase()], db);
    if (!c) throw invalid('couponCode', 'That coupon code does not exist');
    if (!c.eligible) throw invalid('couponCode', 'That coupon is not valid for this service right now');
    const used = await one(`SELECT count(*) n, count(*) FILTER (WHERE customer_id = $2) mine FROM bookings WHERE coupon_id = $1 AND status NOT IN ('cancelled','rejected') AND id IS DISTINCT FROM $3::uuid`, [c.coupon_id, customerId, ignoreBooking ?? null], db);
    if (c.usage_limit && used!.n >= c.usage_limit) throw invalid('couponCode', 'That coupon has been fully used');
    if (c.per_customer_limit && used!.mine >= c.per_customer_limit) throw invalid('couponCode', 'That coupon has already been used on this account');
    if (price != null && price < c.min_order) throw invalid('couponCode', `That coupon needs a minimum price of ₹${c.min_order}`);
    return { promotionId: c.id as string, couponId: c.coupon_id as string, name: c.name as string, discount: price == null ? 0 : amountOff(c, price) };
  }
  if (!price) return null;
  const offers = await rows(`SELECT p.* FROM promotions p WHERE ${eligible} AND p.type IN ('campaign','service_offer') AND p.min_order <= $2`, [serviceId, price], db);
  const best = offers.map((p) => ({ p, off: amountOff(p, price) })).sort((a, b) => b.off - a.off)[0];
  return best ? { promotionId: best.p.id as string, couponId: null, name: best.p.name as string, discount: best.off } : null;
}
export function quote(p: Row | null | undefined, hours?: number | null): number | null {
  if (!p || p.model === 'quote') return null;
  if (p.model === 'free') return 0;
  if (p.model === 'hourly') return Math.round(p.amount * Math.max(hours ?? 0, p.minimum_hours ?? 1) * 100) / 100;
  return p.amount;
}

/* ---------- time ---------- */
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => { const x = Math.min(m, 1439); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
/** All bookings happen in India, which has one time zone and no daylight saving. */
export const startsAt = (date: string, t: string) => new Date(`${date}T${t}:00+05:30`);
export const hoursUntil = (date: string, t: string) => (startsAt(date, t).getTime() - Date.now()) / 36e5;
export const endTime = (start: string, s: Row, hours?: number | null) => clock(minutes(start) + (hours ? hours * 60 : s.duration_minutes ?? 60));
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Bookable windows for one service on one date. */
export async function openSlots(service: Row, date: string, db?: Db) {
  const days = hoursUntil(date, '00:00') / 24;
  if (days > service.max_advance_days || days < -1) return [];
  const list = await rows('SELECT start_time, end_time FROM service_availability WHERE service_id = $1 AND weekday = $2 ORDER BY start_time', [service.id, weekday(date)], db);
  return list.filter((s) => hoursUntil(date, s.end_time) > service.min_advance_hours);
}
/** What the customer may still do themselves, using the same rules that cancelling and rescheduling enforce. */
export function customerOptions(b: Row, s: Row) {
  const left = hoursUntil(b.scheduled_date, b.start_time), waiting = ['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status);
  const canCancel = waiting && s.cancellation_allowed;
  return {
    can_cancel: canCancel, cancel_fee: canCancel && ['confirmed', 'provider_assigned'].includes(b.status) && left < s.cancellation_window_hours ? Math.round((b.total ?? 0) * s.cancellation_fee_percent) / 100 : 0,
    can_reschedule: waiting && s.reschedule_allowed && b.reschedule_count < s.max_reschedules && left >= s.reschedule_window_hours,
  };
}
async function checkTime(service: Row, date: string, start: string, actor: Actor, db: Db) {
  if (hoursUntil(date, start) < 0) throw invalid('scheduledDate', 'Choose a time in the future');
  if (actor.type === 'admin') return; // staff may agree a time outside the published slots by phone
  if (hoursUntil(date, start) < service.min_advance_hours) throw invalid('startTime', `Book at least ${service.min_advance_hours} hours ahead`);
  if (!(await openSlots(service, date, db)).some((s) => start >= s.start_time && start < s.end_time)) throw invalid('startTime', 'This service is not available at that time');
}
async function busy(db: Db, providerId: string, date: string, start: string, end: string, ignore: string) {
  return one(`SELECT code FROM bookings WHERE provider_id = $1 AND scheduled_date = $2 AND status IN ('provider_assigned','in_progress') AND start_time < $4 AND end_time > $3 AND id <> $5 LIMIT 1`, [providerId, date, start, end, ignore], db);
}

/* ---------- actions ---------- */
export interface NewBooking { customerId: string; serviceId: string; scheduledDate: string; startTime: string; hours?: number | null; locationId?: string | null; address?: string; customerNotes?: string; couponCode?: string | null; price?: number | null }
export async function createBooking(db: Db, n: NewBooking, actor: Actor) {
  const s = await one(`SELECT s.*, to_jsonb(p) pricing, ${nameOf('service', 's.id')} AS name FROM services s LEFT JOIN pricing_configurations p ON p.service_id = s.id WHERE s.id = $1 AND s.deleted_at IS NULL AND s.status = 'published'`, [n.serviceId], db);
  if (!s) throw invalid('serviceId', 'This service is not available for booking');
  if (actor.type === 'customer' && !s.online_booking) throw invalid('serviceId', 'This service cannot be booked online. Please contact us');
  const c = await one('SELECT * FROM customers WHERE id = $1', [n.customerId], db);
  if (!c) throw invalid('customerId', 'Choose a customer');
  if (c.status !== 'active') throw invalid('customerId', 'This customer account is not active');
  await checkTime(s, n.scheduledDate, n.startTime, actor, db);
  if (s.service_type === 'home') {
    if (!n.locationId) throw invalid('locationId', 'Choose the service location');
    if (!n.address) throw invalid('address', 'Enter the address for the visit');
  }
  if (n.locationId) {
    const l = await one(`SELECT NOT EXISTS (SELECT 1 FROM locations up WHERE up.id = ANY(l.path) AND NOT up.is_active) live, $2 OR EXISTS (SELECT 1 FROM service_locations sl WHERE sl.service_id = $3 AND sl.location_id = ANY(l.path)) covered FROM locations l WHERE l.id = $1`, [n.locationId, s.all_locations, s.id], db);
    if (!l?.live) throw invalid('locationId', 'Seva Connect does not operate in this location yet');
    if (!l.covered) throw invalid('locationId', 'This service is not offered in this location');
  }
  const price = actor.type === 'admin' && n.price != null ? n.price : quote(s.pricing, n.hours);
  const offer = await findDiscount(db, s.id, c.id, price, n.couponCode);
  const status: BookingStatus = s.confirmation_type === 'instant' || actor.type === 'admin' ? 'confirmed' : 'requested';
  const b = await insert('bookings', {
    customerId: c.id, serviceId: s.id, source: actor.type === 'admin' ? 'admin' : 'app', scheduledDate: n.scheduledDate, startTime: n.startTime, endTime: endTime(n.startTime, s, n.hours), hours: n.hours ?? null,
    locationId: n.locationId ?? null, address: n.address ?? '', customerNotes: n.customerNotes ?? '', price, discount: offer?.discount ?? 0, promotionId: offer?.promotionId ?? null, couponId: offer?.couponId ?? null, status,
  }, db);
  await history(db, b.id, actor, 'created', null, status, offer?.discount ? `${offer.name}: ₹${offer.discount} off` : '');
  await notifyTeam('bookings.manage', { type: 'booking', title: `New booking ${b.code}`, body: `${c.full_name} booked ${s.name}`, link: `/bookings/${b.id}` }, db, actor.type === 'admin' ? actor.id! : undefined);
  return b;
}

export async function setBookingStatus(db: Db, id: string, to: BookingStatus, actor: Actor, note = '') {
  const b = await lock(db, id);
  const from = b.status as BookingStatus;
  if (!TRANSITIONS[from].includes(to)) throw conflict(`A booking that is ${label(from)} cannot become ${label(to)}`);
  if (to === 'provider_assigned') throw conflict('Assign a provider to move this booking forward');
  if (to === 'completed' && b.price == null) throw conflict('Set the final price before completing this booking');
  if (to === 'cancelled') return cancelBooking(db, b, actor, note);
  if (to === 'rejected' && !note) throw invalid('note', 'Give a reason. The customer will see it.');
  await update('bookings', id, { status: to, providerId: to === 'confirmed' ? null : undefined, completedAt: to === 'completed' ? new Date() : undefined, cancelReason: to === 'rejected' ? note : undefined }, db);
  await history(db, id, actor, 'status_changed', from, to, note);
  await notifyProfile('customers', b.customer_id, { type: 'booking', title: `Booking ${b.code} is ${label(to)}`, body: note, link: id }, db);
  if (from === 'provider_assigned' && to === 'confirmed') await notifyProfile('providers', b.provider_id, { type: 'booking', title: `You are no longer assigned to ${b.code}`, link: id }, db);
}

async function cancelBooking(db: Db, b: Row, actor: Actor, reason: string) {
  if (!reason) throw invalid('note', 'Give a reason for cancelling');
  const s = (await one('SELECT * FROM services WHERE id = $1', [b.service_id], db))!;
  let fee = 0;
  if (actor.type === 'customer') {
    if (b.status === 'in_progress') throw conflict('Work has started, so this booking can no longer be cancelled in the app');
    if (!s.cancellation_allowed) throw conflict('This service cannot be cancelled in the app. Please contact support');
    if (['confirmed', 'provider_assigned'].includes(b.status) && hoursUntil(b.scheduled_date, b.start_time) < s.cancellation_window_hours) fee = Math.round((b.total ?? 0) * s.cancellation_fee_percent) / 100;
  }
  await update('bookings', b.id, { status: 'cancelled', cancelReason: reason, cancelledBy: actor.type === 'system' ? 'admin' : actor.type, cancellationFee: fee }, db);
  await history(db, b.id, actor, 'status_changed', b.status, 'cancelled', reason + (fee ? ` (late cancellation fee ₹${fee})` : ''));
  const n = { type: 'booking', title: `Booking ${b.code} was cancelled`, body: reason, link: b.id };
  if (actor.type !== 'customer') await notifyProfile('customers', b.customer_id, n, db);
  if (actor.type !== 'provider') await notifyProfile('providers', b.provider_id, n, db);
  if (actor.type !== 'admin') await notifyTeam('bookings.manage', { ...n, link: `/bookings/${b.id}` }, db);
}

/** Providers who could take a booking, best first, with the reasons any of them cannot. */
export async function candidates(db: Db, b: Row, providerId?: string) {
  const list = await rows(`SELECT p.id, p.full_name, p.phone, p.photo_url, p.status, p.rating_avg, p.rating_count, p.experience_years,
      ps.status = 'approved' AS offers,
      s.min_provider_rating IS NULL OR p.rating_count = 0 OR p.rating_avg >= s.min_provider_rating AS rated,
      l.id IS NULL OR EXISTS (SELECT 1 FROM provider_areas pa WHERE pa.provider_id = p.id AND pa.location_id = ANY(l.path)) AS covers,
      NOT EXISTS (SELECT 1 FROM provider_availability a WHERE a.provider_id = p.id) OR EXISTS (SELECT 1 FROM provider_availability a WHERE a.provider_id = p.id AND a.weekday = $2 AND $3::time >= a.start_time AND $3::time < a.end_time) AS works,
      NOT EXISTS (SELECT 1 FROM bookings o WHERE o.provider_id = p.id AND o.scheduled_date = $4 AND o.status IN ('provider_assigned','in_progress') AND o.start_time < $5 AND o.end_time > $3 AND o.id <> $1) AS free,
      (SELECT count(*) FROM bookings o WHERE o.provider_id = p.id AND o.status = 'completed') completed
    FROM bookings b JOIN services s ON s.id = b.service_id LEFT JOIN locations l ON l.id = b.location_id CROSS JOIN providers p LEFT JOIN provider_services ps ON ps.provider_id = p.id AND ps.service_id = b.service_id
    WHERE b.id = $1 AND p.status IN ('approved','active') AND ($6::uuid IS NULL AND ps.provider_id IS NOT NULL OR p.id = $6)
    ORDER BY p.rating_avg DESC, p.full_name`, [b.id, weekday(b.scheduled_date), b.start_time, b.scheduled_date, b.end_time, providerId ?? null], db);
  return list.map(({ offers, rated, covers, works, free, ...p }) => ({
    ...p,
    blockers: [!offers && 'Not approved for this service', !free && 'Already booked at this time'].filter(Boolean) as string[],
    warnings: [!covers && 'Outside their service area', !works && 'Outside their working hours', !rated && 'Below the minimum rating'].filter(Boolean) as string[],
  } as Row & { blockers: string[]; warnings: string[] })).sort((a, b2) => a.blockers.length - b2.blockers.length || a.warnings.length - b2.warnings.length);
}
export async function assignProvider(db: Db, id: string, providerId: string, actor: Actor, override: boolean) {
  const b = await lock(db, id);
  if (!['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status)) throw conflict(`A provider cannot be assigned while the booking is ${label(b.status)}`);
  if (b.provider_id === providerId) throw conflict('This provider is already assigned');
  await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [providerId]); // two staff cannot double-book one provider
  const [p] = await candidates(db, b, providerId);
  if (!p) throw invalid('providerId', 'This provider is not approved to work');
  if (p.blockers.length) throw invalid('providerId', p.blockers.join('. '));
  if (p.warnings.length && !override) throw new AppError(409, 'needs_override', p.warnings.join('. '));
  await update('bookings', id, { providerId, status: 'provider_assigned' }, db);
  await history(db, id, actor, 'provider_assigned', b.status, 'provider_assigned', `${p.full_name}${p.warnings.length ? ` (${p.warnings.join(', ').toLowerCase()})` : ''}`);
  await notifyProfile('providers', providerId, { type: 'booking', title: `New job: ${b.code}`, body: `${b.scheduled_date} at ${b.start_time}`, link: id }, db);
  await notifyProfile('providers', b.provider_id, { type: 'booking', title: `You are no longer assigned to ${b.code}`, link: id }, db);
  await notifyProfile('customers', b.customer_id, { type: 'booking', title: `${p.full_name} will handle ${b.code}`, link: id }, db);
}

export async function rescheduleBooking(db: Db, id: string, date: string, start: string, actor: Actor, note = '') {
  const b = await lock(db, id);
  if (!['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status)) throw conflict(`A booking that is ${label(b.status)} cannot be rescheduled`);
  if (b.scheduled_date === date && b.start_time === start) throw invalid('startTime', 'Choose a different date or time');
  const s = (await one('SELECT * FROM services WHERE id = $1', [b.service_id], db))!;
  if (actor.type === 'customer') {
    if (!s.reschedule_allowed) throw conflict('This service cannot be rescheduled in the app. Please contact support');
    if (b.reschedule_count >= s.max_reschedules) throw conflict('This booking has already been rescheduled the maximum number of times');
    if (hoursUntil(b.scheduled_date, b.start_time) < s.reschedule_window_hours) throw conflict(`Reschedule at least ${s.reschedule_window_hours} hours before the visit`);
  }
  await checkTime(s, date, start, actor, db);
  const end = endTime(start, s, b.hours);
  if (b.provider_id) {
    await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [b.provider_id]);
    const clash = await busy(db, b.provider_id, date, start, end, id);
    if (clash) throw invalid('startTime', actor.type === 'admin' ? `The assigned provider is busy with ${clash.code} then. Assign someone else first` : 'That time is taken. Please choose another');
  }
  await update('bookings', id, { scheduledDate: date, startTime: start, endTime: end, rescheduleCount: b.reschedule_count + 1 }, db);
  await history(db, id, actor, 'rescheduled', b.status, b.status, `${b.scheduled_date} ${b.start_time} → ${date} ${start}${note ? `. ${note}` : ''}`);
  const n = { type: 'booking', title: `${b.code} moved to ${date}, ${start}`, body: note, link: id };
  if (actor.type !== 'customer') await notifyProfile('customers', b.customer_id, n, db);
  await notifyProfile('providers', b.provider_id, n, db);
  if (actor.type !== 'admin') await notifyTeam('bookings.manage', { ...n, link: `/bookings/${id}` }, db);
}

export async function setPrice(db: Db, id: string, price: number, actor: Actor, note = '') {
  const b = await lock(db, id);
  if (['completed', 'cancelled', 'rejected'].includes(b.status)) throw conflict('The price of a closed booking cannot be changed');
  let discount = 0;
  if (b.promotion_id) { // keep the offer the customer booked with, recalculated on the new price
    const p = await one('SELECT * FROM promotions WHERE id = $1', [b.promotion_id], db);
    if (p && price >= p.min_order) discount = amountOff(p, price);
  }
  await update('bookings', id, { price, discount }, db);
  await history(db, id, actor, 'price_updated', b.status, b.status, `${b.price == null ? 'Quoted' : `₹${b.price} →`} ₹${price}${note ? `. ${note}` : ''}`);
  await syncPayment(db, id);
  await notifyProfile('customers', b.customer_id, { type: 'booking', title: `Price for ${b.code}: ₹${price - discount}`, link: id }, db);
}
async function syncPayment(db: Db, id: string) {
  await db.query(`UPDATE bookings b SET payment_status = CASE WHEN p.net <= 0 AND p.refunds > 0 THEN 'refunded' WHEN p.net <= 0 THEN 'unpaid' WHEN b.total IS NOT NULL AND p.net >= b.total THEN 'paid' ELSE 'partially_paid' END
    FROM (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net, count(*) FILTER (WHERE kind = 'refund') refunds FROM payments WHERE booking_id = $1) p WHERE b.id = $1`, [id]);
}
/** What the customer still owes: the total once we have accepted the booking, or the late fee once it is cancelled. */
export async function amountDue(db: Db, b: Row) {
  const owed = ['cancelled', 'rejected'].includes(b.status) ? b.cancellation_fee : ['confirmed', 'provider_assigned', 'in_progress', 'completed'].includes(b.status) ? b.total : null;
  const { net } = (await one(`SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net FROM payments WHERE booking_id = $1`, [b.id], db))!;
  return Math.max(0, Math.round((Number(owed ?? 0) - Number(net)) * 100) / 100);
}
export async function recordPayment(db: Db, id: string, p: { kind: 'payment' | 'refund'; amount: number; method: string; reference: string }, actor: Actor) {
  const b = await lock(db, id);
  const { net } = (await one(`SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net FROM payments WHERE booking_id = $1`, [id], db))!;
  if (p.kind === 'refund') {
    if (p.amount > net) throw invalid('amount', net > 0 ? `Only ₹${net} has been paid` : 'Nothing has been paid yet');
  } else if (p.method !== 'gateway') { // money that already arrived online always counts, even if the price changed meanwhile
    const due = (['cancelled', 'rejected'].includes(b.status) ? b.cancellation_fee : b.total) as number | null;
    if (due == null) throw conflict('Set the price before recording a payment');
    if (p.amount > Math.round((due - net) * 100) / 100) throw invalid('amount', due - net > 0 ? `Only ₹${Math.round((due - net) * 100) / 100} is due` : 'Nothing is due on this booking');
  }
  const saved = await insert('payments', { bookingId: id, ...p, recordedBy: actor.id }, db);
  await syncPayment(db, id);
  await history(db, id, actor, 'payment', b.status, b.status, `${p.kind === 'refund' ? 'Refunded' : 'Received'} ₹${p.amount} ${p.method === 'gateway' ? 'online' : `by ${label(p.method)}`}${p.reference ? ` (${p.reference})` : ''}`);
  return saved.id as string;
}
