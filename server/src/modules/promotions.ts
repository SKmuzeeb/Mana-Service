import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Db } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { isoDate, limit, listQuery, optText, optUpload, orderBy, Page, route, text, uuid } from '../http.ts';
import { audit } from '../lib/activity.ts';
import { nameOf } from '../lib/i18n.ts';

const tag = 'Promotions';
const state = `CASE WHEN NOT p.is_active THEN 'inactive' WHEN current_date < p.starts_at THEN 'scheduled' WHEN current_date > p.ends_at THEN 'ended' ELSE 'live' END`;
const select = `SELECT p.*, ${state} state, c.code coupon_code, c.usage_limit, c.per_customer_limit,
  (SELECT count(*) FROM bookings b WHERE b.promotion_id = p.id AND b.status NOT IN ('cancelled','rejected')) used_count, (SELECT coalesce(sum(b.discount), 0) FROM bookings b WHERE b.promotion_id = p.id AND b.status NOT IN ('cancelled','rejected')) discount_given,
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id', ps.service_id, 'name', ${nameOf('service', 'ps.service_id')})), '[]') FROM promotion_services ps WHERE ps.promotion_id = p.id) services
  FROM promotions p LEFT JOIN coupons c ON c.promotion_id = p.id`;
const body = z.object({
  name: text(120, 'Name'), description: optText(500), type: z.enum(['campaign', 'banner', 'service_offer', 'coupon', 'featured']), bannerUrl: optUpload, startsAt: isoDate, endsAt: isoDate,
  discountType: z.enum(['percent', 'flat']).nullish(), discountValue: z.number().positive('Enter a value above 0').nullish(), maxDiscount: z.number().positive().nullish(), minOrder: z.number().min(0).default(0),
  allServices: z.boolean().default(true), serviceIds: z.array(uuid).max(500).default([]), isActive: z.boolean().default(true),
  linkUrl: z.union([z.literal('').transform(() => null), z.url({ protocol: /^https$/, error: 'Paste a link that starts with https://' }).max(500)]).nullish(),
  couponCode: z.string().trim().toUpperCase().nullish(), usageLimit: z.number().int().positive().nullish(), perCustomerLimit: z.number().int().positive().nullish(),
}).superRefine((b, c) => {
  const bad = (path: string, message: string) => c.addIssue({ code: 'custom', path: [path], message });
  if (b.endsAt < b.startsAt) bad('endsAt', 'Must be on or after the start date');
  if (!['banner', 'featured'].includes(b.type)) {
    if (!b.discountType) bad('discountType', 'Choose a discount type');
    if (!b.discountValue) bad('discountValue', 'Enter the discount');
    if (b.discountType === 'percent' && (b.discountValue ?? 0) > 100) bad('discountValue', 'Cannot be more than 100%');
  }
  if (b.type === 'banner' && !b.bannerUrl) bad('bannerUrl', 'Upload a banner image');
  if (b.type === 'coupon' && !/^[A-Z0-9]{3,20}$/.test(b.couponCode ?? '')) bad('couponCode', 'Use 3 to 20 letters and numbers');
  if ((b.type === 'featured' || b.type === 'service_offer' || !b.allServices) && !b.serviceIds.length) bad('serviceIds', 'Choose at least one service');
});
async function save(id: string | null, b: z.infer<typeof body>, db: Db) {
  const { serviceIds, couponCode, usageLimit, perCustomerLimit, ...d } = b;
  const discounted = !['banner', 'featured'].includes(b.type);
  const all = !['featured', 'service_offer'].includes(b.type) && b.allServices;
  const data = { ...d, allServices: all, bannerUrl: b.bannerUrl ?? null, linkUrl: b.type === 'banner' ? b.linkUrl ?? null : null, discountType: discounted ? b.discountType : null, discountValue: discounted ? b.discountValue : null, maxDiscount: discounted && b.discountType === 'percent' ? b.maxDiscount ?? null : null, minOrder: discounted ? b.minOrder : 0 };
  const p = id ? await update('promotions', id, data, db) : await insert('promotions', data, db);
  if (!p) throw notFound('Promotion');
  await db.query('DELETE FROM promotion_services WHERE promotion_id = $1', [p.id]);
  if (!all) await db.query('INSERT INTO promotion_services SELECT $1, id FROM unnest($2::uuid[]) id ON CONFLICT DO NOTHING', [p.id, serviceIds]);
  if (b.type === 'coupon') await insert('coupons', { promotionId: p.id, code: couponCode, usageLimit: usageLimit ?? null, perCustomerLimit: perCustomerLimit ?? null }, db, 'ON CONFLICT (promotion_id) DO UPDATE SET code = excluded.code, usage_limit = excluded.usage_limit, per_customer_limit = excluded.per_customer_limit');
  else await db.query('DELETE FROM coupons WHERE promotion_id = $1', [p.id]);
  return one(`${select} WHERE p.id = $1`, [p.id], db);
}
route('get', '/admin/promotions', { tag, summary: 'List promotions', auth: 'admin', perm: 'promotions.view', query: listQuery.extend({ type: z.string().optional(), state: z.string().optional() }) }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'p.name', 'c.code').when(q.type, 'p.type = ?', q.type).when(q.state, `${state} = ?`, q.state);
  const [data, total] = await Promise.all([rows(`${select} ${w.sql} ${orderBy(q.sort, { name: 'p.name', startsAt: 'p.starts_at', endsAt: 'p.ends_at', used: 'used_count' }, 'p.created_at DESC, p.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n FROM promotions p LEFT JOIN coupons c ON c.promotion_id = p.id ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('post', '/admin/promotions', { tag, summary: 'Create a promotion', auth: 'admin', perm: 'promotions.manage', body }, ({ body: b, user }) => tx(async (db) => { const p = await save(null, b, db); await audit(user, 'create', 'promotion', p!.id, `Created promotion "${b.name}"`, undefined, db); return p; }));
route('put', '/admin/promotions/:id', { tag, summary: 'Update a promotion', auth: 'admin', perm: 'promotions.manage', body }, ({ params, body: b, user }) => tx(async (db) => { const p = await save(params.id!, b, db); await audit(user, 'update', 'promotion', p!.id, `Updated promotion "${b.name}"`, undefined, db); return p; }));
route('patch', '/admin/promotions/:id/status', { tag, summary: 'Switch a promotion on or off', auth: 'admin', perm: 'promotions.manage', body: z.object({ isActive: z.boolean() }) }, async ({ params, body: b, user }) => {
  const p = await update('promotions', params.id!, b);
  if (!p) throw notFound('Promotion');
  await audit(user, 'update', 'promotion', p.id, `${b.isActive ? 'Activated' : 'Deactivated'} promotion "${p.name}"`);
  return one(`${select} WHERE p.id = $1`, [p.id]);
});
route('delete', '/admin/promotions/:id', { tag, summary: 'Delete an unused promotion', auth: 'admin', perm: 'promotions.manage' }, async ({ params, user }) => {
  const p = await one(`${select} WHERE p.id = $1`, [params.id]);
  if (!p) throw notFound('Promotion');
  if (await one('SELECT 1 FROM bookings WHERE promotion_id = $1 LIMIT 1', [params.id])) throw conflict('Bookings have used this promotion, so it is kept for your records. Switch it off instead');
  await rows('DELETE FROM promotions WHERE id = $1', [params.id]);
  await audit(user, 'delete', 'promotion', params.id!, `Deleted promotion "${p.name}"`);
});
