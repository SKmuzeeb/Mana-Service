import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { one, rows, type Row } from '../db.ts';
import { AppError, forbidden, invalid, notFound } from '../errors.ts';
import { isoDate, route } from '../http.ts';
import { audit } from '../lib/activity.ts';
import { sendCsv } from '../lib/csv.ts';
import { jobNameOf, nameOf, placeOf } from '../lib/i18n.ts';
import { getSettings } from '../lib/settings.ts';

const tag = 'Reports';
const range = z.object({ from: isoDate, to: isoDate });
type Range = z.infer<typeof range>;
const CLOSED = `('cancelled','rejected')`;
const net = `sum(CASE y.kind WHEN 'payment' THEN y.amount ELSE -y.amount END)`;
const days = (r: Range) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
/** Daily up to 5 weeks, weekly up to 6 months, then monthly. */
const unit = (r: Range) => (days(r) <= 35 ? 'day' : days(r) <= 185 ? 'week' : 'month');
/** A row for every period, including the empty ones. */
const series = (r: Range, inner: string, cols: string) => rows(`SELECT to_char(g, 'YYYY-MM-DD') period, ${cols} FROM generate_series(date_trunc('${unit(r)}', $1::timestamp), $2::timestamp, '1 ${unit(r)}') g LEFT JOIN (${inner}) d ON d.p = g ORDER BY g`, [r.from, r.to]);
const bucket = (r: Range, col: string) => `date_trunc('${unit(r)}', ${col}::timestamp)`;
const within = (col: string) => `${col} >= $1::date AND ${col} < $2::date + 1`;

type Report = { title: string; financial?: boolean; run: (r: Range, money: boolean) => Promise<{ rows: Row[]; series?: Row[]; summary?: Row; funnel?: Row[] }>; columns: [string, string, 'money'?][] };
const STEPS = [['open', 'Opened Shaan'], ['service', 'Looked at a service'], ['book', 'Started to book'], ['time', 'Chose a time'], ['booked', 'Booked']] as const;
const reports: Record<string, Report> = {
  steps: {
    title: 'Where people leave', columns: [['Service', 'name'], ['Looked', 'looked'], ['Started to book', 'started'], ['Booked', 'booked'], ['Booked %', 'rate']],
    run: async (r) => {
      // Someone who got further has also been at every step before it, even if they came straight to a booking page from a link.
      const far = `SELECT visitor, day, max(CASE step WHEN 'open' THEN 1 WHEN 'service' THEN 2 WHEN 'book' THEN 3 WHEN 'time' THEN 4 ELSE 5 END) far FROM visit_steps WHERE day BETWEEN $1::date AND $2::date GROUP BY 1, 2`;
      const n = (await one(`SELECT ${STEPS.map((_, i) => `count(*) FILTER (WHERE far >= ${i + 1}) s${i + 1}`).join(', ')} FROM (${far}) x`, [r.from, r.to]))!;
      const funnel = STEPS.map(([key, name], i) => ({ key, name, people: n[`s${i + 1}`], left: i < STEPS.length - 1 ? n[`s${i + 1}`] - n[`s${i + 2}`] : 0, rate: n.s1 ? Math.round((n[`s${i + 1}`] / n.s1) * 100) : 0 }));
      const list = await rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, count(DISTINCT (v.visitor, v.day)) looked, count(DISTINCT (v.visitor, v.day)) FILTER (WHERE v.step IN ('book','time','booked')) started, count(DISTINCT (v.visitor, v.day)) FILTER (WHERE v.step = 'booked') booked,
        round(100.0 * count(DISTINCT (v.visitor, v.day)) FILTER (WHERE v.step = 'booked') / count(DISTINCT (v.visitor, v.day))) rate FROM visit_steps v JOIN services s ON s.id = v.service_id WHERE v.day BETWEEN $1::date AND $2::date GROUP BY s.id ORDER BY looked DESC, name LIMIT 200`, [r.from, r.to]);
      return { rows: list, funnel, summary: { visits: n.s1, app: (await one(`SELECT count(DISTINCT (visitor, day)) n FROM visit_steps WHERE day BETWEEN $1::date AND $2::date AND source = 'app'`, [r.from, r.to]))!.n, booked: n.s5 } };
    },
  },
  bookings: {
    title: 'Booking volume', columns: [['Period', 'period'], ['Bookings', 'bookings'], ['Completed', 'completed'], ['Cancelled', 'cancelled']],
    run: async (r) => {
      const s = await series(r, `SELECT ${bucket(r, 'created_at')} p, count(*) b, count(*) FILTER (WHERE status = 'completed') c, count(*) FILTER (WHERE status IN ${CLOSED}) x FROM bookings WHERE ${within('created_at')} GROUP BY 1`, 'coalesce(b,0) bookings, coalesce(c,0) completed, coalesce(x,0) cancelled');
      const summary = await one(`SELECT count(*) bookings, count(*) FILTER (WHERE status = 'completed') completed, count(*) FILTER (WHERE status IN ${CLOSED}) cancelled, count(DISTINCT customer_id) customers,
        (SELECT count(*) FROM bookings WHERE created_at >= $1::date - ($2::date - $1::date + 1) AND created_at < $1::date) previous FROM bookings WHERE ${within('created_at')}`, [r.from, r.to]);
      return { rows: s, series: s, summary };
    },
  },
  revenue: {
    title: 'Revenue', financial: true, columns: [['Period', 'period'], ['Payments received', 'received', 'money'], ['Refunds', 'refunded', 'money'], ['Net revenue', 'net', 'money']],
    run: async (r) => {
      const s = await series(r, `SELECT ${bucket(r, 'created_at')} p, sum(amount) FILTER (WHERE kind = 'payment') a, sum(amount) FILTER (WHERE kind = 'refund') b FROM payments WHERE ${within('created_at')} GROUP BY 1`, 'coalesce(a,0) received, coalesce(b,0) refunded, coalesce(a,0) - coalesce(b,0) net');
      const summary = await one(`SELECT coalesce(${net}, 0) net, coalesce(sum(amount) FILTER (WHERE kind = 'refund'), 0) refunded, count(DISTINCT booking_id) bookings,
        (SELECT coalesce(${net}, 0) FROM payments y WHERE created_at >= $1::date - ($2::date - $1::date + 1) AND created_at < $1::date) previous,
        (SELECT coalesce(sum(b.total - coalesce((SELECT ${net} FROM payments y WHERE y.booking_id = b.id), 0)), 0) FROM bookings b WHERE b.status = 'completed' AND b.payment_status IN ('unpaid','partially_paid') AND ${within('b.completed_at')}) outstanding FROM payments y WHERE ${within('created_at')}`, [r.from, r.to]);
      return { rows: s, series: s, summary };
    },
  },
  services: {
    title: 'Popular services', columns: [['Service', 'name'], ['Category', 'category'], ['Bookings', 'bookings'], ['Completed', 'completed'], ['Cancelled', 'cancelled'], ['Rating', 'rating'], ['Revenue', 'revenue', 'money']],
    run: async (r) => ({ rows: await rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, ${nameOf('category', 's.category_id')} category, count(b.id) bookings, count(b.id) FILTER (WHERE b.status = 'completed') completed, count(b.id) FILTER (WHERE b.status IN ${CLOSED}) cancelled, s.rating_avg rating,
      round(coalesce(sum(n.share * (SELECT ${net} FROM payments y WHERE y.booking_id = b.id)), 0), 2) revenue FROM bookings b JOIN booking_lines n ON n.booking_id = b.id JOIN services s ON s.id = n.service_id WHERE ${within('b.created_at')} GROUP BY s.id ORDER BY bookings DESC, name LIMIT 200`, [r.from, r.to]) }),
  },
  providers: {
    title: 'Provider performance', columns: [['Provider', 'name'], ['Place', 'place'], ['Assigned', 'assigned'], ['Completed', 'completed'], ['Cancelled', 'cancelled'], ['Completion %', 'completion_rate'], ['Rating', 'rating'], ['Reviews', 'reviews'], ['Revenue', 'revenue', 'money']],
    run: async (r) => ({ rows: await rows(`SELECT p.id, p.full_name AS name, p.photo_url, ${placeOf('p.location_id')} place, count(b.id) assigned, count(b.id) FILTER (WHERE b.status = 'completed') completed, count(b.id) FILTER (WHERE b.status = 'cancelled') cancelled,
      round(100.0 * count(b.id) FILTER (WHERE b.status = 'completed') / nullif(count(b.id) FILTER (WHERE b.status IN ('completed','cancelled')), 0)) completion_rate, p.rating_avg rating, p.rating_count reviews, coalesce(sum((SELECT ${net} FROM payments y WHERE y.booking_id = b.id)), 0) revenue
      FROM bookings b JOIN providers p ON p.id = b.provider_id WHERE ${within('b.created_at')} GROUP BY p.id ORDER BY completed DESC, rating DESC LIMIT 200`, [r.from, r.to]) }),
  },
  customers: {
    title: 'Customer growth', columns: [['Period', 'period'], ['New customers', 'new_customers'], ['Customers who booked', 'active_customers']],
    run: async (r) => {
      const s = await series(r, `SELECT p, sum(n) n, sum(a) a FROM (SELECT ${bucket(r, 'created_at')} p, count(*) n, 0 a FROM customers WHERE ${within('created_at')} GROUP BY 1 UNION ALL SELECT ${bucket(r, 'created_at')}, 0, count(DISTINCT customer_id) FROM bookings WHERE ${within('created_at')} GROUP BY 1) u GROUP BY 1`, 'coalesce(n,0) new_customers, coalesce(a,0) active_customers');
      const summary = await one(`SELECT (SELECT count(*) FROM customers WHERE ${within('created_at')}) new_customers, (SELECT count(*) FROM customers WHERE created_at < $2::date + 1) total, (SELECT count(*) FROM customers WHERE created_at >= $1::date - ($2::date - $1::date + 1) AND created_at < $1::date) previous,
        (SELECT count(*) FROM (SELECT 1 FROM bookings WHERE ${within('created_at')} GROUP BY customer_id HAVING count(*) > 1) x) repeat_customers`, [r.from, r.to]);
      return { rows: s, series: s, summary };
    },
  },
  locations: {
    title: 'Location performance', columns: [['District', 'name'], ['State', 'state'], ['Bookings', 'bookings'], ['Completed', 'completed'], ['Customers', 'customers'], ['Places served', 'places'], ['Revenue', 'revenue', 'money']],
    run: async (r) => ({ rows: await rows(`SELECT d.id, d.name, st.name state, count(b.id) bookings, count(b.id) FILTER (WHERE b.status = 'completed') completed, count(DISTINCT b.customer_id) customers, count(DISTINCT b.location_id) places, coalesce(sum((SELECT ${net} FROM payments y WHERE y.booking_id = b.id)), 0) revenue
      FROM bookings b JOIN locations l ON l.id = b.location_id JOIN locations d ON d.id = ANY(l.path) AND d.type = 'district' LEFT JOIN locations st ON st.id = d.parent_id WHERE ${within('b.created_at')} GROUP BY d.id, st.name ORDER BY bookings DESC, d.name LIMIT 200`, [r.from, r.to]) }),
  },
  cancellations: {
    title: 'Cancellations', columns: [['Reason', 'reason'], ['Cancelled by', 'cancelled_by'], ['Bookings', 'bookings'], ['Value lost', 'value', 'money']],
    run: async (r) => {
      const [data, s, summary] = await Promise.all([
        rows(`SELECT coalesce(nullif(cancel_reason, ''), 'No reason given') reason, CASE WHEN status = 'rejected' THEN 'admin' ELSE cancelled_by END cancelled_by, count(*) bookings, coalesce(sum(total), 0) AS value FROM bookings WHERE status IN ${CLOSED} AND ${within('created_at')} GROUP BY 1, 2 ORDER BY bookings DESC LIMIT 100`, [r.from, r.to]),
        series(r, `SELECT ${bucket(r, 'created_at')} p, count(*) n, count(*) FILTER (WHERE status IN ${CLOSED}) x FROM bookings WHERE ${within('created_at')} GROUP BY 1`, 'coalesce(x,0) cancelled, coalesce(round(100.0 * x / nullif(n,0), 1), 0) rate'),
        one(`SELECT count(*) FILTER (WHERE status IN ${CLOSED}) cancelled, coalesce(round(100.0 * count(*) FILTER (WHERE status IN ${CLOSED}) / nullif(count(*), 0), 1), 0) rate, count(*) FILTER (WHERE cancelled_by = 'customer') by_customer, count(*) FILTER (WHERE cancelled_by = 'provider') by_provider FROM bookings WHERE ${within('created_at')}`, [r.from, r.to]),
      ]);
      return { rows: data, series: s, summary };
    },
  },
};
async function run(name: string, r: Range, user: AuthUser) {
  const report = Object.hasOwn(reports, name) ? reports[name]! : undefined;
  if (!report) throw notFound('Report');
  if (r.to < r.from) throw invalid('to', 'End date must be after the start date');
  if (days(r) > 1100) throw new AppError(422, 'validation_failed', 'Choose a range of up to 3 years');
  const money = user.permissions.has('reports.financial');
  if (report.financial && !money) throw forbidden();
  const out = await report.run(r, money);
  const columns = report.columns.filter((c) => money || c[2] !== 'money');
  if (!money) for (const c of report.columns) if (c[2]) for (const x of out.rows) delete x[c[1]];
  return { report, columns, out };
}
route('get', '/admin/reports/:report', { tag, summary: 'bookings, revenue, services, providers, customers, locations or cancellations', auth: 'admin', perm: 'reports.view', query: range }, async ({ params, query, user }) => {
  const { report, columns, out } = await run(params.report!, query, user);
  return { title: report.title, unit: unit(query), columns: columns.map(([label, key, format]) => ({ label, key: key.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), format })), ...out };
});
route('get', '/admin/reports/:report/export', { tag, summary: 'The same report as CSV', auth: 'admin', perm: 'reports.view', query: range }, async ({ params, query, user, res }) => {
  const { report, columns, out } = await run(params.report!, query, user);
  await audit(user, 'export', 'report', null, `Exported "${report.title}" for ${query.from} to ${query.to}`);
  sendCsv(res, `${params.report}-report`, columns.map(([l, k]) => [l, k]), out.rows);
});

route('get', '/admin/dashboard', { tag: 'Dashboard', summary: 'Everything on the overview page, limited to what the caller may see', auth: 'admin' }, async ({ user }) => {
  const can = (p: any) => user.permissions.has(p);
  const money = can('reports.financial') && (await getSettings()).paymentsEnabled;
  const only = <T>(ok: boolean, p: () => Promise<T>) => (ok ? p() : Promise.resolve(null));
  const [services, people, bookings, revenue, trend, monthly, categories, popular, providers, recentBookings, recentServices, pendingProviders, attention] = await Promise.all([
    only(can('services.view'), () => one(`SELECT count(*) total, count(*) FILTER (WHERE status = 'published') published, count(*) FILTER (WHERE status = 'draft') draft FROM services WHERE deleted_at IS NULL`)),
    one(`SELECT (SELECT count(*) FROM providers) providers, (SELECT count(*) FROM providers WHERE status = 'pending' AND kind IS DISTINCT FROM 'goods') pending_providers, (SELECT count(*) FROM providers WHERE status = 'pending' AND kind = 'goods') pending_delivery, (SELECT count(*) FROM providers WHERE status IN ('approved','active') AND kind IS DISTINCT FROM 'goods') working, (SELECT count(*) FROM providers WHERE status IN ('approved','active') AND kind = 'goods') delivering, (SELECT count(*) FROM customers) customers, (SELECT count(*) FROM customers WHERE created_at > now() - interval '30 days') new_customers`),
    only(can('bookings.view'), () => one(`SELECT count(*) total, count(*) FILTER (WHERE status IN ('requested','pending_confirmation')) pending, count(*) FILTER (WHERE status = 'completed') completed, count(*) FILTER (WHERE status = 'confirmed') unassigned, count(*) FILTER (WHERE scheduled_date = current_date AND status NOT IN ${CLOSED}) today,
      count(*) FILTER (WHERE created_at > now() - interval '30 days') last30, count(*) FILTER (WHERE created_at BETWEEN now() - interval '60 days' AND now() - interval '30 days') previous30 FROM bookings`)),
    only(money, () => one(`SELECT coalesce(${net}, 0) total, coalesce(${net} FILTER (WHERE created_at > now() - interval '30 days'), 0) last30, coalesce(${net} FILTER (WHERE created_at BETWEEN now() - interval '60 days' AND now() - interval '30 days'), 0) previous30 FROM payments y`)),
    only(can('bookings.view'), () => rows(`SELECT to_char(g, 'YYYY-MM-DD') period, count(b.id) bookings FROM generate_series(current_date - 29, current_date, '1 day') g LEFT JOIN bookings b ON b.created_at >= g AND b.created_at < g + interval '1 day' GROUP BY g ORDER BY g`)),
    only(can('bookings.view'), () => rows(`SELECT to_char(g, 'YYYY-MM-DD') period, count(b.id) FILTER (WHERE b.status = 'completed') completed, count(b.id) FILTER (WHERE b.status IN ${CLOSED}) cancelled FROM generate_series(date_trunc('month', current_date) - interval '7 months', date_trunc('month', current_date), '1 month') g LEFT JOIN bookings b ON b.created_at >= g AND b.created_at < g + interval '1 month' GROUP BY g ORDER BY g`)),
    only(can('services.view'), () => rows(`WITH RECURSIVE t AS (SELECT id, id root FROM service_categories WHERE parent_id IS NULL UNION ALL SELECT c.id, t.root FROM service_categories c JOIN t ON c.parent_id = t.id) SELECT t.root id, ${nameOf('category', 't.root')} AS name, count(s.id) services FROM t LEFT JOIN services s ON s.category_id = t.id AND s.deleted_at IS NULL GROUP BY t.root HAVING count(s.id) > 0 ORDER BY services DESC, name LIMIT 7`)),
    only(can('bookings.view'), () => rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, ${nameOf('category', 's.category_id')} category, s.thumbnail_url, c.icon, s.rating_avg, s.rating_count, count(b.id) bookings FROM services s JOIN service_categories c ON c.id = s.category_id JOIN booking_lines n ON n.service_id = s.id JOIN bookings b ON b.id = n.booking_id AND b.created_at > now() - interval '90 days' WHERE s.deleted_at IS NULL GROUP BY s.id, c.icon ORDER BY bookings DESC, name LIMIT 5`)),
    only(can('providers.view'), () => rows(`SELECT p.id, p.full_name AS name, p.photo_url, p.rating_avg, p.rating_count, count(b.id) completed FROM providers p JOIN bookings b ON b.provider_id = p.id AND b.status = 'completed' AND b.created_at > now() - interval '90 days' GROUP BY p.id ORDER BY completed DESC, p.rating_avg DESC LIMIT 5`)),
    only(can('bookings.view'), () => rows(`SELECT b.id, b.code, b.status, b.scheduled_date, b.start_time, b.total, c.full_name customer_name, ${jobNameOf()} service_name FROM bookings b JOIN customers c ON c.id = b.customer_id ORDER BY b.created_at DESC LIMIT 6`)),
    only(can('services.view'), () => rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, ${nameOf('category', 's.category_id')} category, s.status, s.thumbnail_url, c.icon, s.created_at FROM services s JOIN service_categories c ON c.id = s.category_id WHERE s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 5`)),
    only(can('providers.view'), () => rows(`SELECT p.id, p.full_name, p.photo_url, p.experience_years, p.created_at, ${placeOf('p.location_id')} place FROM providers p WHERE status = 'pending' ORDER BY created_at LIMIT 5`)),
    one(`SELECT (SELECT count(*) FROM customer_issues WHERE status <> 'resolved') open_issues, (SELECT count(*) FROM reviews WHERE status = 'flagged') flagged_reviews`),
  ]);
  const side = (kind: 'visit' | 'goods') => one(`SELECT count(*) FILTER (WHERE status IN ('requested','pending_confirmation','confirmed')) waiting, count(*) FILTER (WHERE status IN ('provider_assigned','in_progress')) active, count(*) FILTER (WHERE status = 'completed' AND completed_at >= current_date) done, count(*) FILTER (WHERE scheduled_date = current_date AND status NOT IN ${CLOSED}) today FROM bookings b WHERE coalesce(service_kind(b.service_id) = 'goods', b.stall_id IS NOT NULL) = $1`, [kind === 'goods']);
  const [work, orders, start] = await Promise.all([only(can('bookings.view'), () => side('visit')), only(can('bookings.view'), () => side('goods')), one(`SELECT (SELECT count(*) FROM services s WHERE s.deleted_at IS NULL AND s.status = 'published' AND s.stall_id IS NULL AND service_kind(s.id) = 'visit') services, (SELECT count(*) FROM stalls WHERE deleted_at IS NULL) stalls, (SELECT count(*) FROM services WHERE stall_id IS NOT NULL AND deleted_at IS NULL) items, (SELECT count(*) FROM services WHERE stall_id IS NOT NULL AND deleted_at IS NULL AND NOT in_stock) out_items, (SELECT count(*) FROM stalls WHERE deleted_at IS NULL AND commission_percent < 100 AND coalesce(phone, '') = '') no_phone`)]);
  const { supportPhone, supportEmail } = await getSettings();
  return { work, orders, start: { ...start, contact: !!supportPhone && !!supportEmail }, services, people, bookings, revenue, trend, monthly, categories, popular, providers, recentBookings, recentServices, pendingProviders, attention };
});
