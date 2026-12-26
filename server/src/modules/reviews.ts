import { z } from 'zod';
import { one, rows, update, Where } from '../db.ts';
import { notFound } from '../errors.ts';
import { csvList, limit, listQuery, optText, orderBy, Page, route, text, uuid } from '../http.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { nameOf } from '../lib/i18n.ts';

const tag = 'Reviews';
const query = listQuery.extend({ rating: csvList, status: csvList, serviceId: uuid.optional(), providerId: uuid.optional(), responded: z.enum(['true', 'false']).optional() });
const from = 'FROM reviews r JOIN customers c ON c.id = r.customer_id JOIN bookings b ON b.id = r.booking_id LEFT JOIN providers p ON p.id = r.provider_id';
const select = `SELECT r.*, c.full_name customer_name, b.code booking_code, p.full_name provider_name, ${nameOf('service', 'r.service_id')} service_name ${from}`;
route('get', '/admin/reviews', { tag, summary: 'List reviews', auth: 'admin', perm: 'reviews.view', query }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'r.comment', 'c.full_name', 'p.full_name', 'b.code').when(q.rating?.length, 'r.rating = ANY(?::int[])', q.rating?.map(Number).filter(Number.isInteger)).when(q.status?.length, 'r.status = ANY(?)', q.status)
    .when(q.serviceId, 'r.service_id = ?', q.serviceId).when(q.providerId, 'r.provider_id = ?', q.providerId).when(q.responded, `(r.admin_response IS NOT NULL) = ?`, q.responded === 'true');
  const [data, total] = await Promise.all([rows(`${select} ${w.sql} ${orderBy(q.sort, { rating: 'r.rating', createdAt: 'r.created_at' }, 'r.created_at DESC, r.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/reviews/summary', { tag, summary: 'Rating distribution and services needing attention', auth: 'admin', perm: 'reviews.view' }, async () => {
  const [totals, distribution, attention] = await Promise.all([
    one(`SELECT count(*) total, coalesce(round(avg(rating), 2), 0) average, count(*) FILTER (WHERE status = 'flagged') flagged, count(*) FILTER (WHERE rating <= 2 AND admin_response IS NULL AND status <> 'hidden') unanswered_low FROM reviews`),
    rows('SELECT n rating, count(r.id) count FROM generate_series(5, 1, -1) n LEFT JOIN reviews r ON r.rating = n GROUP BY n ORDER BY n DESC'),
    rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, s.rating_avg, s.rating_count FROM services s WHERE s.deleted_at IS NULL AND s.rating_count >= 3 ORDER BY s.rating_avg LIMIT 4`),
  ]);
  return { ...totals, distribution, attention };
});
const get = (id: string) => one(`${select} WHERE r.id = $1`, [id]);
route('patch', '/admin/reviews/:id', { tag, summary: 'Publish, flag or hide a review. Hidden reviews do not count towards ratings.', auth: 'admin', perm: 'reviews.moderate', body: z.object({ status: z.enum(['published', 'flagged', 'hidden']), reason: optText(300) }).refine((b) => b.status !== 'hidden' || b.reason, { path: ['reason'], message: 'Give a reason for hiding this review' }) }, async ({ params, body: b, user }) => {
  const r = await update('reviews', params.id!, { status: b.status, hiddenReason: b.reason || null });
  if (!r) throw notFound('Review');
  const out = await get(r.id);
  await audit(user, 'moderate', 'review', r.id, `Marked the review on ${out!.booking_code} as ${b.status}`, b.reason ? { reason: b.reason } : undefined);
  return out;
});
route('put', '/admin/reviews/:id/response', { tag, summary: 'Reply to a review', auth: 'admin', perm: 'reviews.moderate', body: z.object({ response: text(1000, 'Reply') }) }, async ({ params, body: b, user }) => {
  const r = await update('reviews', params.id!, { adminResponse: b.response, respondedAt: new Date() });
  if (!r) throw notFound('Review');
  const out = await get(r.id);
  await notifyProfile('customers', r.customer_id, { type: 'review', title: 'Mana Services replied to your review', body: b.response.slice(0, 140) });
  await audit(user, 'respond', 'review', r.id, `Replied to the review on ${out!.booking_code}`);
  return out;
});
