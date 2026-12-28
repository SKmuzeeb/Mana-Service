import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Db } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { moveLogin } from '../lib/codes.ts';
import { csvList, isoDate, limit, listQuery, optEmail, optText, orderBy, Page, phone, route, text, uuid } from '../http.ts';
import { audit, diff, notifyProfile } from '../lib/activity.ts';
import { sendCsv } from '../lib/csv.ts';
import { nameOf, placeOf } from '../lib/i18n.ts';

const tag = 'Customers';
const query = listQuery.extend({ status: csvList, locationId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() });
const select = `SELECT c.id, c.full_name, c.phone, c.email, c.status, c.created_at, c.user_id IS NOT NULL has_app, ${placeOf('c.location_id')} place, (SELECT count(*) FROM bookings b WHERE b.customer_id = c.id) booking_count,
  (SELECT count(*) FROM customer_issues i WHERE i.customer_id = c.id AND i.status <> 'resolved') open_issues FROM customers c`;
const filters = (q: z.infer<typeof query>) => new Where().search(q.search, 'c.full_name', 'c.phone', 'c.email').when(q.status?.length, 'c.status = ANY(?)', q.status)
  .when(q.locationId, 'EXISTS (SELECT 1 FROM locations l WHERE l.id = c.location_id AND l.path @> ARRAY[?::uuid])', q.locationId)
  .when(q.from, 'c.created_at >= ?::date', q.from).when(q.to, 'c.created_at < ?::date + 1', q.to);
const sorts = { name: 'c.full_name', createdAt: 'c.created_at', bookings: 'booking_count' };

route('get', '/admin/customers', { tag, summary: 'List customers', auth: 'admin', perm: ['customers.view', 'bookings.manage'], query }, async ({ query: q }) => {
  const w = filters(q);
  const [data, total] = await Promise.all([rows(`${select} ${w.sql} ${orderBy(q.sort, sorts, 'c.created_at DESC, c.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n FROM customers c ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/customers/counts', { tag, summary: 'Number of customers in each status', auth: 'admin', perm: 'customers.view' }, () => one(`SELECT count(*) "all", count(*) FILTER (WHERE status = 'active') active, count(*) FILTER (WHERE status = 'inactive') inactive, count(*) FILTER (WHERE status = 'suspended') suspended FROM customers`));
route('get', '/admin/customers/export', { tag, summary: 'Export filtered customers as CSV', auth: 'admin', perm: 'customers.view', query }, async ({ query: q, res, user }) => {
  const w = filters(q);
  const data = await rows(`${select} ${w.sql} ${orderBy(q.sort, sorts, 'c.created_at DESC, c.id')}`, w.values);
  await audit(user, 'export', 'customer', null, `Exported ${data.length} customers`);
  sendCsv(res, 'customers', [['Name', 'full_name'], ['Phone', 'phone'], ['Email', 'email'], ['Place', 'place'], ['Status', 'status'], ['Bookings', 'booking_count'], ['Registered', 'created_at']], data);
});
const body = z.object({ fullName: text(100, 'Name'), phone: z.union([z.literal('').transform(() => null), phone]).nullish().transform((x) => x ?? null), email: optEmail, address: optText(300), locationId: uuid.nullish(), notes: optText(2000) }).refine((b) => b.phone || b.email, { path: ['phone'], message: 'Add a phone number or an email address' });
/** Two people may give us the same number themselves. Staff should find the customer who is already there instead. */
const free = async (number: string | null, db?: Db) => { if (number && (await one('SELECT 1 FROM customers WHERE phone = $1', [number], db))) throw conflict('A customer with this phone number already exists', { phone: 'A customer with this phone number already exists' }); };
export const customerDetail = async (id: string) => {
  const c = await one(`SELECT c.*, c.user_id IS NOT NULL has_app, ${placeOf('c.location_id')} place,
    (SELECT jsonb_build_object('total', count(*), 'completed', count(*) FILTER (WHERE status = 'completed'), 'cancelled', count(*) FILTER (WHERE status IN ('cancelled','rejected')), 'open', count(*) FILTER (WHERE status NOT IN ('completed','cancelled','rejected')), 'last_booking_at', max(created_at)) FROM bookings WHERE customer_id = c.id) stats,
    (SELECT coalesce(jsonb_agg(to_jsonb(i) || jsonb_build_object('booking_code', b.code) ORDER BY i.status = 'resolved', i.created_at DESC), '[]') FROM customer_issues i LEFT JOIN bookings b ON b.id = i.booking_id WHERE i.customer_id = c.id) issues FROM customers c WHERE c.id = $1`, [id]);
  if (!c) throw notFound('Customer');
  return c;
};
route('post', '/admin/customers', { tag, summary: 'Add a customer (for phone bookings)', auth: 'admin', perm: ['customers.manage', 'bookings.manage'], body }, async ({ body: b, user }) => {
  await free(b.phone);
  const c = await insert('customers', b);
  await audit(user, 'create', 'customer', c.id, `Added customer "${c.full_name}"`);
  return customerDetail(c.id);
});
route('get', '/admin/customers/:id', { tag, summary: 'Customer profile with issues', auth: 'admin', perm: 'customers.view' }, ({ params }) => customerDetail(params.id!));
route('put', '/admin/customers/:id', { tag, summary: 'Update a customer', auth: 'admin', perm: 'customers.manage', body }, async ({ params, body: b, user }) => {
  await tx(async (db) => {
    const before = await one('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [params.id], db);
    if (!before) throw notFound('Customer');
    if (b.phone !== before.phone) await free(b.phone, db);
    const c = (await update('customers', params.id!, { ...b, email: b.email ?? null, locationId: b.locationId ?? null }, db))!;
    await moveLogin('customer', before, c, db, 'staff');
    await audit(user, 'update', 'customer', c.id, `Updated customer "${c.full_name}"`, diff(before, c, ['full_name', 'phone', 'email', 'address', 'location_id']), db);
  });
  return customerDetail(params.id!);
});
route('patch', '/admin/customers/:id/status', { tag, summary: 'Activate, deactivate or suspend a customer', auth: 'admin', perm: 'customers.manage', body: z.object({ status: z.enum(['active', 'inactive', 'suspended']) }) }, async ({ params, body: b, user }) => {
  const c = await update('customers', params.id!, b);
  if (!c) throw notFound('Customer');
  await audit(user, 'update', 'customer', c.id, `Marked "${c.full_name}" as ${b.status}`);
  return customerDetail(params.id!);
});

export const ISSUE_KINDS = ['provider', 'quality', 'payment', 'app', 'other'] as const;
const issue = z.object({ kind: z.enum(ISSUE_KINDS).default('other'), subject: text(150, 'Subject'), description: optText(3000), bookingId: uuid.nullish() });
route('post', '/admin/customers/:id/issues', { tag, summary: 'Log an issue for a customer', auth: 'admin', perm: ['customers.manage', 'tickets.manage'], body: issue }, async ({ params, body: b, user }) => {
  const of = b.bookingId ? await one('SELECT provider_id FROM bookings WHERE id = $1 AND customer_id = $2', [b.bookingId, params.id]) : null;
  if (b.bookingId && !of) throw notFound('Booking');
  await insert('customer_issues', { customerId: params.id, ...b, providerId: of?.provider_id ?? null });
  await audit(user, 'create', 'issue', params.id!, `Logged issue "${b.subject}"`);
  return customerDetail(params.id!);
});
route('get', '/admin/issues', { tag, summary: 'Tickets of all customers, newest open ones first', auth: 'admin', perm: ['tickets.view', 'customers.view'], query: listQuery.extend({ status: csvList, kind: csvList, providerId: uuid.optional(), id: uuid.optional() }) }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'i.subject', 'i.description', 'c.full_name', 'p.full_name', 'b.code').when(q.status?.length, 'i.status = ANY(?)', q.status).when(q.kind?.length, 'i.kind = ANY(?)', q.kind).when(q.providerId, 'i.provider_id = ?', q.providerId).when(q.id, 'i.id = ?', q.id);
  const from = 'FROM customer_issues i JOIN customers c ON c.id = i.customer_id LEFT JOIN bookings b ON b.id = i.booking_id LEFT JOIN providers p ON p.id = i.provider_id';
  const [data, total] = await Promise.all([rows(`SELECT i.*, c.full_name customer_name, b.code booking_code, p.full_name provider_name, p.rating_avg provider_rating, (SELECT count(*) FROM customer_issues x WHERE x.provider_id = i.provider_id) provider_tickets, CASE WHEN b.id IS NOT NULL THEN ${nameOf('service', 'b.service_id')} END service_name ${from} ${w.sql} ORDER BY i.status = 'resolved', i.created_at DESC ${limit(q)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/issues/summary', { tag, summary: 'Tickets by state, and providers with the most of them', auth: 'admin', perm: ['tickets.view', 'customers.view'] }, async () => {
  const [totals, providers] = await Promise.all([
    one(`SELECT count(*) total, count(*) FILTER (WHERE status = 'open') open, count(*) FILTER (WHERE status = 'in_progress') in_progress, count(*) FILTER (WHERE status = 'resolved') resolved, count(*) FILTER (WHERE status <> 'resolved' AND kind IN ('provider','quality')) about_providers FROM customer_issues`),
    rows(`SELECT p.id, p.full_name name, p.rating_avg, p.rating_count, count(*) tickets, count(*) FILTER (WHERE i.status <> 'resolved') unresolved FROM customer_issues i JOIN providers p ON p.id = i.provider_id GROUP BY p.id ORDER BY unresolved DESC, tickets DESC, p.full_name LIMIT 5`)]);
  return { ...totals, providers };
});
route('patch', '/admin/issues/:id', { tag, summary: 'Progress or resolve an issue', auth: 'admin', perm: ['tickets.manage', 'customers.manage'], body: z.object({ status: z.enum(['open', 'in_progress', 'resolved']), resolution: optText(3000) }).refine((b) => b.status !== 'resolved' || b.resolution, { path: ['resolution'], message: 'Describe how it was resolved' }) }, ({ params, body: b, user }) => tx(async (db) => {
  const i = await update('customer_issues', params.id!, { status: b.status, resolution: b.resolution || null, resolvedAt: b.status === 'resolved' ? new Date() : null }, db);
  if (!i) throw notFound('Issue');
  if (b.status === 'resolved') await notifyProfile('customers', i.customer_id, { type: 'issue', title: `Resolved: ${i.subject}`, body: b.resolution, link: i.booking_id ?? undefined }, db);
  await audit(user, 'update', 'issue', i.id, `Marked issue "${i.subject}" as ${b.status.replace('_', ' ')}`, undefined, db);
  return i;
}));
