import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { insert, one, pool, rows, tx, update, Where, type Db, type Row } from '../db.ts';
import { AppError, forbidden, invalid, notFound } from '../errors.ts';
import { oneKind } from '../lib/kinds.ts';
import { csvList, flag, limit, listQuery, optText, optUpload, orderBy, Page, route, slug, time, uploadUrl, uuid } from '../http.ts';
import { audit, diff } from '../lib/activity.ts';
import { sendCsv } from '../lib/csv.ts';
import { unitName } from '../lib/groups.ts';
import { follow, translateSoon } from '../lib/translate.ts';
import { languages, nameOf, placeOf } from '../lib/i18n.ts';
import { freeSlug, slugify } from './categories.ts';

export const CUSTOMER_INFO = ['address', 'landmark', 'alternate_phone', 'problem_description', 'photos', 'preferred_language'] as const;
const money = z.number('Enter an amount').min(0, 'Cannot be negative').max(10_000_000);
const nullableInt = (min: number, max: number) => z.number().int().min(min, `Use ${min} or more`).max(max, `Use ${max} or less`).nullish();
const words = (n: number) => z.array(z.string().trim().min(1).max(120)).max(n).default([]);

const translation = z.object({
  name: z.string().trim().max(120).default(''), shortDescription: optText(200), description: optText(10_000), bookingRequirements: optText(2000),
  inclusions: words(30), keywords: words(30), seoTitle: optText(120), seoDescription: optText(300),
});
export const pricing = z.object({
  model: z.enum(['fixed', 'starting', 'range', 'hourly', 'quote', 'free', 'unit']), amount: money.nullish(), maxAmount: money.nullish(), minimumHours: z.number().min(0.5).max(24).nullish(),
  unit: unitName.nullish(), step: z.number().min(0.001).max(1000).nullish(), minQuantity: z.number().min(0.001).max(10_000).nullish(), maxQuantity: z.number().max(10_000).nullish(),
}).superRefine((p, c) => {
  if (['fixed', 'starting', 'range', 'hourly', 'unit'].includes(p.model) && p.amount == null) c.addIssue({ code: 'custom', path: ['amount'], message: 'Enter an amount' });
  if (p.model === 'range' && !(p.maxAmount != null && p.maxAmount > (p.amount ?? 0))) c.addIssue({ code: 'custom', path: ['maxAmount'], message: 'Must be higher than the minimum' });
  if (p.model !== 'unit') return;
  const step = p.step ?? 1, min = p.minQuantity ?? step, whole = (n: number) => Math.abs(n / step - Math.round(n / step)) < 1e-6;
  if (!p.unit) c.addIssue({ code: 'custom', path: ['unit'], message: 'Choose a unit' });
  if (!whole(min)) c.addIssue({ code: 'custom', path: ['minQuantity'], message: `Use steps of ${step}` });
  if (p.maxQuantity != null && (p.maxQuantity < min || !whole(p.maxQuantity))) c.addIssue({ code: 'custom', path: ['maxQuantity'], message: p.maxQuantity < min ? 'Must not be less than the minimum' : `Use steps of ${step}` });
}).transform((p) => ({ // drop values that do not belong to the chosen model
  model: p.model, amount: ['quote', 'free'].includes(p.model) ? null : p.amount!, maxAmount: p.model === 'range' ? p.maxAmount! : null, minimumHours: p.model === 'hourly' ? p.minimumHours ?? 1 : null,
  ...(p.model === 'unit' ? { unit: p.unit!, step: p.step ?? 1, minQuantity: p.minQuantity ?? p.step ?? 1, maxQuantity: p.maxQuantity ?? Math.round((p.step ?? 1) * Math.max(20, Math.ceil((p.minQuantity ?? 0) / (p.step ?? 1))) * 1000) / 1000 } : { unit: null, step: null, minQuantity: null, maxQuantity: null }),
}));
const slot = z.object({ weekday: z.number().int().min(0).max(6), startTime: time, endTime: time }).refine((s) => s.endTime > s.startTime, { path: ['endTime'], message: 'Must be after the start time' });
export const slots = z.array(slot).max(70).superRefine((list, c) => {
  for (let d = 0; d < 7; d++) {
    const day = list.filter((s) => s.weekday === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (day.some((s, i) => i > 0 && s.startTime < day[i - 1]!.endTime)) c.addIssue({ code: 'custom', message: 'Time slots on the same day overlap' });
  }
});
export const itemBody = z.object({
  slug: z.union([z.literal(''), slug]).optional(), categoryId: uuid, status: z.enum(['draft', 'published', 'archived']).default('draft'),
  serviceType: z.enum(['home', 'online', 'at_location']), offeringType: z.enum(['individual', 'package']).default('individual'), durationMinutes: nullableInt(5, 14_400),
  thumbnailUrl: optUpload, gallery: z.array(uploadUrl).max(12).default([]), requiredCustomerInfo: z.array(z.enum(CUSTOMER_INFO)).default([]),
  translations: z.record(z.string(), translation), pricing: pricing.nullish(), // a draft may not have a price yet
  allLocations: z.boolean().default(true), locationIds: z.array(uuid).max(5000).default([]), serviceRadiusKm: z.number().min(0.5).max(500).nullish(), availability: slots.default([]),
  allowProviders: z.boolean().default(true), providerApprovalRequired: z.boolean().default(true), minProviderRating: z.number().min(1).max(5).nullish(), providerIds: z.array(uuid).max(1000).default([]),
  onlineBooking: z.boolean().default(true), confirmationType: z.enum(['instant', 'manual']).default('manual'),
  cancellationAllowed: z.boolean().default(true), cancellationWindowHours: z.number().int().min(0).max(720).default(2), cancellationFeePercent: z.number().min(0).max(100).default(0),
  rescheduleAllowed: z.boolean().default(true), rescheduleWindowHours: z.number().int().min(0).max(720).default(2), maxReschedules: z.number().int().min(0).max(20).default(2),
  minAdvanceHours: z.number().int().min(0).max(720).default(1), maxAdvanceDays: z.number().int().min(1).max(365).default(30), advanceAmount: z.number().min(0).max(5000).default(20),
  commissionType: z.enum(['percent', 'flat']).optional(), commissionValue: z.number('Enter an amount').min(0, 'Cannot be negative').max(100_000).optional(), // left as they are when not sent
  isFeatured: z.boolean().default(false), isPopular: z.boolean().default(false), showOnHomepage: z.boolean().default(false),
}).superRefine((s, c) => {
  if ((s.commissionType === undefined) !== (s.commissionValue === undefined)) c.addIssue({ code: 'custom', path: ['commissionValue'], message: 'Enter an amount' });
  if (s.commissionType === 'percent' && (s.commissionValue ?? 0) > 100) c.addIssue({ code: 'custom', path: ['commissionValue'], message: 'Cannot be more than 100%' });
});
const body = itemBody;
type Body = z.infer<typeof body>;

const listSelect = `SELECT s.id, s.slug, s.stall_id, (SELECT name FROM stalls WHERE id = s.stall_id) stall_name, s.status, s.service_type, s.offering_type, s.thumbnail_url, s.online_booking, s.all_locations, s.advance_amount, s.commission_type, s.commission_value, s.is_featured, s.is_popular, s.rating_avg, s.rating_count,
  s.created_at, s.updated_at, s.published_at, s.category_id, ${nameOf('service', 's.id')} AS name, ${nameOf('category', 's.category_id')} category_name, c.icon category_icon, to_jsonb(p) - 'service_id' - 'updated_at' pricing,
  (SELECT count(DISTINCT weekday) FROM service_availability a WHERE a.service_id = s.id) available_days,
  (SELECT count(*) FROM service_locations l WHERE l.service_id = s.id AND l.offered) location_count, (SELECT count(*) FROM service_locations l WHERE l.service_id = s.id AND NOT l.offered) off_count,
  (SELECT array_agg(language ORDER BY language) FROM service_translations t WHERE t.service_id = s.id) languages`;
const from = 'FROM services s JOIN service_categories c ON c.id = s.category_id LEFT JOIN pricing_configurations p ON p.service_id = s.id';

export const inCategory = (col: string) => `${col} IN (WITH RECURSIVE d AS (SELECT id FROM service_categories WHERE id = ? UNION ALL SELECT k.id FROM service_categories k JOIN d ON k.parent_id = d.id) SELECT id FROM d)`;

const query = listQuery.extend({ status: csvList, categoryId: uuid.optional(), serviceType: z.enum(['home', 'online', 'at_location']).optional(), pricingModel: z.string().optional(), locationId: uuid.optional(), featured: flag, kind: z.enum(['visit', 'goods']).optional() });
function filters(q: z.infer<typeof query>) {
  const w = new Where().add('s.deleted_at IS NULL');
  w.when(q.status?.length, 's.status = ANY(?)', q.status).when(q.categoryId, inCategory('s.category_id'), q.categoryId).when(q.serviceType, 's.service_type = ?', q.serviceType);
  w.when(q.kind, 'service_kind(s.id) = ?', q.kind).when(q.pricingModel, 'p.model = ?', q.pricingModel).when(q.featured !== undefined, 's.is_featured = ?', q.featured);
  w.when(q.locationId, 'offered_at(s.id, s.all_locations, (SELECT path FROM locations WHERE id = ?))', q.locationId);
  if (q.search) {
    const p = w.param(`%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
    w.add(`(s.slug ILIKE ${p} OR EXISTS (SELECT 1 FROM service_translations t WHERE t.service_id = s.id AND (t.name ILIKE ${p} OR t.short_description ILIKE ${p} OR array_to_string(t.keywords, ' ') ILIKE ${p})))`);
  }
  return w;
}
const sorts = { name: 'name', createdAt: 's.created_at', updatedAt: 's.updated_at', status: 's.status', price: 'p.amount', category: 'category_name', rating: 's.rating_avg' };

export async function serviceDetail(id: string, db?: Db) {
  const s = await one(`SELECT s.*, ${nameOf('service', 's.id')} AS name, ${nameOf('category', 's.category_id')} category_name, c.icon category_icon, to_jsonb(p) - 'service_id' - 'updated_at' pricing,
    (SELECT jsonb_object_agg(t.language, to_jsonb(t) - 'service_id' - 'language' - 'updated_at') FROM service_translations t WHERE t.service_id = s.id) translations,
    (SELECT coalesce(jsonb_agg(i.url ORDER BY i.sort_order), '[]') FROM service_images i WHERE i.service_id = s.id) gallery,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI')) ORDER BY a.weekday, a.start_time), '[]') FROM service_availability a WHERE a.service_id = s.id) availability,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'type', l.type, 'place', ${placeOf('l.id')}) ORDER BY l.name), '[]') FROM service_locations sl JOIN locations l ON l.id = sl.location_id WHERE sl.service_id = s.id AND sl.offered) locations,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'type', l.type, 'place', ${placeOf('l.id')}) ORDER BY l.name), '[]') FROM service_locations sl JOIN locations l ON l.id = sl.location_id WHERE sl.service_id = s.id AND NOT sl.offered) not_in,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'photo_url', pr.photo_url, 'status', pr.status, 'approval', ps.status, 'source', ps.source, 'rating_avg', pr.rating_avg, 'rating_count', pr.rating_count) ORDER BY pr.full_name), '[]')
      FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id WHERE ps.service_id = s.id) providers
    ${from} WHERE s.id = $1 AND s.deleted_at IS NULL`, [id], db);
  if (!s) throw notFound('Service');
  return s;
}

const detail = serviceDetail;
/** What a service still needs before customers can see it. Shared by the form, bulk publish and status changes. */
async function publishProblems(id: string, db: Db) {
  const s = await detail(id, db);
  const { fallback } = await languages();
  const t = s.translations?.[fallback] ?? {};
  const f: Record<string, string> = {};
  if (!t.short_description) f[`translations.${fallback}.shortDescription`] = 'Add a short description before publishing';
  if (!t.description) f[`translations.${fallback}.description`] = 'Add a detailed description before publishing';
  if (!s.pricing) f['pricing.amount'] = 'Set a price before publishing';
  if (s.online_booking && !s.availability.length) f.availability = 'Choose at least one available day, or turn off online booking';
  if (!s.all_locations && !s.locations.length) f.locationIds = 'Choose at least one location, or make it available everywhere';
  return { service: s, fields: f };
}
async function setStatus(id: string, status: 'draft' | 'published' | 'archived', user: AuthUser, db: Db) {
  if (status === 'published') {
    const { fields, service } = await publishProblems(id, db);
    if (Object.keys(fields).length) throw new AppError(422, 'validation_failed', `"${service.name}" is not ready to publish`, fields);
  }
  const s = await one(`UPDATE services SET status = $2, published_at = CASE WHEN $2 = 'published' THEN coalesce(published_at, now()) ELSE published_at END WHERE id = $1 AND deleted_at IS NULL RETURNING id, ${nameOf('service', 'services.id')} AS name`, [id, status], db);
  if (!s) throw notFound('Service');
  await audit(user, status === 'published' ? 'publish' : 'update', 'service', id, `${{ published: 'Published', draft: 'Unpublished', archived: 'Archived' }[status]} "${s.name}"`, undefined, db);
}

/** `extra` is for an item of a stall. */
export async function saveService(id: string | null, b: Body, user: AuthUser, extra: Row = {}) {
  return tx(async (db) => {
    const before = id ? await one('SELECT * FROM services WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id], db) : undefined;
    if (id && !before) throw notFound('Service');
    // Someone without publish rights may edit a draft, but not change what customers already see.
    if (!user.permissions.has('services.publish') && (b.status !== (before?.status ?? 'draft') || before?.status === 'published')) throw forbidden('You need publishing rights to change a live service');
    if (!(await one('SELECT 1 FROM service_categories WHERE id = $1', [b.categoryId], db))) throw invalid('categoryId', 'Choose a category');
    const { codes, fallback } = await languages();
    const name = b.translations[fallback]?.name;
    if (!name) throw invalid(`translations.${fallback}.name`, 'Service name is required');

    const { translations, pricing: price, gallery, locationIds, availability, providerIds, status, slug: wanted, ...columns } = b;
    const data = { ...columns, ...extra, thumbnailUrl: b.thumbnailUrl ?? null, durationMinutes: b.durationMinutes ?? null, serviceRadiusKm: b.serviceType === 'home' ? b.serviceRadiusKm ?? null : null, minProviderRating: b.minProviderRating ?? null,
      slug: wanted || before?.slug || await freeSlug('services', slugify(name), db) };
    const s = id ? (await update('services', id, data, db))! : await insert('services', { ...data, createdBy: user.id }, db);

    const had = Object.fromEntries((await rows('SELECT * FROM service_translations WHERE service_id = $1', [s.id], db)).map((x) => [x.language, x]));
    for (const code of codes) {
      if (!translations[code]) continue;
      const t = follow(had, translations, code, fallback);
      if (![t.name, t.shortDescription, t.description, t.bookingRequirements, ...t.inclusions, ...t.keywords].some(Boolean)) { await db.query('DELETE FROM service_translations WHERE service_id = $1 AND language = $2', [s.id, code]); continue; }
      await insert('service_translations', { serviceId: s.id, language: code, ...t }, db, `ON CONFLICT (service_id, language) DO UPDATE SET ${['name', 'short_description', 'description', 'booking_requirements', 'inclusions', 'keywords', 'seo_title', 'seo_description'].map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = now()`);
    }
    if (!price) await db.query('DELETE FROM pricing_configurations WHERE service_id = $1', [s.id]);
    else await insert('pricing_configurations', { serviceId: s.id, ...price }, db, 'ON CONFLICT (service_id) DO UPDATE SET model = excluded.model, amount = excluded.amount, max_amount = excluded.max_amount, minimum_hours = excluded.minimum_hours, unit = excluded.unit, step = excluded.step, min_quantity = excluded.min_quantity, max_quantity = excluded.max_quantity, updated_at = now()');
    await db.query('DELETE FROM service_images WHERE service_id = $1', [s.id]);
    await db.query('INSERT INTO service_images (service_id, url, sort_order) SELECT $1, url, n FROM unnest($2::text[]) WITH ORDINALITY g(url, n)', [s.id, gallery]);
    // Areas where the office switched this service off stay off. So do areas switched on inside them while the service stays everywhere.
    if (!b.allLocations || !before?.all_locations) await db.query('DELETE FROM service_locations WHERE service_id = $1 AND offered AND ($2 OR location_id <> ALL($3::uuid[]))', [s.id, b.allLocations, locationIds]);
    if (!b.allLocations) await db.query('INSERT INTO service_locations (service_id, location_id) SELECT $1, id FROM unnest($2::uuid[]) id ON CONFLICT (service_id, location_id) DO UPDATE SET offered = true', [s.id, locationIds]);
    await db.query('DELETE FROM service_availability WHERE service_id = $1', [s.id]);
    for (const a of availability) await insert('service_availability', { serviceId: s.id, ...a }, db);
    if (user.permissions.has('providers.manage')) {
      await db.query(`DELETE FROM provider_services WHERE service_id = $1 AND source = 'admin' AND provider_id <> ALL($2::uuid[])`, [s.id, providerIds]);
      await db.query(`INSERT INTO provider_services (provider_id, service_id, status, source) SELECT id, $1, 'approved', 'admin' FROM unnest($2::uuid[]) id ON CONFLICT (provider_id, service_id) DO UPDATE SET status = 'approved'`, [s.id, providerIds]);
    }
    await oneKind((await rows('SELECT provider_id FROM provider_services WHERE service_id = $1', [s.id], db)).map((x) => x.provider_id), db, 'providerIds'); // also when it moved to a group of the other kind
    if (status === 'published' || status !== (before?.status ?? 'draft')) {
      if (status !== before?.status) await setStatus(s.id, status, user, db);
      else { // still live: an edit must not leave it incomplete
        const { fields } = await publishProblems(s.id, db);
        if (Object.keys(fields).length) throw new AppError(422, 'validation_failed', 'A published service must stay complete', fields);
      }
    }
    await audit(user, id ? 'update' : 'create', 'service', s.id, `${id ? 'Updated' : 'Created'} service "${name}"`, before && diff(before, s, ['slug', 'category_id', 'service_type', 'online_booking', 'all_locations', 'confirmation_type', 'advance_amount', 'commission_type', 'commission_value', 'is_featured', 'is_popular', 'show_on_homepage']), db);
    translateSoon();
    return detail(s.id, db);
  });
}

const save = (id: string | null, b: Body, user: AuthUser) => saveService(id, b, user);
const tag = 'Services';
route('get', '/admin/services', { tag, summary: 'List services', auth: 'admin', perm: 'services.view', query }, async ({ query: q }) => {
  const w = filters(q);
  const [data, total] = await Promise.all([
    rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 's.created_at DESC, s.id')} ${limit(q)}`, w.values),
    one(`SELECT count(*) n ${from} ${w.sql}`, w.values),
  ]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/services/counts', { tag, summary: 'Number of services in each status', auth: 'admin', perm: 'services.view', query: z.object({ kind: z.enum(['visit', 'goods']).optional() }) }, ({ query: q }) =>
  one(`SELECT count(*) "all", count(*) FILTER (WHERE status = 'published') published, count(*) FILTER (WHERE status = 'draft') draft, count(*) FILTER (WHERE status = 'archived') archived FROM services WHERE deleted_at IS NULL AND ($1::text IS NULL OR service_kind(id) = $1)`, [q.kind ?? null]));
route('get', '/admin/services/export', { tag, summary: 'Export filtered services as CSV', auth: 'admin', perm: 'services.view', query }, async ({ query: q, res }) => {
  const w = filters(q);
  const data = await rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 's.created_at DESC, s.id')}`, w.values);
  sendCsv(res, 'services', [['Name', 'name'], ['Category', 'category_name'], ['Type', 'service_type'], ['Offering', 'offering_type'], ['Pricing', 'model'], ['Amount (INR)', 'amount'], ['Per', 'unit'], ['Max amount (INR)', 'max_amount'], ['Status', 'status'], ['Days available', 'available_days'], ['Rating', 'rating_avg'], ['Reviews', 'rating_count'], ['Slug', 'slug'], ['Created', 'created_at']],
    data.map((r) => ({ ...r, ...r.pricing })));
});
route('post', '/admin/services/bulk', { tag, summary: 'Publish, unpublish, archive or delete several services', auth: 'admin', perm: ['services.publish', 'services.delete'], body: z.object({ ids: z.array(uuid).min(1).max(200), action: z.enum(['publish', 'unpublish', 'archive', 'delete']) }) }, async ({ body: b, user, res }) => {
  if (!user.permissions.has(b.action === 'delete' ? 'services.delete' : 'services.publish')) throw forbidden();
  const failed: Row[] = [];
  for (const id of b.ids) {
    try {
      await tx((db) => (b.action === 'delete' ? remove(id, user, db) : setStatus(id, { publish: 'published', unpublish: 'draft', archive: 'archived' }[b.action as 'publish'] as 'published', user, db)));
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      failed.push({ id, message: e.message, reasons: Object.values(e.fields ?? {}) });
    }
  }
  res.locals.ok = true;
  return { succeeded: b.ids.length - failed.length, failed };
});
route('post', '/admin/services/advance', { tag, summary: 'Set what customers pay online to book, for several services at once', auth: 'admin', perm: 'services.publish', body: z.object({ ids: z.array(uuid).min(1).max(200), amount: z.number('Enter an amount').min(0, 'Enter 0 or more').max(5000, 'Enter ₹5,000 or less') }) }, async ({ body: b, user, res }) => {
  res.locals.ok = true;
  return tx(async (db) => {
    const done = await rows('UPDATE services SET advance_amount = $2, updated_at = now() WHERE id = ANY($1) AND deleted_at IS NULL RETURNING id', [b.ids, b.amount], db);
    for (const s of done) await audit(user, 'update', 'service', s.id, `Booking advance set to ₹${b.amount}`, undefined, db);
    return { succeeded: done.length };
  });
});
route('post', '/admin/services', { tag, summary: 'Create a service', auth: 'admin', perm: 'services.manage', body }, ({ body: b, user }) => save(null, b, user));
route('get', '/admin/services/:id', { tag, summary: 'Service with translations, pricing, coverage and providers', auth: 'admin', perm: 'services.view' }, ({ params }) => detail(params.id!));
route('get', '/admin/services/:id/stats', { tag, summary: 'Booking performance for one service', auth: 'admin', perm: 'services.view' }, async ({ params, user }) => {
  const s = await one(`SELECT count(*) bookings, count(*) FILTER (WHERE status = 'completed') completed, count(*) FILTER (WHERE status IN ('cancelled','rejected')) cancelled,
    count(*) FILTER (WHERE created_at > now() - interval '30 days') last30, coalesce(sum(total) FILTER (WHERE status = 'completed'), 0) completed_value FROM bookings WHERE service_id = $1`, [params.id]);
  if (!user.permissions.has('reports.financial')) delete s!.completed_value;
  return s;
});
route('put', '/admin/services/:id', { tag, summary: 'Update a service', auth: 'admin', perm: 'services.manage', body }, ({ params, body: b, user }) => save(params.id!, b, user));
route('patch', '/admin/services/:id/status', { tag, summary: 'Publish, unpublish or archive', auth: 'admin', perm: 'services.publish', body: z.object({ status: z.enum(['draft', 'published', 'archived']) }) }, ({ params, body: b, user }) => tx(async (db) => { await setStatus(params.id!, b.status, user, db); return detail(params.id!, db); }));
route('post', '/admin/services/:id/duplicate', { tag, summary: 'Copy a service as a new draft', auth: 'admin', perm: 'services.manage' }, async ({ params, user }) => {
  const s = await detail(params.id!);
  const { fallback } = await languages();
  const { camel } = await import('../http.ts');
  const c = camel(s);
  for (const code of Object.keys(c.translations)) if (code === fallback) c.translations[code].name += ' (copy)';
  const copy = await save(null, body.parse({ ...c, slug: '', status: 'draft', locationIds: s.locations.map((l: Row) => l.id), providerIds: [], isFeatured: false, isPopular: false, showOnHomepage: false }), user);
  await pool.query('INSERT INTO service_locations SELECT $2, location_id, offered FROM service_locations WHERE service_id = $1 ON CONFLICT DO NOTHING', [s.id, copy.id]);
  return detail(copy.id);
});
/** Soft delete: past bookings keep their service, and the slug becomes free again. */
const remove = (id: string, user: AuthUser, db: Db) => removeService(id, user, db);
export async function removeService(id: string, user: AuthUser, db: Db) {
  const s = await one(`UPDATE services SET deleted_at = now(), status = 'archived', slug = 'deleted-' || replace(id::text, '-', '') WHERE id = $1 AND deleted_at IS NULL RETURNING ${nameOf('service', 'services.id')} AS name`, [id], db);
  if (!s) throw notFound('Service');
  if (await one(`SELECT 1 FROM bookings WHERE service_id = $1 AND status NOT IN ('completed','cancelled','rejected') LIMIT 1`, [id], db)) throw new AppError(409, 'conflict', `"${s.name}" has open bookings. Archive it instead, or finish those bookings first`);
  await audit(user, 'delete', 'service', id, `Deleted service "${s.name}"`, undefined, db);
}
route('delete', '/admin/services/:id', { tag, summary: 'Delete a service', auth: 'admin', perm: 'services.delete' }, ({ params, user }) => tx((db) => remove(params.id!, user, db)));
