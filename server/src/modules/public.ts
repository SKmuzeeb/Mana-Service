// Read-only catalogue used by the customer and provider apps. No sign-in needed; only published data is exposed.
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.ts';
import { insert, one, rows, Where, type Row } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { csvList, flag, isoDate, limit, listQuery, orderBy, Page, phone, route, text, uuid } from '../http.ts';
import { instantNow, openSlots, shared, together } from '../lib/booking.ts';
import { siteUrls } from '../lib/addresses.ts';
import { fieldsIn } from '../lib/groups.ts';
import { requestLanguage, tr } from '../lib/i18n.ts';
import { resetWay } from '../lib/codes.ts';
import { getSettings } from '../lib/settings.ts';
import { liveLocation } from './locations.ts';
import { inCategory } from './services.ts';

const tag = 'Public catalogue';
/** A category is visible only while it and all of its parents are active. */
const liveCategories = `live AS (SELECT id, parent_id FROM service_categories WHERE parent_id IS NULL AND is_active UNION ALL SELECT c.id, c.parent_id FROM service_categories c JOIN live ON c.parent_id = live.id WHERE c.is_active)`;
const card = (lang: string) => `s.id, s.slug, ${tr('service', 'name', 's.id', lang)} AS name, ${tr('service', 'short_description', 's.id', lang)} short_description, s.category_id, ${tr('category', 'name', 's.category_id', lang)} category_name, c.icon category_icon,
  s.service_type, s.offering_type, s.duration_minutes, s.thumbnail_url, category_root(s.category_id) group_id, service_kind(s.id) kind, s.stall_id, st.name stall_name, s.in_stock AND coalesce(st.is_open, true) in_stock, jsonb_array_length(service_fields(s.id)) > 0 asks, s.online_booking, s.is_featured, s.is_popular, s.rating_avg, s.rating_count, jsonb_build_object('model', p.model, 'amount', p.amount, 'max_amount', p.max_amount, 'minimum_hours', p.minimum_hours, 'currency', p.currency, 'unit', p.unit, 'step', p.step, 'min_quantity', p.min_quantity, 'max_quantity', p.max_quantity) pricing`;
const from = `FROM services s JOIN live ON live.id = s.category_id JOIN service_categories c ON c.id = s.category_id LEFT JOIN pricing_configurations p ON p.service_id = s.id LEFT JOIN stalls st ON st.id = s.stall_id`;
const published = `s.status = 'published' AND s.deleted_at IS NULL`;

route('get', '/public/config', { tag, summary: 'Business details and languages for app start-up' }, async () => {
  const { businessName, tagline, supportPhone, supportEmail, acceptNewProviders, address } = await getSettings();
  return { businessName, tagline, supportPhone, supportEmail, address, acceptNewProviders, sites: await siteUrls(), googleClientId: config.GOOGLE_CLIENT_ID, assistant: !!(config.GROQ_KEY || config.GEMINI_KEY), resetCodes: resetWay(), languages: await rows('SELECT code, name, native_name, is_default FROM languages WHERE is_active ORDER BY sort_order') };
});
route('get', '/public/i18n/:language', { tag, summary: 'Interface text for one language, keyed by English source' }, async ({ params, res }) => {
  const list = await rows('SELECT key, value FROM ui_translations WHERE language = $1', [params.language]);
  res.json({ data: Object.fromEntries(list.map((r) => [r.key, r.value])) }); // keys are sentences, so skip camel-casing
});
route('get', '/public/categories', { tag, summary: 'Active categories, flat, with parent ids. With locationId, only services offered there are counted.', query: z.object({ lang: z.string().optional(), locationId: uuid.optional() }) }, async ({ req, query: q }) => rows(`WITH RECURSIVE ${liveCategories} SELECT c.id, c.parent_id, c.slug, c.icon, c.cover_url, c.kind, c.display_order, ${tr('category', 'name', 'c.id', '$1')} AS name, ${tr('category', 'description', 'c.id', '$1')} description,
  (SELECT count(*) FROM services s WHERE s.category_id = c.id AND ${published} AND ($2::uuid IS NULL OR offered_at(s.id, s.all_locations, (SELECT path FROM locations WHERE id = $2)))) service_count FROM service_categories c JOIN live ON live.id = c.id ORDER BY c.display_order, name`, [await requestLanguage(req), q.locationId ?? null]));

const query = listQuery.extend({ lang: z.string().optional(), categoryId: uuid.optional(), locationId: uuid.optional(), serviceType: z.enum(['home', 'online', 'at_location']).optional(), featured: flag, popular: flag, homepage: flag, ids: csvList, stallId: uuid.optional(), kind: z.enum(['visit', 'goods']).optional() });
route('get', '/public/services', { tag, summary: 'Published services', query }, async ({ query: q, req }) => {
  const w = new Where();
  const lang = w.param(await requestLanguage(req));
  w.add(`${published} AND ${lang}::text IS NOT NULL`).when(q.stallId, 's.stall_id = ?', q.stallId).when(q.kind, 'service_kind(s.id) = ?', q.kind).when(q.categoryId, inCategory('s.category_id'), q.categoryId).when(q.serviceType, 's.service_type = ?', q.serviceType)
    .when(q.featured !== undefined, 's.is_featured = ?', q.featured).when(q.ids?.length, 's.id::text = ANY(?)', q.ids).when(q.popular !== undefined, 's.is_popular = ?', q.popular).when(q.homepage !== undefined, 's.show_on_homepage = ?', q.homepage)
    .when(q.locationId, `EXISTS (SELECT 1 FROM locations here WHERE here.id = ? AND ${liveLocation('here')} AND offered_at(s.id, s.all_locations, here.path))`, q.locationId);
  if (q.search) { const p = w.param(`%${q.search.replace(/[\\%_]/g, '\\$&')}%`); w.add(`EXISTS (SELECT 1 FROM service_translations t WHERE t.service_id = s.id AND (t.name ILIKE ${p} OR t.short_description ILIKE ${p} OR array_to_string(t.keywords, ' ') ILIKE ${p} OR t.language = 'en' AND auto_text(t.name, ${lang}) ILIKE ${p}))`); }
  const [data, total] = await Promise.all([
    rows(`WITH RECURSIVE ${liveCategories} SELECT ${card(lang)} ${from} ${w.sql} ${orderBy(q.sort, { name: 'name', price: 'p.amount', rating: 's.rating_avg', newest: 's.published_at' }, 's.is_featured DESC, s.is_popular DESC, s.published_at DESC, s.id')} ${limit(q)}`, w.values),
    one(`WITH RECURSIVE ${liveCategories} SELECT count(*) n ${from} ${w.sql}`, w.values),
  ]);
  return new Page(data, q, total!.n);
});
route('get', '/public/services/:slug', { tag, summary: 'One published service in full' }, async ({ params, req }) => {
  const s = await one(`WITH RECURSIVE ${liveCategories} SELECT ${card('$2')}, ${['description', 'booking_requirements', 'inclusions', 'seo_title', 'seo_description'].map((f) => `${tr('service', f, 's.id', '$2')} ${f}`).join(', ')}, s.required_customer_info, g.kind, ${fieldsIn('service_fields(s.id)', '$2')} fields, s.confirmation_type, s.all_locations, s.service_radius_km,
    jsonb_build_object('cancellation_allowed', s.cancellation_allowed, 'cancellation_window_hours', s.cancellation_window_hours, 'cancellation_fee_percent', s.cancellation_fee_percent, 'reschedule_allowed', s.reschedule_allowed, 'reschedule_window_hours', s.reschedule_window_hours, 'max_reschedules', s.max_reschedules, 'min_advance_hours', s.min_advance_hours, 'max_advance_days', s.max_advance_days) rules,
    (SELECT coalesce(jsonb_agg(url ORDER BY sort_order), '[]') FROM service_images WHERE service_id = s.id) gallery,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('weekday', weekday, 'start_time', to_char(start_time, 'HH24:MI'), 'end_time', to_char(end_time, 'HH24:MI')) ORDER BY weekday, start_time), '[]') FROM service_availability WHERE service_id = s.id) availability,
    (SELECT coalesce(jsonb_agg(x), '[]') FROM (SELECT r.rating, r.comment, r.admin_response, r.created_at, split_part(cu.full_name, ' ', 1) customer_name FROM reviews r JOIN customers cu ON cu.id = r.customer_id WHERE r.service_id = s.id AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 10) x) reviews
    ${from} JOIN service_categories g ON g.id = category_root(s.category_id) WHERE ${published} AND s.slug = $1`, [params.slug, await requestLanguage(req)]);
  if (!s) throw notFound('Service');
  return s;
});
route('get', '/public/services/:slug/reviews', { tag, summary: 'Every published review of a service', query: listQuery.extend({ lang: z.string().optional() }) }, async ({ params, query: q }) => {
  const s = await one(`SELECT s.id FROM services s WHERE ${published} AND s.slug = $1`, [params.slug]);
  if (!s) throw notFound('Service');
  const [data, total] = await Promise.all([rows(`SELECT r.id, r.rating, r.comment, r.admin_response, r.created_at, split_part(cu.full_name, ' ', 1) customer_name FROM reviews r JOIN customers cu ON cu.id = r.customer_id WHERE r.service_id = $1 AND r.status = 'published' ORDER BY r.created_at DESC, r.id ${limit(q)}`, [s.id]), one(`SELECT count(*) n FROM reviews WHERE service_id = $1 AND status = 'published'`, [s.id])]);
  return new Page(data, q, total!.n);
});
route('get', '/public/services/:slug/slots', { tag, summary: 'Bookable time windows on a date, when someone who covers the place is working and free', query: z.object({ date: isoDate, locationId: uuid.optional(), bookingId: uuid.optional() }) }, async ({ params, query: q }) => {
  const slugs = [...new Set(params.slug!.split(','))].slice(0, 30), list = await rows(`SELECT s.* FROM services s WHERE ${published} AND s.slug = ANY($1) AND s.online_booking AND category_live(s.category_id)`, [slugs]); // several, separated by commas, for a basket
  if (list.length < slugs.length) throw notFound('Service');
  const moved = q.bookingId ? await one('SELECT location_id FROM bookings WHERE id = $1', [q.bookingId]) : undefined;
  return openSlots(list, q.date, { locationId: q.locationId ?? moved?.location_id, booking: q.bookingId });
});
route('get', '/public/instant', { tag, summary: 'Whether things from a shop can be brought right away, and when it opens next', query: z.object({ slugs: z.string().max(4000), locationId: uuid.optional() }) }, async ({ query: q }) => {
  const slugs = [...new Set(q.slugs.split(',').filter(Boolean))].slice(0, 30), list = await rows(`SELECT s.* FROM services s WHERE ${published} AND s.slug = ANY($1)`, [slugs]);
  if (!list.length) throw notFound('Service');
  return instantNow(list, q.locationId);
});
route('get', '/public/basket', { tag, summary: 'What is in a basket, and the rules and hours that all of it shares', query: z.object({ slugs: z.string().max(4000), lang: z.string().optional() }) }, async ({ query: q, req }) => {
  const slugs = [...new Set(q.slugs.split(',').filter(Boolean))].slice(0, 30);
  const items = await rows(`WITH RECURSIVE ${liveCategories} SELECT ${card('$2')}, g.kind, ${fieldsIn('service_fields(s.id)', '$2')} fields ${from} JOIN service_categories g ON g.id = category_root(s.category_id) WHERE ${published} AND s.online_booking AND s.slug = ANY($1) ORDER BY array_position($1::text[], s.slug)`, [slugs, await requestLanguage(req)]);
  if (!items.length) return { items };
  const list = await rows('SELECT s.* FROM services s WHERE s.id = ANY($1)', [items.map((x) => x.id)]), s = together(list), hours = await rows('SELECT service_id, weekday, start_time, end_time FROM service_availability WHERE service_id = ANY($1) ORDER BY start_time', [items.map((x) => x.id)]) as (Row & { start_time: string; end_time: string })[];
  const stall = items[0]!.stall_id ? await one(`SELECT id, name, photo_url, min_order, is_open FROM stalls WHERE id = $1`, [items[0]!.stall_id]) : null;
  return { items, stall, service_type: s.service_type, confirmation_type: s.confirmation_type, required_customer_info: s.required_customer_info, rules: Object.fromEntries(['cancellation_allowed', 'cancellation_window_hours', 'cancellation_fee_percent', 'reschedule_allowed', 'reschedule_window_hours', 'max_reschedules', 'min_advance_hours', 'max_advance_days'].map((k) => [k, s[k]])),
    availability: [0, 1, 2, 3, 4, 5, 6].flatMap((d) => shared(list.map((x) => hours.filter((h) => h.service_id === x.id && h.weekday === d))).map(({ start_time, end_time }) => ({ weekday: d, start_time, end_time }))) };
});
route('get', '/public/locations', { tag, summary: 'Places where Shaan operates. Browse with parentId, or search by name or PIN code.', query: listQuery.extend({ parentId: uuid.optional(), type: csvList }) }, async ({ query: q }) => {
  const w = new Where().add(liveLocation('l')).search(q.search, 'l.name', 'l.pincode').when(q.parentId, 'l.parent_id = ?', q.parentId).when(q.type?.length, 'l.type = ANY(?)', q.type);
  const [data, total] = await Promise.all([rows(`SELECT l.id, l.parent_id, l.type, l.name, l.pincode, (SELECT string_agg(a.name, ', ' ORDER BY location_rank(a.type) DESC) FROM locations a WHERE a.id = ANY(l.path) AND a.id <> l.id AND a.type <> 'country') AS within FROM locations l ${w.sql} ORDER BY location_rank(l.type), l.name ${limit(q)}`, w.values), one(`SELECT count(*) n FROM locations l ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
const KM = 15;
const spot = { latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) };
/** Services that someone at this place can book. */
const servedAt = (l: string) => `(SELECT count(*) FROM services s WHERE ${published} AND s.category_id IN (SELECT id FROM live) AND offered_at(s.id, s.all_locations, ${l}.path))`;
route('post', '/public/locations/near', { tag, summary: 'The place we serve nearest to a position, or the nearest one we know when we are not there yet. The position is not kept.', body: z.object(spot) }, async ({ body: b, res }) => {
  res.locals.ok = true; // sent as a body so that nobody's position ends up in an address or a log
  const near = await rows(`WITH RECURSIVE ${liveCategories} SELECT l.id, l.name, l.type, l.pincode, ${liveLocation('l')} open, d.km, CASE WHEN ${liveLocation('l')} THEN ${servedAt('l')} ELSE 0 END services FROM locations l
    CROSS JOIN LATERAL (SELECT round((6371 * 2 * asin(least(1, sqrt(power(sin(radians(l.latitude::float8 - $1) / 2), 2) + cos(radians($1)) * cos(radians(l.latitude::float8)) * power(sin(radians(l.longitude::float8 - $2) / 2), 2)))))::numeric, 1) km) d
    WHERE l.type IN ('city','town','village','locality') AND l.latitude IS NOT NULL AND l.longitude IS NOT NULL ORDER BY d.km LIMIT 300`, [b.latitude, b.longitude]);
  // Without a single position to compare with, we cannot say that we are not there.
  if (!near.length) throw conflict('We could not match your position to a place. Please choose your place.');
  const served = near.filter((l) => l.open && l.services > 0), here = served.find((l) => l.km <= KM);
  return { place: here ? { id: here.id, name: here.name } : null, services: here?.services ?? 0, near_name: here ? null : near.find((l) => l.km <= KM)?.name ?? null, nearest: here || !served[0] || served[0].km > 150 ? null : { id: served[0].id, name: served[0].name, km: Math.round(served[0].km) } };
});
const asking = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please try again later.' } } });
route('post', '/public/area-requests', { tag, summary: 'Ask us to come to a place where we are not yet', use: [asking], body: z.object({ place: text(120, 'Place'), phone: z.union([z.literal('').transform(() => null), phone]).nullish(), latitude: spot.latitude.nullish(), longitude: spot.longitude.nullish() }) }, async ({ body: b }) => {
  const same = b.phone && (await one('SELECT 1 FROM area_requests WHERE phone = $1 AND lower(place) = lower($2)', [b.phone, b.place]));
  if (!same) await insert('area_requests', b);
});
route('get', '/public/home', { tag, summary: 'Home screen: banners, offers, featured, popular and homepage services' }, async ({ req }) => {
  const lang = await requestLanguage(req);
  const list = (cond: string) => rows(`WITH RECURSIVE ${liveCategories} SELECT ${card('$1')} ${from} WHERE ${published} AND ${cond} ORDER BY s.rating_avg DESC, s.published_at DESC LIMIT 12`, [lang]);
  const live = 'p.is_active AND current_date BETWEEN p.starts_at AND p.ends_at';
  const [promotions, featured, popular, homepage] = await Promise.all([
    rows(`SELECT p.id, coalesce(auto_text(p.name, $1), p.name) AS name, coalesce(auto_text(p.description, $1), p.description) description, p.type, p.banner_url, p.link_url, p.discount_type, p.discount_value, p.max_discount, p.min_order, p.ends_at, p.all_services, (SELECT coalesce(array_agg(service_id), '{}') FROM promotion_services WHERE promotion_id = p.id) service_ids FROM promotions p WHERE ${live} AND p.type NOT IN ('featured','coupon') ORDER BY p.starts_at DESC LIMIT 10`, [lang]),
    list(`(s.is_featured OR EXISTS (SELECT 1 FROM promotion_services ps JOIN promotions p ON p.id = ps.promotion_id WHERE ps.service_id = s.id AND p.type = 'featured' AND ${live}))`),
    list('s.is_popular'), list('s.show_on_homepage'),
  ]);
  return { promotions, featured, popular, homepage };
});
