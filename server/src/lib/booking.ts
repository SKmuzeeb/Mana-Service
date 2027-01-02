// Booking rules shared by the admin console and the customer and provider apps.
import { randomInt } from 'node:crypto';
import type { z } from 'zod';
import { insert, one, rows, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { notifyProfile, notifyTeam, tellCustomer, tellShop, tellWallet } from './activity.ts';
import { issueBill } from './bills.ts';
import { checkAnswers, checkQuantity, isDelivery, type answers } from './groups.ts';
import { jobNameOf, nameOf } from './i18n.ts';
import { getSettings } from './settings.ts';
import { settle } from './wallet.ts';

export const BOOKING_STATUSES = ['requested', 'pending_confirmation', 'confirmed', 'provider_assigned', 'in_progress', 'completed', 'cancelled', 'rejected'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export const TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ['pending_confirmation', 'confirmed', 'rejected', 'cancelled'], pending_confirmation: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['provider_assigned', 'cancelled'], provider_assigned: ['confirmed', 'in_progress', 'cancelled'], in_progress: ['completed', 'cancelled'], completed: [], cancelled: [], rejected: [],
};
export interface Actor { id: string | null; name: string; type: 'admin' | 'customer' | 'provider' | 'system' }
const label = (s: string) => s.replaceAll('_', ' '), cents = (n: number) => Math.round(n * 100) / 100;

export const history = (db: Db, bookingId: string, actor: Actor, event: string, from: string | null, to: string | null, note = '') =>
  insert('booking_status_history', { bookingId, event, fromStatus: from, toStatus: to, note, actorId: actor.id, actorName: actor.name, actorType: actor.type }, db);
export async function lock(db: Db, id: string) {
  const b = await one('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id], db);
  if (!b) throw notFound('Booking');
  return b;
}

/* ---------- discounts ---------- */
const eligible = `p.is_active AND current_date BETWEEN p.starts_at AND p.ends_at AND p.discount_value IS NOT NULL AND (p.all_services OR EXISTS (SELECT 1 FROM promotion_services ps WHERE ps.promotion_id = p.id AND ps.service_id = ANY($1::uuid[])))`;
const HITS = `CASE WHEN p.all_services THEN NULL ELSE ARRAY(SELECT ps.service_id FROM promotion_services ps WHERE ps.promotion_id = p.id AND ps.service_id = ANY($1::uuid[])) END hits`;
interface Part { serviceId: string; price: number | null }
/** The part of the price that an offer counts for. In a basket some things may not belong to it. */
const counted = (p: Row, parts: Part[]) => cents(parts.filter((x) => !p.hits || p.hits.includes(x.serviceId)).reduce((n, x) => n + Number(x.price ?? 0), 0));
const amountOff = (p: Row, price: number) => {
  const raw = p.discount_type === 'percent' ? (price * p.discount_value) / 100 : p.discount_value;
  return Math.round(Math.min(raw, p.max_discount ?? Infinity, price) * 100) / 100;
};
/** A coupon, when given, is used alone. Otherwise the best running offer applies. Offers never stack. */
export async function findDiscount(db: Db, parts: Part[], customerId: string | null, code?: string | null, ignoreBooking?: string) {
  const ids = parts.map((x) => x.serviceId), price = parts.some((x) => x.price == null) ? null : 0;
  if (code) {
    const c = await one(`SELECT c.id coupon_id, c.usage_limit, c.per_customer_limit, p.*, ${eligible} AS eligible, ${HITS} FROM coupons c JOIN promotions p ON p.id = c.promotion_id WHERE c.code = $2 FOR UPDATE OF c`, [ids, code.trim().toUpperCase()], db);
    if (!c) throw invalid('couponCode', 'That coupon code does not exist');
    if (!c.eligible) throw invalid('couponCode', 'That coupon is not valid for this service right now');
    const used = await one(`SELECT count(*) n, count(*) FILTER (WHERE customer_id = $2) mine FROM bookings WHERE coupon_id = $1 AND status NOT IN ('cancelled','rejected') AND id IS DISTINCT FROM $3::uuid`, [c.coupon_id, customerId, ignoreBooking ?? null], db);
    if (c.usage_limit && used!.n >= c.usage_limit) throw invalid('couponCode', 'That coupon has been fully used');
    if (c.per_customer_limit && used!.mine >= c.per_customer_limit) throw invalid('couponCode', 'That coupon has already been used on this account');
    if (price != null && counted(c, parts) < c.min_order) throw invalid('couponCode', `That coupon needs a minimum price of ₹${c.min_order}`);
    return { promotionId: c.id as string, couponId: c.coupon_id as string, name: c.name as string, discount: price == null ? 0 : amountOff(c, counted(c, parts)) };
  }
  if (price == null || !priceOf(parts)) return null;
  const offers = await rows(`SELECT p.*, ${HITS} FROM promotions p WHERE ${eligible} AND p.type IN ('campaign','service_offer')`, [ids], db);
  const best = offers.filter((p) => p.min_order <= counted(p, parts)).map((p) => ({ p, off: amountOff(p, counted(p, parts)) })).sort((a, b) => b.off - a.off)[0];
  return best ? { promotionId: best.p.id as string, couponId: null, name: best.p.name as string, discount: best.off } : null;
}
export function quote(p: Row | null | undefined, hours?: number | null, quantity?: number | null): number | null {
  if (!p || p.model === 'quote') return null;
  if (p.model === 'free') return 0;
  if (p.model === 'hourly') return Math.round(p.amount * Math.max(hours ?? 0, p.minimum_hours ?? 1) * 100) / 100;
  if (p.model === 'unit') return Math.round(p.amount * (quantity ?? p.min_quantity) * 100) / 100;
  return p.amount;
}

/* ---------- several things in one order ---------- */
export interface Wanted { serviceId?: string; hours?: number | null; quantity?: number | null; answers?: z.infer<typeof answers>; items?: { serviceId: string; quantity: number; answers?: z.infer<typeof answers> }[] }
export interface OrderLine { serviceId: string; s: Row; quantity: number | null; details: Row[]; price: number | null }
export const priceOf = (parts: Part[]) => (parts.some((x) => x.price == null) ? null : cents(parts.reduce((n, x) => n + Number(x.price), 0)));
/** Checks everything they want and works out its price. In a basket, an error names the thing it is about: `items.<service>`. */
export async function linesOf(db: Db, n: Wanted, strict: boolean): Promise<OrderLine[]> {
  const want = n.items?.length ? n.items : [{ serviceId: n.serviceId!, quantity: n.quantity, answers: n.answers }], many = want.length > 1;
  if (new Set(want.map((x) => x.serviceId)).size < want.length) throw invalid('items', 'Something is in the basket twice');
  const found = new Map((await rows(`SELECT s.*, to_jsonb(p) pricing, service_fields(s.id) fields, category_live(s.category_id) open, service_kind(s.id) kind, st.name stall_name, st.is_open stall_open, st.min_order stall_min, g.id group_id, ${nameOf('category', 'g.id')} group_name, ${nameOf('service', 's.id')} AS name FROM services s JOIN service_categories g ON g.id = category_root(s.category_id) LEFT JOIN pricing_configurations p ON p.service_id = s.id LEFT JOIN stalls st ON st.id = s.stall_id WHERE s.id = ANY($1) AND s.deleted_at IS NULL AND s.status = 'published'`, [want.map((x) => x.serviceId)], db)).map((s) => [s.id as string, s]));
  const list = want.map((x) => about(many, x.serviceId, () => {
    const s = found.get(x.serviceId);
    if (!s) throw invalid('serviceId', 'This service is not available for booking');
    if (!s.open) throw invalid('serviceId', `${s.group_name} is switched off for now, so it cannot be booked`);
    if (strict && s.stall_open === false) throw invalid('serviceId', `${s.stall_name} is not taking orders now`);
    if (strict && !s.in_stock) throw invalid('serviceId', `${s.name} is out of stock now`);
    if (many && s.pricing?.model !== 'unit') throw invalid('serviceId', 'This has to be booked by itself');
    const quantity = checkQuantity(s.pricing, x.quantity);
    return { serviceId: x.serviceId, s, quantity, details: strict || x.answers?.length ? checkAnswers(s.fields, x.answers ?? [], strict) : [], price: quote(s.pricing, n.hours, quantity) };
  }));
  if (new Set(list.map((x) => x.s.group_id)).size > 1) throw invalid('items', 'Things from different groups need their own orders');
  if (new Set(list.map((x) => x.s.stall_id)).size > 1) throw invalid('items', 'One order brings things from one stall. Please order from the other stall separately');
  return list;
}
function about<X>(many: boolean, id: string, run: () => X): X {
  try { return run(); } catch (e) { if (many && e instanceof AppError && e.fields) throw invalid(`items.${id}`, Object.values(e.fields)[0]!); throw e; }
}
/** The rules for one visit that brings several things: always the strictest of them. */
export function together(list: Row[]): Row {
  const max = (k: string) => Math.max(...list.map((s) => Number(s[k]))), min = (k: string) => Math.min(...list.map((s) => Number(s[k])));
  if (list.length === 1) return list[0]!;
  return { ...list[0], duration_minutes: Math.max(...list.map((s) => s.duration_minutes ?? 60)), min_advance_hours: max('min_advance_hours'), max_advance_days: min('max_advance_days'), advance_amount: max('advance_amount'), confirmation_type: list.every((s) => s.confirmation_type === 'instant') ? 'instant' : list.find((s) => s.confirmation_type !== 'instant')!.confirmation_type,
    service_type: list.some((s) => s.service_type === 'home') ? 'home' : list[0]!.service_type, required_customer_info: [...new Set(list.flatMap((s) => s.required_customer_info ?? []))],
    cancellation_allowed: list.every((s) => s.cancellation_allowed), cancellation_window_hours: max('cancellation_window_hours'), cancellation_fee_percent: max('cancellation_fee_percent'), reschedule_allowed: list.every((s) => s.reschedule_allowed), reschedule_window_hours: max('reschedule_window_hours'), max_reschedules: min('max_reschedules') };
}
export const servicesOf = (bookingId: string, db?: Db) => rows('SELECT s.* FROM services s WHERE s.id = ANY(booking_services($1)) ORDER BY array_position(booking_services($1), s.id)', [bookingId], db);
interface Hours { start_time: string; end_time: string }
/** The times that all of them share. */
export const shared = (lists: Hours[][]) => lists.reduce((a, b) => a.flatMap((x) => b.map((y) => ({ start_time: x.start_time > y.start_time ? x.start_time : y.start_time, end_time: x.end_time < y.end_time ? x.end_time : y.end_time })).filter((z) => z.start_time < z.end_time)));
/** What Shaan keeps of a basket: each thing by its own rule. */
function commissionOf(list: OrderLine[]) {
  if (list.length === 1) return { commissionType: list[0]!.s.commission_type, commissionValue: list[0]!.s.commission_value };
  const of = (x: OrderLine) => (x.s.commission_type === 'percent' ? (Number(x.price) * x.s.commission_value) / 100 : Number(x.s.commission_value)), sum = list.reduce((n, x) => n + of(x), 0), all = Number(priceOf(list));
  return list.every((x) => x.s.commission_type === 'percent') ? { commissionType: 'percent', commissionValue: all ? cents((sum / all) * 100) : list[0]!.s.commission_value } : { commissionType: 'flat', commissionValue: cents(sum) };
}

/** What a visit costs besides the work: coming to the door, and GST. An order from a shop has none of it. */
export async function extrasFor(s: Row) {
  if (s.kind === 'goods') return { doorstepFee: 0, doorstepToProvider: true, gstPercent: 0 };
  const { doorstepFee, doorstepToProvider, gstPercent } = await getSettings();
  return { doorstepFee: s.service_type === 'home' ? doorstepFee : 0, doorstepToProvider, gstPercent };
}
/** The same sum as the database makes for a booking. */
export function sumUp(price: number | null, discount: number, x: { doorstepFee: number; gstPercent: number }) {
  const base = price == null ? 0 : Math.max(0, price - discount) + x.doorstepFee, gst = cents((base * x.gstPercent) / 100);
  return { doorstepFee: x.doorstepFee, gstPercent: x.gstPercent, gst, total: price == null ? null : cents(base + gst) };
}

/** What must be paid to book: never more than the whole price. */
export const advanceFor = (s: Row, total: number | null) => (total == null ? Number(s.advance_amount) : Math.min(Number(s.advance_amount), total));

/* ---------- time ---------- */
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m: number) => { const x = Math.min(m, 1439); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
/** All bookings happen in India, which has one time zone and no daylight saving. */
export const startsAt = (date: string, t: string) => new Date(`${date}T${t}:00+05:30`);
export const hoursUntil = (date: string, t: string) => (startsAt(date, t).getTime() - Date.now()) / 36e5;
export const endTime = (start: string, s: Row, hours?: number | null) => clock(minutes(start) + (hours ? hours * 60 : s.duration_minutes ?? 60));
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Where the visit is, and a booking that is being moved, whose own time does not count as taken. */
interface At { locationId?: string | null; booking?: string | null }
const all = [{ start_time: '00:00', end_time: '24:00' }];
/** The times when somebody who does this work there is working. Other jobs do not matter: everyone decides for themselves what they take on. Nothing when no provider covers it at all, because then the office finds someone. */
async function staffed(list: Row[], date: string, at: At, db?: Db): Promise<Hours[] | undefined> {
  const found = await rows(`SELECT p.id, p.status, p.any_time,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI')) ORDER BY a.start_time), '[]') FROM provider_availability a WHERE a.provider_id = p.id AND a.weekday = $2) hours
    FROM providers p LEFT JOIN locations hl ON hl.id = p.location_id LEFT JOIN locations l ON l.id = $3::uuid
      CROSS JOIN LATERAL (SELECT least(km_between(hl.latitude::float8, hl.longitude::float8, l.latitude::float8, l.longitude::float8), CASE WHEN p.located_at > now() - interval '12 hours' THEN km_between(p.latitude::float8, p.longitude::float8, l.latitude::float8, l.longitude::float8) END) km) far
    WHERE p.status IN ('approved','active','inactive') AND CASE WHEN service_kind(($1::uuid[])[1]) = 'goods' THEN p.kind = 'goods' ELSE (SELECT count(*) FROM provider_services ps WHERE ps.provider_id = p.id AND ps.status = 'approved' AND ps.service_id = ANY($1)) = cardinality($1::uuid[]) END
      AND (l.id IS NULL OR CASE WHEN far.km IS NOT NULL THEN far.km <= p.travel_km ELSE p.location_id = ANY(l.path) OR EXISTS (SELECT 1 FROM provider_areas pa WHERE pa.provider_id = p.id AND pa.location_id = ANY(l.path)) END)`, [list.map((s) => s.id), weekday(date), at.locationId ?? null], db);
  if (!found.length) return undefined;
  const open = found.filter((p) => p.status !== 'inactive').flatMap((p) => (p.any_time ? all : p.hours) as Hours[]);
  const joined: Hours[] = [];
  for (const x of open.sort((a, b) => a.start_time.localeCompare(b.start_time))) { const last = joined.at(-1); if (last && x.start_time <= last.end_time) { if (x.end_time > last.end_time) last.end_time = x.end_time; } else joined.push({ ...x }); }
  return joined;
}
/** Bookable windows on one date, for one service or for everything in a basket. */
export async function openSlots(list: Row[], date: string, at: At = {}, db?: Db) {
  const service = together(list);
  const days = hoursUntil(date, '00:00') / 24;
  if (days > service.max_advance_days || days < -1) return [];
  const open = (await rows('SELECT service_id, start_time, end_time FROM service_availability WHERE service_id = ANY($1) AND weekday = $2 ORDER BY start_time', [list.map((s) => s.id), weekday(date)], db)) as (Hours & Row)[];
  const hours = shared(list.map((s) => open.filter((x) => x.service_id === s.id).map(({ start_time, end_time }) => ({ start_time, end_time }))));
  const people = hours.length ? await staffed(list, date, at, db) : undefined;
  return (people ? shared([hours, people]) : hours).filter((s) => hoursUntil(date, s.end_time) > service.min_advance_hours);
}
/** The clock in India, where all of this happens. */
const rightNow = () => { const x = new Date(Date.now() + 330 * 60_000).toISOString(); return { date: x.slice(0, 10), time: x.slice(11, 16) }; };
/** Whether things can be brought right away: the shop is open and somebody who delivers there is working. Without anyone for the place no order is taken. */
export async function instantNow(list: Row[], locationId?: string | null, db?: Db): Promise<{ open: boolean; why: 'closed' | 'nobody' | 'area' | null; opens_on: string | null; opens_at: string | null }> {
  const { date, time } = rightNow(), inside = (h: Hours[]) => h.some((x) => time >= x.start_time && time <= x.end_time);
  const open = (await rows('SELECT service_id, weekday, start_time, end_time FROM service_availability WHERE service_id = ANY($1) ORDER BY start_time', [list.map((s) => s.id)], db)) as (Hours & Row)[];
  const on = (d: number) => shared(list.map((s) => open.filter((x) => x.service_id === s.id && x.weekday === d).map(({ start_time, end_time }) => ({ start_time, end_time }))));
  if (!inside(on(weekday(date)))) {
    for (let n = 0; n <= 7; n++) { // when it opens next
      const day = new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10), next = on(weekday(day)).find((x) => n > 0 || x.start_time > time);
      if (next) return { open: false, why: 'closed', opens_on: day, opens_at: next.start_time };
    }
    return { open: false, why: 'closed', opens_on: null, opens_at: null };
  }
  const people = await staffed(list, date, { locationId }, db);
  const why = !people ? 'area' : inside(people) ? null : 'nobody';
  return { open: !why, why, opens_on: null, opens_at: null };
}
/** Whether somebody can bring things from this shop to a place at this moment, apart from the shop's own hours. */
export async function bringsNow(stallId: string, locationId: string): Promise<'yes' | 'nobody' | 'area'> {
  const item = await one('SELECT id FROM services WHERE stall_id = $1 LIMIT 1', [stallId]), { date, time } = rightNow();
  const people = item && (await staffed([item], date, { locationId }));
  return !people ? 'area' : people.some((x) => time >= x.start_time && time <= x.end_time) ? 'yes' : 'nobody';
}
/** A late fee applies close to a visit. An order from a shop is free to cancel until somebody has taken it. */
const lateFee = (b: Row, s: Row) => ((b.instant ? b.status === 'provider_assigned' && s.cancellation_window_hours > 0 : ['confirmed', 'provider_assigned'].includes(b.status) && hoursUntil(b.scheduled_date, b.start_time) < s.cancellation_window_hours) ? Math.round((b.total ?? 0) * s.cancellation_fee_percent) / 100 : 0);
/** What the customer may still do themselves, using the same rules that cancelling and rescheduling enforce. */
export function customerOptions(b: Row, s: Row) {
  const left = hoursUntil(b.scheduled_date, b.start_time), waiting = ['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status);
  const canCancel = waiting && s.cancellation_allowed;
  return {
    can_cancel: canCancel, cancel_fee: canCancel ? lateFee(b, s) : 0,
    can_reschedule: waiting && !b.instant && s.reschedule_allowed && b.reschedule_count < s.max_reschedules && left >= s.reschedule_window_hours,
  };
}
async function checkTime(list: Row[], date: string, start: string, actor: Actor, at: At, db: Db) {
  if (hoursUntil(date, start) < 0) throw invalid('scheduledDate', 'Choose a time in the future');
  if (actor.type === 'admin') return; // staff may agree a time outside the published slots by phone
  const service = together(list);
  if (hoursUntil(date, start) < service.min_advance_hours) throw invalid('startTime', `Book at least ${service.min_advance_hours} hours ahead`);
  if (!(await openSlots(list, date, at, db)).some((s) => start >= s.start_time && start < s.end_time)) throw invalid('startTime', list.length > 1 ? 'We cannot bring all of this at that time' : 'This service is not available at that time');
}
/** Another job of theirs at that time. `way` also leaves them the time to get from one to the other. */
async function busy(db: Db, providerId: string, date: string, start: string, end: string, ignore: string, way: boolean) {
  return one(`SELECT code FROM bookings o WHERE NOT salaried AND provider_id = $1 AND scheduled_date = $2 AND status IN ('provider_assigned','in_progress') AND id <> $5 AND too_close(start_time, end_time, $3, $4, CASE WHEN $6 THEN travel_minutes(id, $5) ELSE 0 END) LIMIT 1`, [providerId, date, start, end, ignore, way], db);
}

/* ---------- actions ---------- */
export interface NewBooking extends Wanted { customerId: string; /** Not for an order from a shop, which is brought right away. */ scheduledDate?: string | null; startTime?: string | null; contactName?: string | null; contactPhone?: string | null; locationId?: string | null; address?: string; customerNotes?: string; couponCode?: string | null; price?: number | null; latitude?: number | null; longitude?: number | null; /** Online payment is on, so the service's advance is asked first. */ askAdvance?: boolean }
/** The same visit asked for twice, by a double tap or a slow connection. Requests of one customer wait for each other here. */
export async function sameBooking(db: Db, n: NewBooking) {
  await db.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [n.customerId]);
  const want = n.items ?? (n.quantity == null ? [] : [{ serviceId: n.serviceId!, quantity: n.quantity }]);
  return one(`SELECT * FROM bookings WHERE customer_id = $1 AND service_id = $2 AND CASE WHEN instant THEN advance_waiting OR created_at > now() - interval '2 minutes' ELSE scheduled_date = $3::date AND start_time = $4::time END AND location_id IS NOT DISTINCT FROM $5::uuid AND lower(address) = lower($6) AND (SELECT coalesce(jsonb_object_agg(i.service_id, i.quantity), '{}') FROM booking_items i WHERE i.booking_id = bookings.id) = $7::jsonb AND status NOT IN ('completed','cancelled','rejected') LIMIT 1`, [n.customerId, n.items?.[0]?.serviceId ?? n.serviceId, n.scheduledDate ?? null, n.startTime ?? null, n.locationId ?? null, n.address ?? '', JSON.stringify(Object.fromEntries(want.map((x) => [x.serviceId, x.quantity])))], db);
}
export async function createBooking(db: Db, n: NewBooking, actor: Actor) {
  const list = await linesOf(db, n, actor.type === 'customer'), s = together(list.map((x) => x.s)), many = list.length > 1, first = list[0]!;
  if (actor.type === 'customer') for (const x of list) about(many, x.serviceId, () => { if (!x.s.online_booking) throw invalid('serviceId', 'This service cannot be booked online. Please contact us'); });
  const c = await one('SELECT * FROM customers WHERE id = $1', [n.customerId], db);
  if (!c) throw invalid('customerId', 'Choose a customer');
  if (c.status !== 'active') throw invalid('customerId', 'This customer account is not active');
  const instant = first.s.kind === 'goods', { date, time } = instant ? rightNow() : { date: n.scheduledDate, time: n.startTime };
  if (!date) throw invalid('scheduledDate', 'Choose a date');
  if (!time) throw invalid('startTime', 'Choose a time');
  if (!instant) await checkTime(list.map((x) => x.s), date, time, actor, { locationId: n.locationId }, db);
  else if (actor.type !== 'admin') { // staff may take an order by phone at any hour
    const { why } = await instantNow(list.map((x) => x.s), n.locationId, db);
    if (why) throw invalid('serviceId', why === 'closed' ? 'This shop is closed now. Please order when it opens.' : why === 'area' ? 'This shop does not deliver to you now' : 'Nobody is delivering at this hour. Please try again later.');
  }
  if (s.service_type === 'home') {
    if (!n.locationId) throw invalid('locationId', 'Choose the service location');
    if (!n.address) throw invalid('address', 'Enter the address for the visit');
  }
  if (n.locationId) {
    const l = await one(`SELECT NOT EXISTS (SELECT 1 FROM locations up WHERE up.id = ANY(l.path) AND NOT up.is_active) live, (SELECT x.id FROM services x WHERE x.id = ANY($2) AND NOT offered_at(x.id, x.all_locations, l.path) LIMIT 1) missing FROM locations l WHERE l.id = $1`, [n.locationId, list.map((x) => x.serviceId)], db);
    if (!l?.live) throw invalid('locationId', 'Shaan does not operate in this location yet');
    if (l.missing) throw invalid(many ? `items.${l.missing}` : 'locationId', 'This service is not offered in this location');
  }
  const price = actor.type === 'admin' && n.price != null ? n.price : priceOf(list);
  if (actor.type === 'customer' && price != null && price < (first.s.stall_min ?? 0)) throw invalid('items', `${first.s.stall_name} takes orders from ₹${first.s.stall_min}`);
  const offer = await findDiscount(db, many ? list : [{ serviceId: first.serviceId, price }], c.id, n.couponCode);
  const extras = await extrasFor(s), advance = n.askAdvance ? advanceFor(s, sumUp(price, offer?.discount ?? 0, extras).total) : 0;
  const status: BookingStatus = actor.type === 'admin' || (s.confirmation_type === 'instant' && !advance) ? 'confirmed' : 'requested';
  const b = await insert('bookings', {
    customerId: c.id, stallId: first.s.stall_id ?? null, serviceId: first.serviceId, more: list.length - 1, source: actor.type === 'admin' ? 'admin' : 'app', instant, scheduledDate: date, startTime: time, endTime: endTime(time, s, n.hours), hours: n.hours ?? null, quantity: many ? null : first.quantity, unit: many || first.quantity == null ? null : first.s.pricing.unit, details: JSON.stringify(many ? [] : first.details), contactName: n.contactPhone ? n.contactName ?? null : null, contactPhone: n.contactPhone ?? null,
    locationId: n.locationId ?? null, address: n.address ?? '', latitude: n.latitude ?? null, longitude: n.longitude ?? null, customerNotes: n.customerNotes ?? '', price, discount: offer?.discount ?? 0, promotionId: offer?.promotionId ?? null, couponId: offer?.couponId ?? null, status, ...extras, advance, advanceWaiting: advance > 0, rings: !advance, ...commissionOf(list),
    stallAnswer: first.s.stall_id && (await one(`SELECT 1 FROM stalls x JOIN owners o ON o.id = x.owner_id AND o.user_id IS NOT NULL AND o.status = 'active' WHERE x.id = $1`, [first.s.stall_id], db)) ? 'waiting' : null, // the stall says yes before anyone is sent
  }, db);
  for (const [i, x] of list.entries()) if (x.quantity != null) await insert('booking_items', { bookingId: b.id, position: i + 1, serviceId: x.serviceId, quantity: x.quantity, unit: x.s.pricing.unit, price: many ? x.price : price, details: JSON.stringify(x.details) }, db);
  await history(db, b.id, actor, 'created', null, status, offer?.discount ? `${offer.name}: ₹${offer.discount} off` : '');
  if (!advance) await notifyTeam('bookings.manage', { type: 'booking', title: `New ${isDelivery(b) ? 'order' : 'booking'} ${b.code}`, body: `${c.full_name} ${isDelivery(b) ? 'ordered' : 'booked'} ${first.s.name}${many ? ` +${list.length - 1}` : ''}`, link: `/bookings/${b.id}` }, db, actor.type === 'admin' ? actor.id! : undefined);
  return b;
}

export async function setBookingStatus(db: Db, id: string, to: BookingStatus, actor: Actor, note = '') {
  const b = await lock(db, id);
  const from = b.status as BookingStatus;
  if (!TRANSITIONS[from].includes(to)) throw conflict(`A booking that is ${label(from)} cannot become ${label(to)}`);
  if (to === 'provider_assigned') throw conflict('Assign a provider to move this booking forward');
  if (to === 'completed' && b.price == null) throw conflict('Set the final price before completing this booking');
  if (to === 'completed' && actor.type === 'provider' && (await unpaid(db, b)) > 0) throw conflict('The customer has not paid yet. You can finish the job once they have.');
  if (to === 'cancelled') return cancelBooking(db, b, actor, note);
  if (to === 'rejected' && !note) throw invalid('note', 'Give a reason. The customer will see it.');
  await update('bookings', id, { status: to, providerId: to === 'confirmed' ? null : undefined, completedAt: to === 'completed' ? new Date() : undefined, cancelReason: to === 'rejected' ? note : undefined, ...(b.advance_waiting && { advanceWaiting: false, rings: true }), ...(to === 'completed' && { finishCode: null }), startCode: null }, db); // staff may go ahead without the advance
  await history(db, id, actor, 'status_changed', from, to, note);
  if (to === 'completed') { await tellCustomer(b, 'done', {}, db); await settle(db, id); await issueBill(db, id); }
  else if (to === 'in_progress') {
    const left = await unpaid(db, b);
    await tellCustomer(b, left <= 0 ? 'underway' : b.needs_codes ? 'started' : 'startedpay', { amount: `₹${left}` }, db);
    await giveFinishCode(db, id);
  }
  else await notifyProfile('customers', b.customer_id, { type: 'booking', title: isDelivery(b) ? `Order ${b.code} is ${label(to)}` : `Booking ${b.code} is ${label(to)}`, body: note, link: id }, db);
  if (b.salaried) await nextOrder(db);
  if (to === 'rejected') await askRefund(db, b, 0);
  if (from === 'provider_assigned' && to === 'confirmed') {
    await callOthers(db, id, b.provider_id);
    await notifyProfile('providers', b.provider_id, { type: 'booking', title: `You are no longer assigned to ${b.code}`, link: id }, db);
  }
}

/** News for the owner of a stall. */
/** Someone who delivers is free: orders that wait ring at once. */
const nextOrder = (db: Db) => db.query(`UPDATE bookings SET ring_next_at = now() WHERE provider_id IS NULL AND rings AND stall_id IS NOT NULL AND status IN ('requested','pending_confirmation','confirmed') AND ring_next_at > now()`);
/** The job is free again. Other providers are called, but not the one who just had it. */
export async function callOthers(db: Db, id: string, providerId: string) {
  await db.query(`INSERT INTO job_offers (booking_id, provider_id, status, answered_at) VALUES ($1, $2, 'declined', now()) ON CONFLICT (booking_id, provider_id) DO UPDATE SET status = 'declined', answered_at = now()`, [id, providerId]);
  await db.query(`DELETE FROM job_offers WHERE booking_id = $1 AND status = 'closed'`, [id]); // they never answered, the job was simply gone
  await db.query('UPDATE bookings SET ring_next_at = now(), office_told_at = NULL WHERE id = $1', [id]);
}

/** Money goes back by hand, so the people who handle payments are told. The customer hears that it is on its way. */
async function askRefund(db: Db, b: Row, fee: number) {
  let back = Math.round((await paidSoFar(db, b.id) - fee) * 100) / 100;
  if (back <= 0) return;
  // What came out of their wallet goes back there at once. Only the rest needs a hand.
  const wallet = Math.min(back, Number((await one(`SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) n FROM payments WHERE booking_id = $1 AND method = 'wallet'`, [b.id], db))!.n));
  if (wallet > 0) {
    await recordPayment(db, b.id, { kind: 'refund', amount: wallet, method: 'wallet', reference: '' }, { id: null, name: 'Shaan', type: 'system' });
    await tellWallet(b.customer_id, 'back', { amount: `₹${wallet}`, code: b.code }, db);
    back = Math.round((back - wallet) * 100) / 100;
    if (back <= 0) return;
  }
  await notifyTeam('refunds.before', { type: 'booking', title: `Return ₹${back} for ${b.code}`, body: 'The customer had already paid. Open the booking to send it back.', link: `/bookings/${b.id}` }, db);
  await tellCustomer(b, 'refundsoon', { amount: `₹${back}` }, db);
}
async function cancelBooking(db: Db, b: Row, actor: Actor, reason: string) {
  if (!reason) throw invalid('note', 'Give a reason for cancelling');
  const s = together(await servicesOf(b.id, db));
  let fee = 0;
  if (actor.type === 'customer') {
    if (b.status === 'in_progress') throw conflict(isDelivery(b) ? 'Your order has reached you, so it can no longer be cancelled in the app' : 'Work has started, so this booking can no longer be cancelled in the app');
    if (!s.cancellation_allowed) throw conflict('This service cannot be cancelled in the app. Please contact support');
    fee = lateFee(b, s);
  }
  await update('bookings', b.id, { status: 'cancelled', cancelReason: reason, cancelledBy: actor.type === 'system' ? 'admin' : actor.type, cancellationFee: fee, advanceWaiting: false, startCode: null, finishCode: null }, db);
  await history(db, b.id, actor, 'status_changed', b.status, 'cancelled', reason + (fee ? ` (late cancellation fee ₹${fee})` : ''));
  await askRefund(db, b, fee);
  if (b.stall_answer === 'accepted' || b.stall_answer === 'waiting') { const now = await one('SELECT stall_answer FROM bookings WHERE id = $1', [b.id], db); if (now?.stall_answer !== 'declined') await tellShop(b.stall_id, 'cancelled', {}, db, b); }
  if (b.salaried) await nextOrder(db);
  const n = { type: 'booking', title: `${isDelivery(b) ? 'Order' : 'Booking'} ${b.code} was cancelled`, body: reason, link: b.id };
  if (actor.type !== 'customer') await notifyProfile('customers', b.customer_id, n, db);
  if (actor.type !== 'provider') await notifyProfile('providers', b.provider_id, n, db);
  if (actor.type !== 'admin') await notifyTeam('bookings.manage', { ...n, link: `/bookings/${b.id}` }, db);
}

/** Out with an order: on the way, or it is due within half an hour. The next one waits until this one is delivered. */
export const DELIVERING = (provider: string, but = 'NULL') => `EXISTS (SELECT 1 FROM bookings o WHERE o.provider_id = ${provider} AND o.salaried AND o.id IS DISTINCT FROM ${but}::uuid AND (o.status = 'in_progress' OR o.status = 'provider_assigned' AND o.scheduled_date + o.start_time < localtimestamp + interval '30 minutes'))`;
/** What stops a phone from ringing. Another job does not stop service work: they may take it or leave it. */
export const keepsQuiet = (warnings: string[]) => warnings.some((w) => w !== BOOKED && w !== NO_TIME);
/** Providers who could take a booking, nearest first, with the reasons any of them cannot. Where they are now matters only for a visit in the next hours; for later ones their home does. */
export async function candidates(db: Db, b: Row, providerId?: string) {
  const list = await rows(`SELECT p.id, p.full_name, p.phone, p.photo_url, p.status, p.rating_avg, p.rating_count, p.experience_years, p.kind,
      CASE WHEN need.goods THEN p.kind = 'goods' ELSE (SELECT count(*) FROM provider_services ps WHERE ps.provider_id = p.id AND ps.status = 'approved' AND ps.service_id = ANY(need.ids)) = cardinality(need.ids) END AS offers, need.goods,
      p.rating_count = 0 OR NOT EXISTS (SELECT 1 FROM services s WHERE s.id = ANY(need.ids) AND s.min_provider_rating > p.rating_avg) AS rated,
      l.id IS NULL OR p.location_id = ANY(l.path) OR EXISTS (SELECT 1 FROM provider_areas pa WHERE pa.provider_id = p.id AND pa.location_id = ANY(l.path)) AS covers,
      p.any_time OR EXISTS (SELECT 1 FROM provider_availability a WHERE a.provider_id = p.id AND a.weekday = $2 AND $3::time >= a.start_time AND $3::time < a.end_time) AS works,
      CASE WHEN need.goods THEN NOT ${DELIVERING('p.id', '$1')} ELSE NOT EXISTS (SELECT 1 FROM bookings o WHERE o.provider_id = p.id AND o.scheduled_date = $4 AND o.status IN ('provider_assigned','in_progress') AND o.start_time < $5 AND o.end_time > $3 AND o.id <> $1) END AS free,
      need.goods OR NOT EXISTS (SELECT 1 FROM bookings o WHERE o.provider_id = p.id AND o.scheduled_date = $4 AND o.status IN ('provider_assigned','in_progress') AND o.id <> $1 AND too_close(o.start_time, o.end_time, $3, $5, travel_minutes(o.id, $1))) AS reaches, p.travel_km,
      (SELECT count(*) FROM bookings o WHERE o.provider_id = p.id AND o.status = 'completed') completed, p.user_id,
      round(km_between(here.lat, here.lng, spot.lat, spot.lng)::numeric, 1) distance_km
    FROM bookings b CROSS JOIN LATERAL (SELECT booking_services(b.id) ids, coalesce(service_kind(b.service_id) = 'goods', false) goods) need LEFT JOIN locations l ON l.id = b.location_id CROSS JOIN providers p LEFT JOIN locations hl ON hl.id = p.location_id
      -- where the work is, and where the provider is
      CROSS JOIN LATERAL (SELECT coalesce(b.latitude, l.latitude)::float8 lat, coalesce(b.longitude, l.longitude)::float8 lng) spot
      CROSS JOIN LATERAL (SELECT p.latitude IS NOT NULL AND p.located_at > now() - interval '12 hours' AND (hl.latitude IS NULL OR hl.longitude IS NULL OR b.scheduled_date + b.start_time < localtimestamp + interval '12 hours') seen) n
      CROSS JOIN LATERAL (SELECT (CASE WHEN n.seen THEN p.latitude ELSE hl.latitude END)::float8 lat, (CASE WHEN n.seen THEN p.longitude ELSE hl.longitude END)::float8 lng) here
    WHERE b.id = $1 AND p.status IN ('approved','active') AND ($6::uuid IS NULL AND CASE WHEN need.goods THEN p.kind = 'goods' ELSE EXISTS (SELECT 1 FROM provider_services ps WHERE ps.provider_id = p.id AND ps.service_id = ANY(need.ids)) END OR p.id = $6)
    ORDER BY distance_km NULLS LAST, p.rating_avg DESC, p.full_name`, [b.id, weekday(b.scheduled_date), b.start_time, b.scheduled_date, b.end_time, providerId ?? null], db);
  return list.map(({ offers, rated, covers, works, free, reaches, goods, ...p }) => ({
    ...p,
    blockers: [!offers && (goods ? 'Does service work, not deliveries' : 'Not approved for this service')].filter(Boolean) as string[],
    // The distance decides. Their chosen areas count only where the map position of the work or of the provider is not known.
    warnings: [p.distance_km != null ? p.distance_km > p.travel_km && TOO_FAR : !covers && 'Outside their service area', !free && (goods ? DELIVERS_NOW : BOOKED), free && !reaches && NO_TIME, !works && 'Outside their working hours', !rated && 'Below the minimum rating'].filter(Boolean) as string[],
  } as Row & { blockers: string[]; warnings: string[] })).sort((a, b2) => a.blockers.length - b2.blockers.length || a.warnings.length - b2.warnings.length);
}
const TOO_FAR = 'Too far away', DELIVERS_NOW = 'Out with another order now', BOOKED = 'Already booked at this time', NO_TIME = 'Not enough time to get there from another job';
export async function assignProvider(db: Db, id: string, providerId: string, actor: Actor, override: boolean) {
  const b = await lock(db, id);
  if (!['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status)) throw conflict(`A provider cannot be assigned while the booking is ${label(b.status)}`);
  if (b.stall_answer === 'waiting') throw conflict('The stall has not accepted this order yet. Accept it for them first.');
  if (b.provider_id === providerId) throw conflict('This provider is already assigned');
  await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [providerId]); // two staff cannot double-book one provider
  const [p] = await candidates(db, b, providerId);
  if (!p) throw invalid('providerId', 'This provider is not approved to work');
  if (p.blockers.length) throw invalid('providerId', p.blockers.join('. '));
  if (p.warnings.length && !override) throw new AppError(409, 'needs_override', p.warnings.join('. '));
  if (actor.type === 'provider') { // since their phone rang they may have moved, or taken another job
    if (p.warnings.includes(TOO_FAR)) throw new AppError(409, 'too_far', 'You are too far away now, so this job goes to someone closer');
    if (p.warnings.includes(DELIVERS_NOW)) throw new AppError(409, 'no_time', 'Deliver the order you have first. The next one comes right after.');
  }
  await update('bookings', id, { providerId, salaried: p.kind === 'goods', status: 'provider_assigned', advanceWaiting: false, rings: true, needsCodes: actor.type === 'provider' }, db);
  await history(db, id, actor, 'provider_assigned', b.status, 'provider_assigned', `${p.full_name}${p.warnings.length ? ` (${p.warnings.join(', ').toLowerCase()})` : ''}`);
  if (actor.type !== 'provider') await notifyProfile('providers', providerId, { type: 'booking', title: `New ${isDelivery(b) ? 'delivery' : 'job'}: ${b.code}`, body: b.instant ? 'Please bring it now.' : `${b.scheduled_date} at ${b.start_time}`, link: id }, db);
  await notifyProfile('providers', b.provider_id, { type: 'booking', title: `You are no longer assigned to ${b.code}`, link: id }, db);
  await tellCustomer(b, 'accepted', { name: p.full_name }, db);
  if (b.stall_answer) await tellShop(b.stall_id, 'rider', { name: p.full_name }, db, b);
  if (actor.type === 'provider') await giveStartCode(db, b, p.full_name); else await update('bookings', id, { startCode: null }, db);
}

export async function rescheduleBooking(db: Db, id: string, date: string, start: string, actor: Actor, note = '') {
  const b = await lock(db, id);
  if (!['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status)) throw conflict(`A booking that is ${label(b.status)} cannot be rescheduled`);
  if (b.instant) throw conflict('This order is brought right away, so it has no time to change');
  if (b.scheduled_date === date && b.start_time === start) throw invalid('startTime', 'Choose a different date or time');
  const list = await servicesOf(id, db), s = together(list);
  if (actor.type === 'customer') {
    if (!s.reschedule_allowed) throw conflict('This service cannot be rescheduled in the app. Please contact support');
    if (b.reschedule_count >= s.max_reschedules) throw conflict('This booking has already been rescheduled the maximum number of times');
    if (hoursUntil(b.scheduled_date, b.start_time) < s.reschedule_window_hours) throw conflict(`Reschedule at least ${s.reschedule_window_hours} hours before the visit`);
  }
  await checkTime(list, date, start, actor, { locationId: b.location_id, booking: id }, db);
  const end = endTime(start, s, b.hours);
  if (b.provider_id) {
    await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [b.provider_id]);
    const clash = await busy(db, b.provider_id, date, start, end, id, actor.type !== 'admin');
    if (clash) throw invalid('startTime', actor.type === 'admin' ? `The assigned provider is busy with ${clash.code} then. Assign someone else first` : 'That time is taken. Please choose another');
  }
  await update('bookings', id, { scheduledDate: date, startTime: start, endTime: end, rescheduleCount: b.reschedule_count + 1, ringNextAt: new Date(), officeToldAt: null }, db);
  if (!b.provider_id) await db.query('DELETE FROM job_offers WHERE booking_id = $1', [id]); // a no was about the old time, so everyone is asked again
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
    const p = await one(`SELECT p.*, coalesce((SELECT sum(n.share) FROM booking_lines n WHERE n.booking_id = $2 AND (p.all_services OR EXISTS (SELECT 1 FROM promotion_services ps WHERE ps.promotion_id = p.id AND ps.service_id = n.service_id))), 0) part FROM promotions p WHERE p.id = $1`, [b.promotion_id, id], db), base = p && cents(price * (b.more > 0 ? Number(p.part) : 1));
    if (p && base! >= p.min_order) discount = amountOff(p, base!);
  }
  const now = (await update('bookings', id, { price, discount }, db))!;
  await history(db, id, actor, 'price_updated', b.status, b.status, `${b.price == null ? 'Quoted' : `₹${b.price} →`} ₹${price}${note ? `. ${note}` : ''}`);
  await syncPayment(db, id);
  await giveFinishCode(db, id);
  await notifyProfile('customers', b.customer_id, { type: 'booking', title: `Price for ${b.code}: ₹${now.total}`, link: id }, db);
}
async function syncPayment(db: Db, id: string) {
  await db.query(`UPDATE bookings b SET payment_status = CASE WHEN p.net <= 0 AND p.refunds > 0 THEN 'refunded' WHEN p.net <= 0 THEN 'unpaid' WHEN b.total IS NOT NULL AND p.net >= b.total THEN 'paid' ELSE 'partially_paid' END
    FROM (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net, count(*) FILTER (WHERE kind = 'refund') refunds FROM payments WHERE booking_id = $1) p WHERE b.id = $1`, [id]);
}
export const paidSoFar = async (db: Db, id: string) => Number((await one(`SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net FROM payments WHERE booking_id = $1`, [id], db))!.net);
/** What is missing from the full price. Zero while no price is set. */
const unpaid = async (db: Db, b: Row) => Math.max(0, Math.round((Number(b.total ?? 0) - (await paidSoFar(db, b.id))) * 100) / 100);
/**
 * Work has started and everything is paid: the customer gets the code that lets the provider finish the job.
 * If money goes back or the price goes up, the code stops working until the rest is paid.
 */
async function giveFinishCode(db: Db, id: string) {
  const b = await lock(db, id);
  if (b.status !== 'in_progress' || !b.needs_codes) return;
  const due = b.price == null || (await unpaid(db, b)) > 0;
  if (due === !b.finish_code) return;
  const pin = due ? null : String(randomInt(0, 10_000)).padStart(4, '0');
  await update('bookings', id, { finishCode: pin, finishTries: 0, finishLockedUntil: null }, db);
  if (!pin) return;
  await tellCustomer(b, 'code', { pin }, db);
  await notifyProfile('providers', b.provider_id, { type: 'booking', title: `${b.code} is paid`, body: isDelivery(b) ? 'Give them everything, then ask the customer for the 4-digit code in their app and mark it as delivered.' : 'When the work is done, ask the customer for the 4-digit code in their app and finish the job.', link: id }, db);
}
/** The customer reads this code to the provider at the door. Someone else's old code stops working. Customers without an account have nowhere to see it, so they get none. */
async function giveStartCode(db: Db, b: Row, name: string) {
  const pin = (await one('SELECT user_id FROM customers WHERE id = $1', [b.customer_id], db))?.user_id ? String(randomInt(0, 10_000)).padStart(4, '0') : null;
  await update('bookings', b.id, { startCode: pin, startTries: 0, startLockedUntil: null }, db);
  if (pin) await tellCustomer(b, 'startcode', { pin, name }, db);
}
/** Compares the code that the provider typed. The try is counted outside any transaction, so a refused request can never undo it. */
async function checkCode(which: 'start' | 'finish', id: string, typed: string) {
  if (!/^\d{4}$/.test(typed)) throw invalid('code', 'Enter the 4-digit code from the customer');
  const x = await one(`UPDATE bookings SET ${which}_tries = CASE WHEN ${which}_tries >= 4 THEN 0 ELSE ${which}_tries + 1 END, ${which}_locked_until = CASE WHEN ${which}_tries >= 4 THEN now() + interval '10 minutes' END
    WHERE id = $1 AND (${which}_locked_until IS NULL OR ${which}_locked_until <= now()) RETURNING ${which}_code code, ${which}_locked_until locked`, [id]);
  if (!x) throw new AppError(429, 'locked', 'Too many wrong codes. Please try again in 10 minutes.');
  if (x.code !== typed) throw invalid('code', x.locked ? 'Too many wrong codes. Please try again in 10 minutes.' : 'That code is not right. Ask the customer to read it from their app.');
}
export async function checkStartCode(id: string, typed: string) {
  const b = await one('SELECT status, start_code FROM bookings WHERE id = $1', [id]);
  if (b?.status === 'provider_assigned' && b.start_code) await checkCode('start', id, typed); // otherwise setBookingStatus says why it cannot start
}
export async function checkFinishCode(id: string, typed: string) {
  const b = await one('SELECT status, price, finish_code, needs_codes FROM bookings WHERE id = $1', [id]);
  if (b?.status !== 'in_progress' || !b.needs_codes) return; // setBookingStatus says why
  if (b.price == null) throw conflict('Set the final price before completing this booking');
  if (!b.finish_code) throw conflict('The customer has not paid yet. You can finish the job once they have.');
  await checkCode('finish', id, typed);
}
/** What the customer has to pay now: the advance to book, the rest once the work has started, or the late fee once it is cancelled. */
export async function amountDue(db: Db, b: Row) {
  const owed = b.advance_waiting ? b.advance : ['cancelled', 'rejected'].includes(b.status) ? b.cancellation_fee : ['in_progress', 'completed'].includes(b.status) ? b.total : null;
  return Math.max(0, Math.round((Number(owed ?? 0) - (await paidSoFar(db, b.id))) * 100) / 100);
}
export async function recordPayment(db: Db, id: string, p: { kind: 'payment' | 'refund'; amount: number; method: string; reference: string; keptByProvider?: boolean }, actor: Actor) {
  const b = await lock(db, id);
  const net = await paidSoFar(db, id);
  if (p.kind === 'refund') {
    const going = p.method === 'gateway' ? 0 : Number((await one(`SELECT coalesce(sum(amount), 0) n FROM refunds WHERE booking_id = $1 AND status = 'open'`, [id], db))!.n), left = Math.round((net - going) * 100) / 100; // what Cashfree already sent always counts
    if (p.method !== 'gateway' && p.amount > left) throw invalid('amount', left > 0 ? `Only ₹${left} can be returned` : net > 0 ? 'An online refund is already on its way' : 'Nothing has been paid yet');
  } else if (p.method !== 'gateway') { // money that already arrived online always counts, even if the price changed meanwhile
    const due = (['cancelled', 'rejected'].includes(b.status) ? b.cancellation_fee : b.total) as number | null;
    if (due == null) throw conflict('Set the price before recording a payment');
    if (p.amount > Math.round((due - net) * 100) / 100) throw invalid('amount', due - net > 0 ? `Only ₹${Math.round((due - net) * 100) / 100} is due` : 'Nothing is due on this booking');
  }
  const saved = await insert('payments', { bookingId: id, ...p, recordedBy: actor.id }, db);
  if (p.method === 'wallet') await insert('customer_wallet_entries', { customerId: b.customer_id, bookingId: id, kind: p.kind === 'payment' ? 'used' : 'returned', amount: p.kind === 'payment' ? -p.amount : p.amount }, db);
  await syncPayment(db, id);
  await history(db, id, actor, 'payment', b.status, b.status, `${p.kind === 'refund' ? 'Refunded' : 'Received'} ₹${p.amount} ${p.method === 'gateway' ? 'online' : p.method === 'wallet' ? `${p.kind === 'refund' ? 'to' : 'from'} the wallet` : `by ${label(p.method)}`}${p.reference ? ` (${p.reference})` : ''}`);
  if (!b.needs_codes && b.status === 'in_progress' && p.kind === 'payment' && b.total != null && net < b.total && net + p.amount >= b.total) await notifyProfile('providers', b.provider_id, { type: 'booking', title: `${b.code} is paid`, body: 'When the work is done, finish the job.', link: id }, db);
  if (b.advance_waiting && p.kind === 'payment' && net + p.amount >= b.advance) await advancePaid(db, b);
  await giveFinishCode(db, id);
  await settle(db, id); // money that comes or goes after the job was finished
  await issueBill(db, id);
  return saved.id as string;
}
/** From here on it is a real booking: the office sees it and the phones of nearby providers start to ring. */
async function advancePaid(db: Db, b: Row) {
  const x = (await one(`SELECT c.full_name, ${jobNameOf()} AS name FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE b.id = $1`, [b.id], db))!;
  const now = b.status === 'requested' && together(await servicesOf(b.id, db)).confirmation_type === 'instant';
  const { date, time } = rightNow(); // an order from a shop is on its way from the moment it is paid
  await update('bookings', b.id, { ...(b.instant && { scheduledDate: date, startTime: time, endTime: endTime(time, together(await servicesOf(b.id, db))) }), advanceWaiting: false, rings: true, ringNextAt: new Date(), status: now ? 'confirmed' : undefined }, db);
  if (now) await history(db, b.id, { id: null, name: 'Shaan', type: 'system' }, 'status_changed', b.status, 'confirmed', 'Advance paid');
  await notifyTeam('bookings.manage', { type: 'booking', title: `New ${isDelivery(b) ? 'order' : 'booking'} ${b.code}`, body: `${x.full_name} ${isDelivery(b) ? 'ordered' : 'booked'} ${x.name}`, link: `/bookings/${b.id}` }, db);
}
/** Nobody waits for a booking whose advance never came. */
export async function dropUnpaid(db: Db, id: string) {
  const b = await lock(db, id);
  if (!b.advance_waiting) return;
  await update('bookings', id, { status: 'cancelled', cancelReason: 'The advance was not paid in time', cancelledBy: 'admin', advanceWaiting: false }, db);
  await history(db, id, { id: null, name: 'Shaan', type: 'system' }, 'status_changed', b.status, 'cancelled', 'The advance was not paid in time');
  await askRefund(db, b, 0);
  await tellCustomer(b, 'unpaid', {}, db);
}
