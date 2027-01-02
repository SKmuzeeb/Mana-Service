// Signed-in workflows for the future customer and provider apps. Every query is scoped to the caller's own profile.
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, rows, tx, update, Where, type Row } from '../db.ts';
import { conflict, forbidden, invalid, notFound } from '../errors.ts';
import { chooseKind, oneKind } from '../lib/kinds.ts';
import { csvList, isoDate, limit, listQuery, optEmail, optText, Page, phone, route, text, time, uuid } from '../http.ts';
import { notifyProfile, notifyTeam } from '../lib/activity.ts';
import { advanceFor, extrasFor, sumUp, linesOf, priceOf, servicesOf, together, amountDue, callOthers, checkFinishCode, checkStartCode, createBooking, customerOptions, findDiscount, history, lock, paidSoFar, recordPayment, rescheduleBooking, sameBooking, setBookingStatus, type Actor } from '../lib/booking.ts';
import { verifyPassword } from '../lib/crypto.ts';
import { customerBalance } from '../lib/customer-wallet.ts';
import { EVERY, startRepeat } from '../lib/repeats.ts';
import { balanceOf } from '../lib/wallet.ts';
import { canLeave, onTheWay } from '../lib/visits.ts';
import { answerOffer, ringingFor, ringSoon, stillRinging } from '../lib/offers.ts';
import { changeCustomer, phoneForPaying } from '../lib/customer.ts';
import { moveLogin } from '../lib/codes.ts';
import { answers as groupAnswers, DELIVERY, detailsIn, itemsIn, LOOKS_UNTIL } from '../lib/groups.ts';
import { jobName, placeOf, requestLanguage, tr } from '../lib/i18n.ts';
import { bankBody, CAN_WORK, identityBody, providerDetail, saveBank, saveIdentity, setAreas, setAvailability } from './providers.ts';
import { payOnline } from './payments.ts';
import { ISSUE_KINDS, JOB_ISSUE_KINDS } from './customers.ts';
import { getSettings } from '../lib/settings.ts';
import { savePhoto } from '../lib/upload.ts';
import { mailUrgent } from '../lib/urgent.ts';
import { slots } from './services.ts';

const actor = (u: AuthUser): Actor => ({ id: u.id, name: u.name, type: u.type as Actor['type'] });
const listing = listQuery.extend({ lang: z.string().optional(), status: csvList });
/** Providers need the address and notes to do the job, and lose them once it is over. */
const forJob = (col: string, type: string) => (type === 'customer' ? `b.${col}` : `CASE WHEN b.status IN ('provider_assigned','in_progress') THEN b.${col} ELSE '' END ${col}`);
const card = (lang: string, type: 'customer' | 'provider') => `b.id, b.code, b.status, b.payment_status, b.instant, b.scheduled_date, b.start_time, b.end_time, ${forJob('address', type)}, ${forJob('customer_notes', type)}, ${type === 'provider' ? 'coalesce(b.contact_name, (SELECT full_name FROM customers WHERE id = b.customer_id)) customer_name, ' : '(SELECT full_name FROM providers WHERE id = b.provider_id) provider_name, '} (SELECT r.rating FROM reviews r WHERE r.booking_id = b.id AND r.status <> 'hidden') rating, b.completed_at, b.price, b.discount, b.doorstep_fee, b.gst_percent, b.gst, b.total, b.cancel_reason, b.cancellation_fee, b.advance, b.advance_waiting, b.created_at, b.service_id, b.quantity, b.unit, ${DELIVERY} delivery, ${type === 'provider' ? 'b.on_way_at, CASE WHEN b.stall_id IS NULL AND NOT b.salaried THEN b.provider_earning END provider_earning, b.salaried, ' : ''} (SELECT name FROM stalls WHERE id = b.stall_id) stall_name, (SELECT jsonb_build_object('slug', s.slug, 'thumbnail_url', s.thumbnail_url, 'icon', k.icon, 'published', s.status = 'published' AND s.deleted_at IS NULL) FROM services s JOIN service_categories k ON k.id = s.category_id WHERE s.id = b.service_id) service, ${jobName(lang)} service_name, ${placeOf('b.location_id')} place`;
/** Customers see which stall it comes from. Whoever brings it also learns where to collect it. */
const stallIn = (type: string) => `(SELECT jsonb_build_object('id', x.id, 'name', x.name, 'photo_url', x.photo_url${type === 'provider' ? `, 'phone', x.phone, 'address', x.address, 'place', ${placeOf('x.location_id')}` : ''}) FROM stalls x WHERE x.id = b.stall_id${type === 'provider' ? " AND b.status IN ('provider_assigned','in_progress')" : ''})`;
const timeline = `(SELECT coalesce(jsonb_agg(jsonb_build_object('event', h.event, 'from', h.from_status, 'to', h.to_status, 'at', h.created_at) ORDER BY h.id), '[]') FROM booking_status_history h WHERE h.booking_id = b.id AND h.event NOT IN ('on_the_way', 'stall_accepted')) history,
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'sender_type', m.sender_type, 'sender_name', m.sender_name, 'body', m.body, 'created_at', m.created_at) ORDER BY m.created_at), '[]') FROM booking_messages m WHERE m.booking_id = b.id AND NOT m.is_internal) messages, (SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'stage', f.stage, 'url', f.url) ORDER BY f.created_at), '[]') FROM booking_photos f WHERE f.booking_id = b.id) photos`;

const closing = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } } });

/* ---------- both apps ---------- */
for (const type of ['customer', 'provider'] as const) {
  const tag = type === 'customer' ? 'Customer app' : 'Provider app';
  const own = `${type}_id`;
  route('get', `/${type}/notifications`, { tag, summary: 'Own notifications', auth: type }, ({ user }) => rows('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [user!.id]));
  route('post', `/${type}/notifications/read`, { tag, summary: 'Mark all notifications as read', auth: type }, async ({ user }) => { await rows('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [user!.id]); });
  route('get', `/${type}/bookings`, { tag, summary: 'Own bookings', auth: type, query: listing }, async ({ user, query: q, req }) => {
    const w = new Where();
    const lang = w.param(await requestLanguage(req));
    w.add(`b.${own} = ? AND ${lang}::text IS NOT NULL`, user!.profileId).when(q.status?.length, 'b.status = ANY(?)', q.status);
    const [data, total] = await Promise.all([rows(`SELECT ${card(lang, type)} FROM bookings b ${w.sql} ORDER BY ${q.sort === 'soonest' ? 'b.scheduled_date, b.start_time' : 'b.scheduled_date DESC, b.start_time DESC'}, b.id ${limit(q)}`, w.values), one(`SELECT count(*) n FROM bookings b ${w.sql}`, w.values)]);
    return new Page(data, q, total!.n);
  });
  // The other party's phone number appears only while the job is open.
  const other = type === 'customer' ? `(SELECT jsonb_build_object('name', p.full_name, 'photo_url', p.photo_url, 'rating_avg', p.rating_avg, 'rating_count', p.rating_count, 'phone', CASE WHEN b.status IN ('provider_assigned','in_progress') THEN p.phone END) FROM providers p WHERE p.id = b.provider_id) provider, EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id) reviewed, (EXISTS (SELECT 1 FROM job_offers o WHERE o.booking_id = b.id AND o.status = 'ringing') OR b.provider_id IS NULL AND b.rings AND b.office_told_at IS NULL AND b.status IN ('requested','pending_confirmation','confirmed') AND ${LOOKS_UNTIL} > localtimestamp) calling, b.reschedule_count, b.repeat_id, (SELECT r.every FROM booking_repeats r WHERE r.id = b.repeat_id AND r.status = 'active') repeats, b.stall_answer, b.start_code, b.needs_codes, b.contact_name, b.contact_phone, b.on_way_at, b.finish_code, b.completed_at finished_at, EXISTS (SELECT 1 FROM customer_issues i WHERE i.booking_id = b.id AND i.redo) redo_asked, (SELECT jsonb_build_object('number', l.number, 'token', l.token) FROM bills l WHERE l.booking_id = b.id) bill,
    (SELECT jsonb_build_object('rating', r.rating, 'comment', r.comment, 'admin_response', r.admin_response) FROM reviews r WHERE r.booking_id = b.id) review, (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'subject', i.subject, 'status', i.status, 'resolution', i.resolution) ORDER BY i.created_at), '[]') FROM customer_issues i WHERE i.booking_id = b.id AND i.raised_by = 'customer') issues`
    : `(SELECT jsonb_build_object('name', coalesce(b.contact_name, c.full_name), 'phone', CASE WHEN b.status IN ('provider_assigned','in_progress') THEN coalesce(b.contact_phone, c.phone) END, 'booked_by', CASE WHEN b.contact_name IS NOT NULL THEN c.full_name END) FROM customers c WHERE c.id = b.customer_id) customer, CASE WHEN b.status IN ('provider_assigned','in_progress') THEN b.latitude END latitude, CASE WHEN b.status IN ('provider_assigned','in_progress') THEN b.longitude END longitude, b.ready_at, ${canLeave} can_leave, b.needs_codes finish_needs_code, CASE WHEN b.needs_codes THEN b.finish_code IS NOT NULL ELSE b.status = 'in_progress' AND b.total IS NOT NULL AND b.total <= (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) FROM payments WHERE booking_id = b.id) END finish_ready, b.start_code IS NOT NULL start_needs_code, (SELECT jsonb_build_object('rating', r.rating, 'comment', r.comment) FROM reviews r WHERE r.booking_id = b.id AND r.status <> 'hidden') review, (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'subject', i.subject, 'status', i.status, 'resolution', i.resolution) ORDER BY i.created_at), '[]') FROM customer_issues i WHERE i.booking_id = b.id AND i.raised_by = 'provider' AND i.provider_id = b.provider_id) issues`;
  route('get', `/${type}/bookings/:id`, { tag, summary: 'One of their own bookings', auth: type }, async ({ user, params, req }) => {
    const b = await one(`SELECT ${card('$3', type)}, ${type === 'customer' ? detailsIn('b.details', '$3') : `CASE WHEN b.status IN ('provider_assigned','in_progress') THEN ${detailsIn('b.details', '$3')} ELSE '[]' END`} details, ${itemsIn('$3', type === 'customer' ? 'true' : `b.status IN ('provider_assigned','in_progress')`)} items, ${other}, ${stallIn(type)} stall, ${timeline} FROM bookings b WHERE b.id = $1 AND b.${own} = $2`, [params.id, user!.profileId, await requestLanguage(req)]);
    if (!b) throw notFound('Booking');
    b.paid = await tx((db) => paidSoFar(db, b.id));
    return type === 'customer' ? { ...b, pay_now: (await payOnline()) ? await tx((db) => amountDue(db, b)) : 0, due: await tx((db) => amountDue(db, b)), wallet: await tx((db) => customerBalance(db, user!.profileId!)), ...customerOptions(b, together(await servicesOf(b.id))), redo_until: await redoUntil(b) } : b;
  });
  route('post', `/${type}/bookings/:id/messages`, { tag, summary: 'Send a message on a booking', auth: type, body: z.object({ body: text(2000, 'Message') }) }, async ({ user, params, body: b }) => {
    const x = await one(`SELECT code, status, customer_id, provider_id FROM bookings WHERE id = $1 AND ${own} = $2`, [params.id, user!.profileId]);
    if (!x) throw notFound('Booking');
    if (['completed', 'cancelled', 'rejected'].includes(x.status)) throw conflict('This booking is over, so messages are closed. For help, open a ticket.');
    await insert('booking_messages', { bookingId: params.id, senderType: type, senderName: user!.name, senderId: user!.id, body: b.body });
    const n = { type: 'message', title: `Message about ${x.code}`, body: b.body.slice(0, 140) };
    await notifyTeam('bookings.manage', { ...n, link: `/bookings/${params.id}` });
    if (type === 'customer') await notifyProfile('providers', x.provider_id, { ...n, link: params.id }); else await notifyProfile('customers', x.customer_id, { ...n, link: params.id });
  });
}

/* ---------- customer app ---------- */
const c = 'Customer app';
const mine = async (user: AuthUser, id: string) => { if (!(await one('SELECT 1 FROM bookings WHERE id = $1 AND customer_id = $2', [id, user.profileId]))) throw notFound('Booking'); };
const customer = (id: string | null) => one(`SELECT c.id, c.full_name, c.phone, c.email, c.address, c.location_id, ${placeOf('c.location_id')} place, c.status, c.created_at, (SELECT u.password_hash IS NOT NULL FROM users u WHERE u.id = c.user_id) has_password FROM customers c WHERE c.id = $1`, [id]);
route('get', '/customer/me', { tag: c, summary: 'Own profile', auth: 'customer' }, ({ user }) => customer(user.profileId));
route('patch', '/customer/me', { tag: c, summary: 'Update own profile', auth: 'customer', body: z.object({ fullName: text(100, 'Name').optional(), phone: z.union([z.literal('').transform(() => null), phone]).nullish(), email: optEmail, address: z.string().trim().max(300).optional(), locationId: uuid.nullish(), language: z.enum(['en', 'te', 'hi']).optional() }) }, ({ user, body: b }) => tx(async (db) => {
  const { language, ...rest } = b;
  await changeCustomer(user, rest, db);
  await update('users', user.id, { language, fullName: b.fullName }, db);
}).then(() => customer(user.profileId)));
const spot = { latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) };
const booking = z.object({ latitude: spot.latitude.nullish(), longitude: spot.longitude.nullish(), serviceId: uuid.optional(), hours: z.number().min(0.5).max(24).nullish(), quantity: z.number().positive().max(10_000).nullish(), answers: groupAnswers, /** A basket, instead of `serviceId`. */ items: z.array(z.object({ serviceId: uuid, quantity: z.number().positive().max(10_000), answers: groupAnswers })).min(1, 'Your basket is empty').max(30, 'Up to 30 things fit in one order').optional(), /** Only for a visit. An order from a shop is brought right away. */ scheduledDate: isoDate.nullish(), startTime: time.nullish(), contactName: z.string().trim().max(100).nullish(), contactPhone: phone.nullish(), locationId: uuid.nullish(), address: optText(300), customerNotes: optText(1000), /** Only for a visit: the same one again and again. */ repeat: z.enum(EVERY).nullish(), phone: phone.nullish(), couponCode: z.string().trim().max(20).nullish() });
const something = <S extends z.ZodType<{ serviceId?: string; items?: unknown[] }>>(s: S) => s.refine((b) => !!b.serviceId || !!b.items?.length, { path: ['serviceId'], message: 'Choose a service' });
route('post', '/customer/quote', { tag: c, summary: 'Price and discount before booking', auth: 'customer', body: something(booking.pick({ serviceId: true, hours: true, quantity: true, answers: true, items: true, couponCode: true })) }, async ({ user, body: b, req, res }) => { const online = await payOnline(); return tx(async (db) => {
  const lines = await linesOf(db, b, false), price = priceOf(lines);
  const offer = await findDiscount(db, lines, user.profileId, b.couponCode);
  res.locals.ok = true;
  const s = together(lines.map((x) => x.s)), sums = sumUp(price, offer?.discount ?? 0, await extrasFor(s)), { total } = sums;
  return { price, discount: offer?.discount ?? 0, ...sums, offer: offer ? (await one('SELECT coalesce(auto_text($1::text, $2), $1) v', [offer.name, await requestLanguage(req)], db))!.v : null, advance: online ? advanceFor(s, total) : 0, items: lines.map((x) => ({ service_id: x.serviceId, price: x.price })) };
}); });
route('post', '/customer/bookings', { tag: c, summary: 'Book a service', auth: 'customer', body: something(booking) }, async ({ user, body: { phone: number, repeat, ...b } }) => {
  const askAdvance = await payOnline();
  const n = { ...b, customerId: user.profileId!, askAdvance };
  const x = await tx(async (db) => {
    if (number) await changeCustomer(user, { phone: number }, db);
    const made = (await sameBooking(db, n)) ?? await createBooking(db, n, actor(user));
    if (made.advance_waiting) await phoneForPaying(user, null, db); // refused here, nothing is booked
    if (repeat) await startRepeat(db, made, n, repeat);
    return made;
  });
  ringSoon();
  return { id: x.id, code: x.code, status: x.status, price: x.price, discount: x.discount, total: x.total, advance: x.advance };
});
/* Addresses they keep, for themselves and for people they book for. */
const address = z.object({ /** Only when they gave it a name. */ label: optText(30), locationId: uuid, address: text(200, 'Address'), landmark: optText(80), contactName: z.string().trim().max(100).transform((x) => x || null).nullish(), contactPhone: z.union([z.literal('').transform(() => null), phone]).nullish(), latitude: spot.latitude.nullish(), longitude: spot.longitude.nullish() })
  .refine((a) => !a.contactName || a.contactPhone, { path: ['contactPhone'], message: 'Enter their mobile number' })
  .transform((a) => ({ ...a, contactName: a.contactName ?? null, contactPhone: a.contactPhone ?? null, latitude: a.latitude ?? null, longitude: a.latitude == null ? null : a.longitude ?? null }));
const addresses = (id: string) => rows(`SELECT a.id, a.label, a.location_id, l.name place, a.address, a.landmark, a.contact_name, a.contact_phone, a.latitude, a.longitude FROM customer_addresses a JOIN locations l ON l.id = a.location_id WHERE a.customer_id = $1 ORDER BY a.created_at`, [id]);
const knownPlace = async (id: string) => { if (!(await one('SELECT 1 FROM locations WHERE id = $1', [id]))) throw invalid('locationId', 'Choose your village, town or city'); };
route('get', '/customer/addresses', { tag: c, summary: 'Saved addresses', auth: 'customer' }, ({ user }) => addresses(user.profileId!));
route('post', '/customer/addresses', { tag: c, summary: 'Save an address, also of someone they book for', auth: 'customer', body: address }, async ({ user, body: b }) => {
  await knownPlace(b.locationId);
  return tx(async (db) => {
    await db.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [user.profileId]);
    const same = await one('SELECT id FROM customer_addresses WHERE customer_id = $1 AND location_id = $2 AND lower(address) = lower($3) AND lower(label) = lower($4)', [user.profileId, b.locationId, b.address, b.label ?? ''], db); // tapped twice
    if (same) return update('customer_addresses', same.id, { ...b, updatedAt: new Date() }, db);
    if ((await one('SELECT count(*) n FROM customer_addresses WHERE customer_id = $1', [user.profileId], db))!.n >= 20) throw conflict('You can keep up to 20 addresses. Remove one first.');
    return insert('customer_addresses', { ...b, customerId: user.profileId }, db);
  });
});
const myAddress = async (user: AuthUser, id: string) => { if (!uuid.safeParse(id).success || !(await one('SELECT 1 FROM customer_addresses WHERE id = $1 AND customer_id = $2', [id, user.profileId]))) throw notFound('Address'); };
route('put', '/customer/addresses/:id', { tag: c, summary: 'Change a saved address', auth: 'customer', body: address }, async ({ user, params, body: b }) => { await myAddress(user, params.id!); await knownPlace(b.locationId); return update('customer_addresses', params.id!, { ...b, updatedAt: new Date() }); });
route('delete', '/customer/addresses/:id', { tag: c, summary: 'Remove a saved address', auth: 'customer' }, async ({ user, params }) => { await myAddress(user, params.id!); await rows('DELETE FROM customer_addresses WHERE id = $1', [params.id]); });
route('post', '/customer/bookings/:id/cancel', { tag: c, summary: 'Cancel, following the service\'s cancellation rules', auth: 'customer', body: z.object({ reason: text(500, 'Reason') }) }, async ({ user, params, body: b }) => { await mine(user, params.id!); await tx((db) => setBookingStatus(db, params.id!, 'cancelled', actor(user), b.reason)); ringSoon(); });
route('post', '/customer/bookings/:id/reschedule', { tag: c, summary: 'Reschedule, following the service\'s rules', auth: 'customer', body: z.object({ scheduledDate: isoDate, startTime: time }) }, async ({ user, params, body: b }) => { await mine(user, params.id!); await tx((db) => rescheduleBooking(db, params.id!, b.scheduledDate, b.startTime, actor(user))); ringSoon(); });
route('post', '/customer/bookings/:id/review', { tag: c, summary: 'Rate a completed booking, once', auth: 'customer', body: z.object({ rating: z.number().int().min(1).max(5), comment: optText(2000) }) }, async ({ user, params, body: b }) => {
  const x = await one('SELECT * FROM bookings WHERE id = $1 AND customer_id = $2', [params.id, user.profileId]);
  if (!x) throw notFound('Booking');
  if (x.status !== 'completed') throw conflict('You can review a booking once it is completed');
  const r = await insert('reviews', { bookingId: x.id, customerId: x.customer_id, serviceId: x.service_id, providerId: x.provider_id, ...b });
  if (b.rating <= 2) await notifyTeam('reviews.moderate', { type: 'review', title: `${b.rating}-star review on ${x.code}`, body: b.comment.slice(0, 140), link: '/reviews?rating=1,2' });
  return { id: r.id };
});
route('post', '/customer/issues', { tag: c, summary: 'Report a problem', auth: 'customer', body: z.object({ kind: z.enum(ISSUE_KINDS).default('other'), subject: text(150, 'Subject'), description: optText(3000), bookingId: uuid.nullish() }) }, async ({ user, body: b }) => {
  if (b.bookingId) await mine(user, b.bookingId);
  const about = b.bookingId ? await one('SELECT b.code, b.provider_id, p.full_name FROM bookings b LEFT JOIN providers p ON p.id = b.provider_id WHERE b.id = $1', [b.bookingId]) : undefined;
  const i = await insert('customer_issues', { customerId: user.profileId, ...b, providerId: about?.provider_id ?? null });
  await notifyTeam('tickets.manage', { type: 'issue', title: b.kind === 'provider' && about?.full_name ? `New ticket about ${about.full_name}` : 'New ticket from a customer', body: [about?.code, b.subject].filter(Boolean).join(': '), link: `/tickets?ticket=${i.id}` });
  return { id: i.id, status: i.status };
});

/** Until when the work can be done again for free. Nothing for deliveries, for unfinished or unpriced work, or when the office switched it off. */
async function redoUntil(b: Row) {
  const { redoDays } = await getSettings();
  if (!redoDays || b.status !== 'completed' || b.delivery || !b.price || !b.finished_at || b.redo_asked) return null;
  const end = new Date(new Date(b.finished_at).getTime() + redoDays * 86_400_000);
  return end > new Date() ? end.toISOString() : null;
}
route('post', '/customer/bookings/:id/redo', { tag: c, summary: 'Ask for the work to be done again for free, once, within the days that the office promises', auth: 'customer', body: z.object({ reason: text(1000, 'What was not good') }) }, async ({ user, params, body: b }) => {
  const x = await one(`SELECT b.id, b.code, b.status, b.price, b.provider_id, b.completed_at finished_at, ${DELIVERY} delivery, EXISTS (SELECT 1 FROM customer_issues i WHERE i.booking_id = b.id AND i.redo) redo_asked FROM bookings b WHERE b.id = $1 AND b.customer_id = $2`, [params.id, user.profileId]);
  if (!x) throw notFound('Booking');
  if (x.redo_asked) throw conflict('You have already asked for this. Our office will call you.');
  if (!(await redoUntil(x))) throw conflict('The time for a free redo is over. You can still report a problem.');
  const i = await insert('customer_issues', { customerId: user.profileId, bookingId: x.id, providerId: x.provider_id, kind: 'quality', subject: 'Free redo asked', description: b.reason, redo: true });
  await notifyTeam('tickets.manage', { type: 'issue', title: `Free redo asked for ${x.code}`, body: b.reason.slice(0, 140), link: `/tickets?ticket=${i.id}` });
  return { id: i.id, status: i.status };
});
route('get', '/customer/issues', { tag: c, summary: 'Own tickets and our answers', auth: 'customer' }, async ({ user, req }) => rows(`SELECT i.id, i.kind, i.subject, i.description, i.status, i.resolution, i.resolved_at, i.created_at, i.booking_id, b.code booking_code, ${jobName('$2')} service_name FROM customer_issues i LEFT JOIN bookings b ON b.id = i.booking_id WHERE i.customer_id = $1 AND i.raised_by = 'customer' ORDER BY i.status = 'resolved', i.created_at DESC LIMIT 100`, [user.profileId, await requestLanguage(req)]));

/* ---------- provider app ---------- */
const p = 'Provider app';
const working = (u: AuthUser) => { if (!CAN_WORK.includes(u.profileStatus!)) throw forbidden(u.profileStatus === 'pending' ? 'Your application is still being reviewed' : 'Your account is not active'); };
/** Pausing new jobs must not strand the ones already taken, so a paused provider can still work on them. */
const job = async (user: AuthUser, id: string) => { if (user.profileStatus !== 'inactive') working(user); if (!(await one('SELECT 1 FROM bookings WHERE id = $1 AND provider_id = $2', [id, user.profileId]))) throw notFound('Booking'); };
route('get', '/provider/me', { tag: p, summary: 'Own profile, services, areas and hours', auth: 'provider' }, async ({ user, req }) => ({ ...(await providerDetail(user.profileId!, undefined, await requestLanguage(req))), ...(await one('SELECT password_hash IS NOT NULL has_password FROM users WHERE id = $1', [user.id])) }));
route('patch', '/provider/me', { tag: p, summary: 'Update own profile', auth: 'provider', body: z.object({ fullName: text(100, 'Name').optional(), email: optEmail, bio: z.string().trim().max(1000).optional(), address: z.string().trim().max(300).optional(), locationId: uuid.nullish(), experienceYears: z.number().int().min(0).max(70).optional(), travelKm: z.number().int().min(5).max(200).optional(), areaIds: z.array(uuid).max(500).optional(), availability: slots.optional(), anyTime: z.boolean().optional(), language: z.enum(['en', 'te', 'hi']).optional() }) }, ({ user, body: b, req }) => tx(async (db) => {
  const { areaIds, availability, anyTime, language, ...rest } = b;
  const before = (await one('SELECT * FROM providers WHERE id = $1 FOR UPDATE', [user.profileId], db))!, after = await update('providers', user.profileId!, rest, db);
  if (b.email !== undefined && after && !after.email) throw invalid('email', 'We need your email address, because it gets the code when you forget your password');
  if (after) await moveLogin('provider', before, after, db, 'self');
  await update('users', user.id, { language, fullName: b.fullName }, db);
  if (areaIds) await setAreas(user.profileId!, areaIds, db);
  await setAvailability(user.profileId!, availability, anyTime, db);
  return { ...(await providerDetail(user.profileId!, db, await requestLanguage(req))), ...(await one('SELECT password_hash IS NOT NULL has_password FROM users WHERE id = $1', [user.id], db)) };
}));
route('put', '/provider/me/kind', { tag: p, summary: 'Choose service work or deliveries. Once approved, only the office can change it.', auth: 'provider', body: z.object({ kind: z.enum(['visit', 'goods']) }) }, async ({ user, body: b }) => { await tx((db) => chooseKind(user.profileId!, b.kind, db)); });
route('get', '/provider/delivery', { tag: p, summary: 'For people on a salary: deliveries, cash to hand in and salary received', auth: 'provider' }, async ({ user }) => ({
  ...(await one(`SELECT count(*) FILTER (WHERE completed_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')) today, count(*) FILTER (WHERE completed_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')) AS "month", count(*) total FROM bookings WHERE provider_id = $1 AND status = 'completed' AND salaried`, [user.profileId])),
  cash: Math.max(0, -(await tx((db) => balanceOf(db, user.profileId!)))), salary: await rows('SELECT id, month, amount, created_at FROM salary_payments WHERE provider_id = $1 ORDER BY month DESC, created_at DESC LIMIT 12', [user.profileId]),
}));
route('post', '/provider/bookings/:id/cash', { tag: p, summary: 'The customer paid the delivery person in cash at the door', auth: 'provider', body: z.object({ amount: z.number().positive() }) }, async ({ user, params, body: b, res }) => { res.locals.ok = true; await job(user, params.id!); return tx(async (db) => {
  const x = await lock(db, params.id!), due = await amountDue(db, x);
  if (!x.salaried) throw conflict('Only deliveries can be paid to you in cash. Please ask the customer to pay in the app or call our office');
  if (x.status !== 'in_progress') throw conflict('Start the delivery first');
  if (due <= 0) throw conflict('This order is already paid');
  if (Math.abs(b.amount - due) > 0.001) throw invalid('amount', `The customer has to pay ₹${due}`); // the price changed since their page was opened
  await recordPayment(db, x.id, { kind: 'payment', amount: due, method: 'cash', reference: '', keptByProvider: true }, actor(user));
  await notifyProfile('customers', x.customer_id, { type: 'booking', title: `You paid ₹${due} in cash for ${x.code}`, link: x.id }, db);
  return { amount: due };
}); });
/** The words the office reads. Providers see them in their own language. */
const JOB_ISSUES: Record<(typeof JOB_ISSUE_KINDS)[number], string> = { no_answer: 'Customer is not responding', low_price: 'Customer wants to pay less', behaviour: 'Customer misbehaved', address: 'Wrong address or work', payment: 'Problem with payment', app: 'Problem with the app', other: 'Something else' };
route('post', '/provider/issues', { tag: p, summary: 'Report a problem with a job or its customer to the office. The customer never sees it.', auth: 'provider', body: z.object({ kind: z.enum(JOB_ISSUE_KINDS), description: optText(3000), bookingId: uuid.nullish() }).refine((b) => b.kind !== 'other' || b.description, { path: ['description'], message: 'Tell us what happened' }) }, async ({ user, body: b }) => {
  const x = b.bookingId ? await one('SELECT b.id, b.code, b.customer_id, c.full_name, c.phone FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE b.id = $1 AND b.provider_id = $2', [b.bookingId, user.profileId]) : undefined;
  if (b.bookingId && !x) throw notFound('Booking');
  const subject = JOB_ISSUES[b.kind], urgent = b.kind === 'behaviour';
  const i = await tx(async (db) => {
    await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [user.profileId]); // two taps make one ticket
    if (await one(`SELECT 1 FROM customer_issues WHERE provider_id = $1 AND raised_by = 'provider' AND kind = $2 AND booking_id IS NOT DISTINCT FROM $3::uuid AND status <> 'resolved' AND created_at > now() - interval '1 day' AND ($2 <> 'other' OR description = $4)`, [user.profileId, b.kind, b.bookingId ?? null, b.description], db)) throw conflict('You already told us about this. Our office is on it.');
    const made = await insert('customer_issues', { raisedBy: 'provider', providerId: user.profileId, customerId: x?.customer_id ?? null, bookingId: x?.id ?? null, kind: b.kind, subject, description: b.description }, db);
    await notifyTeam('tickets.manage', { type: 'issue', title: `${urgent ? 'URGENT: ' : ''}${user.name}: ${subject}`, body: [x?.code, x && `Customer ${x.full_name}`, b.description].filter(Boolean).join(' · ').slice(0, 300), link: `/tickets?ticket=${made.id}` }, db);
    return made;
  });
  if (urgent) void mailUrgent({ id: i.id, subject, name: user.name, phone: user.phone, code: x?.code, customer: x?.full_name, customerPhone: x?.phone, text: b.description });
  return { id: i.id, status: i.status };
});
route('get', '/provider/issues', { tag: p, summary: 'Own reports and our answers', auth: 'provider' }, async ({ user, req }) => rows(`SELECT i.id, i.kind, i.subject, i.description, i.status, i.resolution, i.resolved_at, i.created_at, CASE WHEN b.provider_id = i.provider_id THEN i.booking_id END booking_id, b.code booking_code, ${jobName('$2')} service_name FROM customer_issues i LEFT JOIN bookings b ON b.id = i.booking_id WHERE i.provider_id = $1 AND i.raised_by = 'provider' ORDER BY i.status = 'resolved', i.created_at DESC LIMIT 100`, [user.profileId, await requestLanguage(req)]));
route('post', '/provider/me/activity', { tag: p, summary: 'Start or stop taking new jobs', auth: 'provider', body: z.object({ active: z.boolean() }) }, async ({ user, body: b }) => {
  if (!['approved', 'active', 'inactive'].includes(user.profileStatus!)) working(user);
  await update('providers', user.profileId!, { status: b.active ? 'active' : 'inactive' });
  ringSoon();
});
route('put', '/provider/me/identity', { tag: p, summary: 'Submit an identity document for verification', auth: 'provider', body: identityBody }, async ({ user, body: b }) => { await saveIdentity(user.profileId!, b); await notifyTeam('providers.approve', { type: 'provider', title: 'Identity document submitted', body: user.name, link: `/providers/${user.profileId}` }); });
route('put', '/provider/me/bank', { tag: p, summary: 'Save own bank details', auth: 'provider', body: bankBody }, async ({ user, body: b }) => tx(async (db) => {
  await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [user.profileId]);
  if (await one(`SELECT 1 FROM withdrawals WHERE provider_id = $1 AND status = 'requested'`, [user.profileId], db)) throw conflict('A withdrawal is waiting to be sent to your saved account. Cancel it first, then change the account.');
  await saveBank(user.profileId!, b, db);
}));
route('post', '/provider/services/:serviceId', { tag: p, summary: 'Ask to offer a service', auth: 'provider' }, async ({ user, params }) => {
  const s = await one(`SELECT id, provider_approval_required FROM services WHERE id = $1 AND status = 'published' AND deleted_at IS NULL AND allow_providers AND category_live(category_id)`, [params.serviceId]);
  if (!s) throw invalid('serviceId', 'This service is not open to providers');
  const r = await tx(async (db) => {
    await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [user.profileId]);
    const made = await insert('provider_services', { providerId: user.profileId, serviceId: s.id, status: s.provider_approval_required ? 'pending' : 'approved', source: 'provider' }, db, 'ON CONFLICT (provider_id, service_id) DO UPDATE SET status = provider_services.status RETURNING *');
    await oneKind([user.profileId!], db);
    return made;
  });
  if (r.status === 'pending') await notifyTeam('providers.approve', { type: 'provider', title: `${user.name} asked to offer a service`, link: `/providers/${user.profileId}` });
  return { status: r.status };
});
route('put', '/provider/services', { tag: p, summary: 'Set all services this provider offers. New ones may need approval.', auth: 'provider', body: z.object({ serviceIds: z.array(uuid).max(300) }) }, async ({ user, body: b }) => tx(async (db) => {
  await db.query('SELECT 1 FROM providers WHERE id = $1 FOR UPDATE', [user.profileId]);
  // Their list does not show what is switched off, so that stays, unless they now do the other kind of work.
  await db.query('DELETE FROM provider_services ps USING services s WHERE s.id = ps.service_id AND ps.provider_id = $1 AND NOT ps.service_id = ANY($2) AND (category_live(s.category_id) OR service_kind(s.id) <> ALL (SELECT service_kind(x) FROM unnest($2::uuid[]) x WHERE service_kind(x) IS NOT NULL) AND cardinality($2::uuid[]) > 0)', [user.profileId, b.serviceIds]);
  const added = await rows(`INSERT INTO provider_services (provider_id, service_id, status, source) SELECT $1, s.id, CASE WHEN s.provider_approval_required THEN 'pending' ELSE 'approved' END, 'provider' FROM services s WHERE s.id = ANY($2) AND s.status = 'published' AND s.deleted_at IS NULL AND s.allow_providers AND category_live(s.category_id) ON CONFLICT (provider_id, service_id) DO NOTHING RETURNING status`, [user.profileId, b.serviceIds], db);
  await oneKind([user.profileId!], db);
  const waiting = added.filter((x) => x.status === 'pending').length;
  if (waiting) await notifyTeam('providers.approve', { type: 'provider', title: `${user.name} asked to offer ${waiting} services`, link: `/providers/${user.profileId}` }, db);
  return { added: added.length, waiting };
}));
route('delete', '/provider/services/:serviceId', { tag: p, summary: 'Stop offering a service', auth: 'provider' }, async ({ user, params }) => { await rows('DELETE FROM provider_services WHERE provider_id = $1 AND service_id = $2', [user.profileId, params.serviceId]); });
route('post', '/provider/bookings/:id/start', { tag: p, summary: 'Start work with the code that the customer got when the job was accepted', auth: 'provider', body: z.object({ code: z.string().trim().max(10).default('') }) }, async ({ user, params, body: b }) => { await job(user, params.id!); await checkStartCode(params.id!, b.code); await tx((db) => setBookingStatus(db, params.id!, 'in_progress', actor(user))); ringSoon(); });
route('post', '/provider/bookings/:id/on-way', { tag: p, summary: 'Tell the customer that they have left for the job', auth: 'provider' }, async ({ user, params }) => { await job(user, params.id!); await onTheWay(params.id!, user.profileId!, actor(user)); });
route('post', '/provider/bookings/:id/complete', { tag: p, summary: 'Finish work with the code that the customer got after paying', auth: 'provider', body: z.object({ code: z.string().trim().max(10).default('') }) }, async ({ user, params, body: b }) => { await job(user, params.id!); await checkFinishCode(params.id!, b.code); await tx((db) => setBookingStatus(db, params.id!, 'completed', actor(user))); ringSoon(); });
const PHOTOS_EACH = 3;
route('post', '/provider/bookings/:id/photos', { tag: p, summary: 'Add a photo of the work, before or after (multipart field `file`, best no larger than 1080 pixels). Up to 3 of each.', auth: 'provider', query: z.object({ stage: z.enum(['before', 'after']) }) }, async ({ user, params, query: { stage }, req, res }) => {
  await job(user, params.id!);
  const x = (await one('SELECT status, (SELECT count(*)::int FROM booking_photos f WHERE f.booking_id = b.id AND f.stage = $2) n FROM bookings b WHERE b.id = $1', [params.id, stage]))!;
  if (!(stage === 'before' ? ['provider_assigned', 'in_progress'] : ['in_progress']).includes(x.status)) throw conflict('Photos can be added only while the job is open.');
  if (x.n >= PHOTOS_EACH) throw conflict('You can add up to 3 photos. Remove one first.');
  const { url } = await savePhoto(req, res), f = await insert('booking_photos', { bookingId: params.id, stage, url });
  return { id: f.id, stage, url };
});
route('delete', '/provider/bookings/:id/photos/:photo', { tag: p, summary: 'Remove a photo of the work while the job is open', auth: 'provider' }, async ({ user, params }) => {
  await job(user, params.id!);
  const [f] = await rows(`DELETE FROM booking_photos f USING bookings b WHERE f.id = $1 AND f.booking_id = $2 AND b.id = f.booking_id AND b.status IN ('provider_assigned','in_progress') RETURNING f.url`, [params.photo, params.id]);
  if (!f) throw notFound('Photo');
  await rows('DELETE FROM files WHERE name = $1', [f.url.slice('/uploads/'.length)]);
});
route('post', '/provider/bookings/:id/decline', { tag: p, summary: 'Hand a job back before starting it', auth: 'provider', body: z.object({ reason: text(500, 'Reason') }) }, async ({ user, params, body: b }) => {
  await job(user, params.id!);
  await tx(async (db) => {
    const x = await lock(db, params.id!);
    if (x.status !== 'provider_assigned') throw conflict('Only a job that has not started can be declined');
    await update('bookings', x.id, { status: 'confirmed', providerId: null, startCode: null }, db);
    await history(db, x.id, actor(user), 'status_changed', 'provider_assigned', 'confirmed', `Declined: ${b.reason}`);
    await callOthers(db, x.id, user.profileId!);
    await notifyTeam('bookings.manage', { type: 'booking', title: `${user.name} declined ${x.code}`, body: b.reason, link: `/bookings/${x.id}` }, db);
  });
  ringSoon();
});

route('get', '/provider/reviews', { tag: p, summary: 'What customers said about their own work', auth: 'provider', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ user, query: q, req }) => {
  const [data, total] = await Promise.all([
    rows(`SELECT r.id, r.rating, r.comment, r.admin_response, r.created_at, r.booking_id, split_part(c.full_name, ' ', 1) customer_name, ${tr('service', 'name', 'r.service_id', '$2')} service_name FROM reviews r JOIN customers c ON c.id = r.customer_id WHERE r.provider_id = $1 AND r.status <> 'hidden' ORDER BY r.created_at DESC, r.id ${limit(q)}`, [user.profileId, await requestLanguage(req)]),
    one(`SELECT count(*) n FROM reviews WHERE provider_id = $1 AND status <> 'hidden'`, [user.profileId])]);
  return new Page(data, q, total!.n);
});

/* ---------- closing an account ---------- */
// Google Play asks for this in every app that has accounts. What we must keep for our books stays, without the person's name on it.
for (const type of ['customer', 'provider'] as const) route('post', `/${type}/me/delete`, { tag: type === 'customer' ? c : p, summary: 'Delete the own account and personal details, for good', auth: type, use: [closing], body: z.object({ password: z.string().max(128).default('') }) }, async ({ user, body: b }) => {
  const u = (await one('SELECT password_hash FROM users WHERE id = $1', [user.id]))!;
  if (u.password_hash && !(await verifyPassword(u.password_hash, b.password))) throw invalid('password', 'That is not your password');
  await tx(async (db) => {
    const table = `${type}s`, id = user.profileId!;
    await db.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    if (await one(`SELECT 1 FROM bookings WHERE ${type}_id = $1 AND status IN ${type === 'customer' ? "('requested','pending_confirmation','confirmed','provider_assigned','in_progress')" : "('provider_assigned','in_progress')"}`, [id], db)) throw conflict(type === 'customer' ? 'You still have an open booking. Cancel it or wait until it is finished, then delete your account.' : 'You still have an open job. Finish it or give it back, then delete your account.');
    if (type === 'provider') {
      if (await one(`SELECT 1 FROM withdrawals WHERE provider_id = $1 AND status = 'requested'`, [id], db)) throw conflict('A withdrawal is still waiting to be sent. Wait for it or cancel it, then delete your account.');
      const left = await balanceOf(db, id);
      if (left < 0 && (await one(`SELECT 1 FROM providers WHERE id = $1 AND kind = 'goods'`, [id], db))) throw conflict(`You still hold ₹${-left} that customers paid you. Give it to our office first, then delete your account.`);
      if (left > 0) throw conflict(`You still have ₹${left} in your wallet. Withdraw it first, or ask our office to send it.`);
    }
    if (type === 'customer') {
      if (await one(`SELECT 1 FROM withdrawals WHERE customer_id = $1 AND status = 'requested'`, [id], db)) throw conflict('A withdrawal is still waiting to be sent. Wait for it or cancel it, then delete your account.');
      await db.query('DELETE FROM area_requests WHERE phone = (SELECT phone FROM customers WHERE id = $1)', [id]);
      await update('customers', id, { fullName: 'Deleted customer', phone: null, email: null, address: '', locationId: null, notes: '', status: 'inactive', inviteCode: null, userId: null }, db);
      await db.query(`UPDATE bills SET details = jsonb_set(details, '{customer}', '{"name": "Deleted customer", "address": ""}') WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id = $1)`, [id]);
      await db.query(`UPDATE bookings SET address = '', customer_notes = '', latitude = NULL, longitude = NULL, details = '[]', contact_name = NULL, contact_phone = NULL WHERE customer_id = $1`, [id]);
      for (const t of ['customer_addresses', 'booking_repeats', 'customer_payment_details']) await db.query(`DELETE FROM ${t} WHERE customer_id = $1`, [id]);
      await db.query(`UPDATE customer_wallet_entries SET note = '' WHERE friend_id = $1`, [id]);
    } else {
      await db.query(`UPDATE bills SET details = jsonb_set(details, '{provider}', '"Deleted provider"') WHERE booking_id IN (SELECT id FROM bookings WHERE provider_id = $1)`, [id]);
      for (const t of ['provider_identity', 'provider_payment_details', 'provider_areas', 'provider_availability', 'provider_services']) await db.query(`DELETE FROM ${t} WHERE provider_id = $1`, [id]);
      await update('providers', id, { fullName: 'Deleted provider', phone: `deleted-${id}`, email: null, photoUrl: null, bio: '', address: '', locationId: null, latitude: null, longitude: null, status: 'inactive', userId: null }, db);
    }
    await db.query(`UPDATE booking_messages SET sender_name = $2 WHERE sender_id = $1`, [user.id, type === 'customer' ? 'Customer' : 'Provider']);
    await db.query(`UPDATE booking_status_history SET actor_name = $2 WHERE actor_id = $1`, [user.id, type === 'customer' ? 'Customer' : 'Provider']);
    await db.query('DELETE FROM invites WHERE profile_id = $1', [id]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
  });
});

/* ---------- new jobs that ring ---------- */
/** Where the phone is now. Optional, because people may keep it to themselves. */
const here = z.object({ latitude: spot.latitude.nullish(), longitude: spot.longitude.nullish() }).default({});
route('get', '/provider/offers', { tag: p, summary: 'Jobs that are ringing for this provider now', auth: 'provider' }, async ({ user, req }) => ringingFor(user.profileId!, await requestLanguage(req)));
for (const accept of [true, false]) route('post', `/provider/offers/:id/${accept ? 'accept' : 'decline'}`, { tag: p, summary: accept ? 'Take a ringing job. The first to accept gets it.' : 'Say no to a ringing job', auth: 'provider', body: here }, ({ user, params, body: b, res }) => { res.locals.ok = true; return answerOffer(params.id!, accept, { profileId: user.profileId! }, b); });
const answers = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } });
const key = z.string().min(20).max(100);
route('post', '/provider/ringing/:id', { tag: p, summary: 'Is this job still ringing? For the lock screen, with the key that came with the alert.', use: [answers], body: z.object({ key }) }, async ({ params, body: b, res }) => { res.locals.ok = true; return { ringing: await stillRinging(params.id!, b.key) }; });
route('post', '/provider/ringing/:id/answer', { tag: p, summary: 'Take or refuse a job from the lock screen', use: [answers], body: z.object({ key, accept: z.boolean(), latitude: spot.latitude.nullish(), longitude: spot.longitude.nullish() }) }, ({ params, body: b, res }) => { res.locals.ok = true; return answerOffer(params.id!, b.accept, { key: b.key }, b); });
for (const type of ['customer', 'provider'] as const) route('put', `/${type}/me/device`, { tag: type === 'customer' ? c : p, summary: 'Show news and new jobs on this phone. It stops when this session ends.', auth: type, body: z.object({ token: z.string().min(20).max(4096) }) }, async ({ user, body: b }) => { await insert('devices', { token: b.token, userId: user.id, sessionId: user.sessionId }, undefined, 'ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, session_id = excluded.session_id, updated_at = now()'); });
route('put', '/provider/me/position', { tag: p, summary: 'Where the provider is now, to call the nearest first', auth: 'provider', body: z.object(spot) }, async ({ user, body: b }) => { await update('providers', user.profileId!, { ...b, locatedAt: new Date() }); });
