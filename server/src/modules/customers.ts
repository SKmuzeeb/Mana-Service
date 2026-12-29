import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Db } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { moveLogin } from '../lib/codes.ts';
import { csvList, email, isoDate, limit, listQuery, optText, orderBy, Page, phone, route, text, uuid } from '../http.ts';
import { audit, diff, notifyProfile } from '../lib/activity.ts';
import { sendCsv } from '../lib/csv.ts';
import { DELIVERY } from '../lib/groups.ts';
import { nameOf, placeOf } from '../lib/i18n.ts';
import { freeEmail, invite, inviteAgain, inviteState, sendInvites } from '../lib/invites.ts';

const tag = 'Customers';
/** What the office asks about its customers, each with its own list. */
const SHOW = { new: `c.created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`, booked: 'EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id)', waiting: 'c.user_id IS NULL' };
const query = listQuery.extend({ show: z.enum(['new', 'booked', 'waiting']).optional(), status: csvList, locationId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() });
/** What a customer paid for booking b, less what we gave back. */
const PAID = `coalesce((SELECT sum(CASE p.kind WHEN 'payment' THEN p.amount ELSE -p.amount END) FROM payments p WHERE p.booking_id = b.id), 0)`;
const select = `SELECT c.id, c.full_name, c.phone, c.email, c.status, c.created_at, c.user_id IS NOT NULL has_app, ${placeOf('c.location_id')} place, coalesce(s.n, 0) booking_count, coalesce(s.orders, 0) order_count, s.last_booking_at, coalesce(s.running, 0) running, coalesce(s.paid, 0) paid,
  (SELECT count(*) FROM customer_issues i WHERE i.customer_id = c.id AND i.status <> 'resolved') open_issues FROM customers c
  LEFT JOIN LATERAL (SELECT count(*) n, count(*) FILTER (WHERE ${DELIVERY}) orders, max(b.created_at) last_booking_at, count(*) FILTER (WHERE b.status NOT IN ('completed','cancelled','rejected')) running, sum(${PAID}) paid FROM bookings b WHERE b.customer_id = c.id) s ON true`;
const filters = (q: z.infer<typeof query>) => new Where().search(q.search, 'c.full_name', 'c.phone', 'c.email').when(q.status?.length, 'c.status = ANY(?)', q.status).when(q.show && SHOW[q.show], q.show ? SHOW[q.show] : '')
  .when(q.locationId, 'EXISTS (SELECT 1 FROM locations l WHERE l.id = c.location_id AND l.path @> ARRAY[?::uuid])', q.locationId)
  .when(q.from, 'c.created_at >= ?::date', q.from).when(q.to, 'c.created_at < ?::date + 1', q.to);
const sorts = { name: 'c.full_name', createdAt: 'c.created_at', bookings: 'booking_count', paid: 'paid', last: 's.last_booking_at' };

route('get', '/admin/customers', { tag, summary: 'List customers', auth: 'admin', perm: ['customers.view', 'bookings.manage'], query }, async ({ query: q }) => {
  const w = filters(q);
  const [data, total] = await Promise.all([rows(`${select} ${w.sql} ${orderBy(q.sort, sorts, 'c.created_at DESC, c.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n FROM customers c ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/customers/counts', { tag, summary: 'Number of customers in each list', auth: 'admin', perm: 'customers.view' }, () => one(`SELECT count(*) "all", ${Object.entries(SHOW).map(([k, v]) => `count(*) FILTER (WHERE ${v}) "${k}"`).join(', ')} FROM customers c`));
route('get', '/admin/customers/export', { tag, summary: 'Export filtered customers as CSV', auth: 'admin', perm: 'customers.view', query }, async ({ query: q, res, user }) => {
  const w = filters(q);
  const data = await rows(`${select} ${w.sql} ${orderBy(q.sort, sorts, 'c.created_at DESC, c.id')}`, w.values);
  await audit(user, 'export', 'customer', null, `Exported ${data.length} customers`);
  sendCsv(res, 'customers', [['Name', 'full_name'], ['Phone', 'phone'], ['Email', 'email'], ['Place', 'place'], ['Status', 'status'], ['Bookings', 'booking_count'], ['Of these, deliveries', 'order_count'], ['Paid', 'paid'], ['Last booking', 'last_booking_at'], ['Registered', 'created_at']], data);
});
const body = z.object({ fullName: text(100, 'Name'), phone: z.union([z.literal('').transform(() => null), phone]).nullish().transform((x) => x ?? null), email, address: optText(300), locationId: uuid.nullish(), notes: optText(2000) });
/** Two people may give us the same number themselves. Staff should find the customer who is already there instead. */
const free = async (number: string | null, db?: Db) => { if (number && (await one('SELECT 1 FROM customers WHERE phone = $1', [number], db))) throw conflict('A customer with this phone number already exists', { phone: 'A customer with this phone number already exists' }); };
export const customerDetail = async (id: string) => {
  const c = await one(`SELECT c.*, c.user_id IS NOT NULL has_app, ${placeOf('c.location_id')} place,
    (SELECT jsonb_build_object('total', count(*), 'completed', count(*) FILTER (WHERE status = 'completed'), 'cancelled', count(*) FILTER (WHERE status IN ('cancelled','rejected')), 'open', count(*) FILTER (WHERE status NOT IN ('completed','cancelled','rejected')), 'last_booking_at', max(created_at),
      'orders', count(*) FILTER (WHERE ${DELIVERY}), 'paid', coalesce(sum(${PAID}), 0), 'due', coalesce(sum(greatest(b.total - ${PAID}, 0)) FILTER (WHERE b.status = 'completed'), 0)) FROM bookings b WHERE b.customer_id = c.id) stats,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label, 'address', a.address, 'landmark', a.landmark, 'place', ${placeOf('a.location_id')}, 'contact_name', a.contact_name, 'contact_phone', a.contact_phone) ORDER BY a.created_at), '[]') FROM customer_addresses a WHERE a.customer_id = c.id) addresses,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'rating', r.rating, 'comment', r.comment, 'status', r.status, 'created_at', r.created_at, 'booking_id', r.booking_id, 'service_name', ${nameOf('service', 'r.service_id')}, 'provider_name', (SELECT p.full_name FROM providers p WHERE p.id = r.provider_id)) ORDER BY r.created_at DESC), '[]') FROM reviews r WHERE r.customer_id = c.id) reviews,
    (SELECT coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('booking_code', b.code, 'provider_name', (SELECT p.full_name FROM providers p WHERE p.id = i.provider_id)) ORDER BY i.status = 'resolved', i.created_at DESC), '[]') FROM customer_issues i LEFT JOIN bookings b ON b.id = i.booking_id WHERE i.customer_id = c.id) issues FROM customers c WHERE c.id = $1`, [id]);
  if (!c) throw notFound('Customer');
  return c;
};
route('post', '/admin/customers', { tag, summary: 'Add a customer (for phone bookings)', auth: 'admin', perm: ['customers.manage', 'bookings.manage'], body }, async ({ body: b, user }) => {
  const id = await tx(async (db) => {
    await free(b.phone, db); await freeEmail('customer', b.email, db);
    const c = await insert('customers', b, db);
    await audit(user, 'create', 'customer', c.id, `Added customer "${c.full_name}"`, undefined, db);
    await invite('customer', c, user, db);
    return c.id as string;
  });
  void sendInvites();
  return withInvite(id);
});
/** Only for the office: how the invitation of someone who cannot sign in yet is doing. */
const withInvite = async (id: string) => { const c = await customerDetail(id); return { ...c, invite: await inviteState('customer', c) }; };
route('post', '/admin/customers/:id/invite', { tag, summary: 'Email a customer a new link to choose their password', auth: 'admin', perm: 'customers.manage' }, async ({ params, user }) => { await inviteAgain('customer', params.id!, user); return withInvite(params.id!); });
route('get', '/admin/customers/:id', { tag, summary: 'Customer profile with issues', auth: 'admin', perm: 'customers.view' }, ({ params }) => withInvite(params.id!));
route('put', '/admin/customers/:id', { tag, summary: 'Update a customer', auth: 'admin', perm: 'customers.manage', body }, async ({ params, body: b, user }) => {
  await tx(async (db) => {
    const before = await one('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [params.id], db);
    if (!before) throw notFound('Customer');
    if (b.phone !== before.phone) await free(b.phone, db);
    const moved = b.email !== before.email?.toLowerCase(); if (moved) await freeEmail('customer', b.email, db, before);
    const c = (await update('customers', params.id!, { ...b, locationId: b.locationId ?? null }, db))!;
    await moveLogin('customer', before, c, db, 'staff');
    if (moved) await invite('customer', c, user, db);
    await audit(user, 'update', 'customer', c.id, `Updated customer "${c.full_name}"`, diff(before, c, ['full_name', 'phone', 'email', 'address', 'location_id']), db);
  });
  void sendInvites();
  return withInvite(params.id!);
});
route('patch', '/admin/customers/:id/status', { tag, summary: 'Activate, deactivate or suspend a customer', auth: 'admin', perm: 'customers.manage', body: z.object({ status: z.enum(['active', 'inactive', 'suspended']) }) }, async ({ params, body: b, user }) => {
  const c = await update('customers', params.id!, b);
  if (!c) throw notFound('Customer');
  await audit(user, 'update', 'customer', c.id, `Marked "${c.full_name}" as ${b.status}`);
  return customerDetail(params.id!);
});

export const ISSUE_KINDS = ['provider', 'quality', 'payment', 'app', 'other'] as const;
/** What a provider can report about a job. `behaviour` is urgent. */
export const JOB_ISSUE_KINDS = ['no_answer', 'low_price', 'behaviour', 'address', 'payment', 'app', 'other'] as const;
const issue = z.object({ kind: z.enum(ISSUE_KINDS).default('other'), subject: text(150, 'Subject'), description: optText(3000), bookingId: uuid.nullish() });
route('post', '/admin/customers/:id/issues', { tag, summary: 'Log an issue for a customer', auth: 'admin', perm: ['customers.manage', 'tickets.manage'], body: issue }, async ({ params, body: b, user }) => {
  const of = b.bookingId ? await one('SELECT provider_id FROM bookings WHERE id = $1 AND customer_id = $2', [b.bookingId, params.id]) : null;
  if (b.bookingId && !of) throw notFound('Booking');
  await insert('customer_issues', { customerId: params.id, ...b, providerId: of?.provider_id ?? null });
  await audit(user, 'create', 'issue', params.id!, `Logged issue "${b.subject}"`);
  return customerDetail(params.id!);
});
route('get', '/admin/issues', { tag, summary: 'Tickets of customers and providers, newest open ones first', auth: 'admin', perm: ['tickets.view', 'customers.view'], query: listQuery.extend({ status: csvList, kind: csvList, from: z.enum(['customer', 'provider']).optional(), providerId: uuid.optional(), id: uuid.optional() }) }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'i.subject', 'i.description', 'c.full_name', 'p.full_name', 'b.code').when(q.status?.length, 'i.status = ANY(?)', q.status).when(q.kind?.length, 'i.kind = ANY(?)', q.kind).when(q.from, 'i.raised_by = ?', q.from).when(q.providerId, `i.provider_id = ? AND i.raised_by = 'customer'`, q.providerId).when(q.id, 'i.id = ?', q.id);
  const from = 'FROM customer_issues i LEFT JOIN customers c ON c.id = i.customer_id LEFT JOIN bookings b ON b.id = i.booking_id LEFT JOIN providers p ON p.id = i.provider_id';
  const [data, total] = await Promise.all([rows(`SELECT i.*, c.full_name customer_name, c.phone customer_phone, p.phone provider_phone, b.code booking_code, p.full_name provider_name, p.rating_avg provider_rating, (SELECT count(*) FROM customer_issues x WHERE x.provider_id = i.provider_id AND x.raised_by = 'customer') provider_tickets, (SELECT count(*) FROM customer_issues x WHERE x.customer_id = i.customer_id AND x.raised_by = 'provider') customer_tickets, CASE WHEN b.id IS NOT NULL THEN ${nameOf('service', 'b.service_id')} END service_name ${from} ${w.sql} ORDER BY i.status = 'resolved', (i.kind = 'behaviour' AND i.status = 'open') DESC, i.created_at DESC ${limit(q)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/issues/summary', { tag, summary: 'Tickets by state, and providers with the most of them', auth: 'admin', perm: ['tickets.view', 'customers.view'] }, async () => {
  const [totals, providers] = await Promise.all([
    one(`SELECT count(*) total, count(*) FILTER (WHERE status = 'open') open, count(*) FILTER (WHERE status = 'in_progress') in_progress, count(*) FILTER (WHERE status = 'resolved') resolved, count(*) FILTER (WHERE status <> 'resolved' AND kind IN ('provider','quality')) about_providers, count(*) FILTER (WHERE status <> 'resolved' AND raised_by = 'provider') from_providers FROM customer_issues`),
    rows(`SELECT p.id, p.full_name name, p.rating_avg, p.rating_count, count(*) tickets, count(*) FILTER (WHERE i.status <> 'resolved') unresolved FROM customer_issues i JOIN providers p ON p.id = i.provider_id WHERE i.raised_by = 'customer' GROUP BY p.id ORDER BY unresolved DESC, tickets DESC, p.full_name LIMIT 5`)]);
  return { ...totals, providers };
});
route('patch', '/admin/issues/:id', { tag, summary: 'Progress or resolve an issue', auth: 'admin', perm: ['tickets.manage', 'customers.manage'], body: z.object({ status: z.enum(['open', 'in_progress', 'resolved']), resolution: optText(3000) }).refine((b) => b.status !== 'resolved' || b.resolution, { path: ['resolution'], message: 'Describe how it was resolved' }) }, ({ params, body: b, user }) => tx(async (db) => {
  const i = await update('customer_issues', params.id!, { status: b.status, resolution: b.resolution || null, resolvedAt: b.status === 'resolved' ? new Date() : null }, db);
  if (!i) throw notFound('Issue');
  if (b.status === 'resolved') await notifyProfile(i.raised_by === 'provider' ? 'providers' : 'customers', i.raised_by === 'provider' ? i.provider_id : i.customer_id, { type: 'issue', title: `Resolved: ${i.subject}`, body: b.resolution, link: i.booking_id ?? undefined }, db);
  await audit(user, 'update', 'issue', i.id, `Marked issue "${i.subject}" as ${b.status.replace('_', ' ')}`, undefined, db);
  return i;
}));
