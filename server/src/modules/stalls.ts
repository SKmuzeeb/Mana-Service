// Shops that sell through us, and what each of them has. An item is a service that belongs to a stall, saved by the same code.
import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Db, type Row } from '../db.ts';
import { conflict, forbidden, invalid, notFound } from '../errors.ts';
import { camel, csvList, flag, limit, listQuery, optEmail, optText, optUpload, orderBy, Page, phone, route, text, time, uuid } from '../http.ts';
import type { AuthUser } from '../auth.ts';
import { audit, diff, tellShop } from '../lib/activity.ts';
import { bringsNow } from '../lib/booking.ts';
import { groupBody, unitName } from '../lib/groups.ts';
import { freeEmail, invite, inviteAgain, inviteState } from '../lib/invites.ts';
import { languages, nameOf, placeOf, requestLanguage, tr } from '../lib/i18n.ts';
import { liveLocation } from './locations.ts';
import { itemBody, serviceDetail, saveService, removeService } from './services.ts';

const tag = 'Stalls';
export const stallType = z.enum(['stall', 'restaurant']);
const body = z.object({
  type: stallType.default('stall'), ownerEmail: optEmail,
  name: text(80, 'Name'), categoryId: uuid, description: optText(300), photoUrl: optUpload, ownerName: z.string().trim().max(100).default(''), phone: z.union([z.literal('').transform(() => null), phone]).nullish(),
  address: z.string().trim().max(300).default(''), locationId: uuid.nullish(), everywhere: z.boolean().default(true), areaIds: z.array(uuid).max(500).default([]),
  opensAt: time.default('07:00'), closesAt: time.default('21:00'), daysOff: z.array(z.number().int().min(0).max(6)).max(6, 'Keep at least one day open').default([]), isOpen: z.boolean().default(true),
  commissionPercent: z.number('Enter a percentage').min(0, 'Enter 0 to 100').max(100, 'Enter 0 to 100').default(10), minOrder: z.number('Enter an amount').min(0, 'Enter 0 or more').max(100_000).default(0),
}).refine((b) => b.closesAt > b.opensAt, { path: ['closesAt'], message: 'Must be after the opening time' }).refine((b) => b.everywhere || b.areaIds.length, { path: ['areaIds'], message: 'Choose at least one area' });
const LIVE_ITEM = `s.stall_id = x.id AND s.deleted_at IS NULL`;
const select = `SELECT x.*, ${nameOf('category', 'x.category_id')} category_name, k.icon category_icon, ${placeOf('x.location_id')} place, to_char(x.opens_at, 'HH24:MI') opens_at, to_char(x.closes_at, 'HH24:MI') closes_at,
  (SELECT count(*) FROM services s WHERE ${LIVE_ITEM}) item_count, (SELECT count(*) FROM services s WHERE ${LIVE_ITEM} AND NOT s.in_stock) out_count,
  (SELECT jsonb_build_object('id', o.id, 'name', o.full_name, 'phone', o.phone, 'email', o.email, 'signed_in', o.user_id IS NOT NULL) FROM owners o WHERE o.id = x.owner_id) "owner",
  (SELECT count(*) FROM bookings b WHERE b.stall_id = x.id AND b.status NOT IN ('completed','cancelled','rejected')) open_orders,
  (SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'type', l.type, 'place', ${placeOf('l.id')}) ORDER BY l.name), '[]') FROM stall_areas a JOIN locations l ON l.id = a.location_id WHERE a.stall_id = x.id) areas
  FROM stalls x JOIN service_categories k ON k.id = x.category_id`;
const MONEY = ['wallet.view', 'wallet.manage'] as const;
export const money = (id: string, db?: Db) => one(`SELECT stall_earned($1) earned, stall_owed($1) owed`, [id], db);
export async function stall(id: string, db?: Db, withMoney = false): Promise<Row> {
  const x = uuid.safeParse(id).success ? await one(`${select} WHERE x.id = $1 AND x.deleted_at IS NULL`, [id], db) : undefined;
  if (!x) throw notFound('Stall');
  return withMoney ? { ...x, ...(await money(id, db)) } : x;
}
const seesMoney = (u: { permissions: Set<string> }) => MONEY.some((p) => u.permissions.has(p));
/** Its items follow the hours and the share of the stall, so each of them is set in one place only. */
async function follow(id: string, db: Db) {
  await db.query(`UPDATE services s SET commission_type = 'percent', commission_value = x.commission_percent FROM stalls x WHERE ${LIVE_ITEM} AND x.id = $1`, [id]);
  await db.query('DELETE FROM service_availability a USING services s WHERE s.id = a.service_id AND s.stall_id = $1 AND s.deleted_at IS NULL', [id]);
  await db.query(`INSERT INTO service_availability (service_id, weekday, start_time, end_time) SELECT s.id, d, h.f, h.t FROM stalls x JOIN services s ON ${LIVE_ITEM} CROSS JOIN generate_series(0, 6) d CROSS JOIN LATERAL (
    SELECT greatest(x.opens_at, p.f) f, least(x.closes_at, p.t) t FROM (VALUES ('00:00'::time, '10:00'::time), ('10:00', '14:00'), ('14:00', '18:00'), ('18:00', '24:00')) p(f, t)) h WHERE x.id = $1 AND h.f < h.t AND NOT d = ANY(x.days_off)`, [id]); // windows that customers choose from
}
export type StallBody = z.infer<typeof body>;
export async function save(id: string | null, b: Omit<StallBody, 'ownerEmail'>, db: Db, extra: Row = {}) {
  const g = await one('SELECT kind, parent_id FROM service_categories WHERE id = $1', [b.categoryId], db);
  if (!g || g.parent_id || g.kind !== 'goods') throw invalid('categoryId', 'Choose a delivery group, such as Veggies');
  const { areaIds, ...data } = b, row = { ...data, phone: b.phone ?? null, photoUrl: b.photoUrl ?? null, locationId: b.locationId ?? null, ...extra };
  const before = id ? await one('SELECT category_id FROM stalls WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id], db) : undefined;
  if (id && !before) throw notFound('Stall');
  if (before && before.category_id !== b.categoryId && (await one('SELECT 1 FROM services WHERE stall_id = $1 AND deleted_at IS NULL', [id], db))) throw invalid('categoryId', 'This stall already has items here. Add a second stall for the other group');
  const x = (id ? await update('stalls', id, { ...row, updatedAt: new Date() }, db) : await insert('stalls', row, db))!;
  await db.query('DELETE FROM stall_areas WHERE stall_id = $1', [x.id]);
  if (!b.everywhere) await db.query('INSERT INTO stall_areas SELECT $1, id FROM unnest($2::uuid[]) id ON CONFLICT DO NOTHING', [x.id, areaIds]);
  await follow(x.id, db);
  return x;
}

/** The office types an email address, and the owner gets a link to choose a password. Until they sign in, the address can still be corrected. */
async function ownerFor(x: Row, email: string | null | undefined, user: AuthUser, db: Db) {
  const o = x.owner_id ? await one('SELECT * FROM owners WHERE id = $1 FOR UPDATE', [x.owner_id], db) : undefined;
  if (o?.user_id || !email || o?.email?.toLowerCase() === email.toLowerCase()) return;
  const alone = o ? undefined : await one('SELECT o.* FROM owners o WHERE lower(o.email) = lower($1) AND NOT EXISTS (SELECT 1 FROM stalls s WHERE s.owner_id = o.id AND s.deleted_at IS NULL)', [email], db);
  if (alone) { await update('stalls', x.id, { ownerId: alone.id }, db); return; } // they signed up by themselves and wait for a stall
  await freeEmail('owner', email, db, o as { id: string } | undefined);
  const row = { fullName: x.owner_name || x.name, phone: x.phone, email }, made = (o ? await update('owners', o.id, { ...row, updatedAt: new Date() }, db) : await insert('owners', row, db))!;
  await update('stalls', x.id, { ownerId: made.id }, db);
  await invite('owner', made, user, db);
}
const withInvite = async (x: Row) => (x.owner ? { ...x, invite: await inviteState('owner', (await one('SELECT * FROM owners WHERE id = $1', [x.owner.id]))!) } : x);

const listing = listQuery.extend({ categoryId: uuid.optional() });
route('get', '/admin/stalls', { tag, summary: 'All stalls with their items, open orders and what we owe them', auth: 'admin', perm: 'services.view', query: listing }, async ({ query: q, user }) => {
  const w = new Where().add('x.deleted_at IS NULL').search(q.search, 'x.name', 'x.owner_name', 'x.phone').when(q.categoryId, 'x.category_id = ?', q.categoryId);
  const [data, total] = await Promise.all([rows(`${select} ${w.sql} ${orderBy(q.sort, { name: 'x.name', createdAt: 'x.created_at' }, "(x.state = 'pending') DESC, k.display_order, x.name, x.id")} ${limit(q)}`, w.values), one(`SELECT count(*) n FROM stalls x ${w.sql}`, w.values)]);
  return new Page(seesMoney(user) ? await Promise.all(data.map(async (x) => ({ ...x, ...(await money(x.id)) }))) : data, q, total!.n);
});
route('get', '/admin/stalls/:id', { tag, summary: 'One stall', auth: 'admin', perm: 'services.view' }, async ({ params, user }) => withInvite(await stall(params.id!, undefined, seesMoney(user))));
route('post', '/admin/stalls/:id/invite', { tag, summary: 'Email the owner a new link to choose their password', auth: 'admin', perm: 'services.publish' }, async ({ params, user }) => {
  const x = await stall(params.id!);
  if (!x.owner) throw invalid('ownerEmail', 'Add the email address of the owner first');
  await inviteAgain('owner', x.owner.id, user);
});
route('post', '/admin/stalls/:id/review', { tag, summary: 'Accept a stall that its owner sent in, or send it back with a reason', auth: 'admin', perm: 'services.publish', body: z.object({ accept: z.boolean(), commissionPercent: z.number().min(0, 'Enter 0 to 100').max(100, 'Enter 0 to 100').optional(), reason: optText(300) }).refine((b) => b.accept || b.reason, { path: ['reason'], message: 'Say what they should change' }) }, ({ params, body: b, user, res }) => tx(async (db) => {
  res.locals.ok = true;
  const x = await stall(params.id!, db);
  await update('stalls', x.id, { state: b.accept ? 'live' : 'rejected', stateReason: b.accept ? '' : b.reason, commissionPercent: b.accept ? b.commissionPercent : undefined, updatedAt: new Date() }, db);
  if (b.accept) await follow(x.id, db);
  await db.query(b.accept ? `UPDATE services SET status = 'published', published_at = coalesce(published_at, now()) WHERE stall_id = $1 AND deleted_at IS NULL AND status = 'draft'` : `UPDATE services SET status = 'draft' WHERE stall_id = $1 AND deleted_at IS NULL AND status = 'published'`, [x.id]);
  await tellShop(x.id, b.accept ? 'live' : 'change', { shop: x.name, why: b.reason ?? '' }, db);
  await audit(user, 'update', 'stall', x.id, `${b.accept ? 'Accepted' : 'Sent back'} stall "${x.name}"`, b.reason ? { reason: b.reason } : undefined, db);
  return stall(x.id, db);
}));
route('post', '/admin/stalls', { tag, summary: 'Add a stall', auth: 'admin', perm: 'services.publish', body }, ({ body: { ownerEmail, ...b }, user }) => tx(async (db) => {
  const x = await save(null, b, db);
  await ownerFor(x, ownerEmail, user, db);
  await audit(user, 'create', 'stall', x.id, `Added stall "${x.name}"`, undefined, db);
  return stall(x.id, db);
}));
route('put', '/admin/stalls/:id', { tag, summary: 'Change a stall. Its items follow its hours and share.', auth: 'admin', perm: 'services.publish', body }, ({ params, body: { ownerEmail, ...b }, user }) => tx(async (db) => {
  const before = await stall(params.id!, db), x = await save(params.id!, b, db);
  await ownerFor(x, ownerEmail, user, db);
  await audit(user, 'update', 'stall', x.id, `Updated stall "${x.name}"`, diff(before, x, ['name', 'phone', 'everywhere', 'is_open', 'commission_percent', 'min_order']), db);
  return stall(x.id, db);
}));
route('patch', '/admin/stalls/:id/open', { tag, summary: 'Take orders for a stall, or stop them for now', auth: 'admin', perm: 'services.publish', body: z.object({ isOpen: z.boolean() }) }, ({ params, body: b, user }) => openStall(params.id!, b.isOpen, user));
export const openStall = (id: string, isOpen: boolean, user: AuthUser) => tx(async (db) => {
  const x = await stall(id, db);
  await update('stalls', x.id, { isOpen, updatedAt: new Date() }, db);
  await audit(user, 'update', 'stall', x.id, `${isOpen ? 'Opened' : 'Closed'} stall "${x.name}"`, undefined, db);
  return stall(x.id, db);
});
route('delete', '/admin/stalls/:id', { tag, summary: 'Remove a stall and its items. Old orders keep them.', auth: 'admin', perm: 'services.delete' }, ({ params, user }) => tx(async (db) => {
  const x = await stall(params.id!, db), m = (await money(x.id, db))!;
  if (x.open_orders) throw conflict(`"${x.name}" still has open orders. Finish them first, or close the stall for now`);
  if (m.owed > 0) throw conflict(`We still owe "${x.name}" ₹${m.owed}. Pay it first`);
  for (const s of await rows('SELECT id FROM services WHERE stall_id = $1 AND deleted_at IS NULL', [x.id], db)) await removeService(s.id, user, db);
  await update('stalls', x.id, { deletedAt: new Date(), isOpen: false }, db);
  await audit(user, 'delete', 'stall', x.id, `Removed stall "${x.name}"`, undefined, db);
}));

/* ---------- its items ---------- */
const said = z.object({ en: z.string().trim().min(1, 'Enter a name').max(120), te: z.string().trim().max(120).default(''), hi: z.string().trim().max(120).default('') });
export const item = z.object({
  name: said, description: optText(500), photoUrl: optUpload, categoryId: uuid.nullish(), price: z.number('Enter a price').positive('Enter a price').max(1_000_000), unit: unitName,
  step: z.number('Enter an amount').min(0.001, 'Enter an amount').max(1000).default(1), minQuantity: z.number().min(0.001).max(10_000).nullish(), maxQuantity: z.number().max(10_000).nullish(), inStock: z.boolean().default(true), fields: groupBody.fields.default([]),
});
export const items = `SELECT s.id, s.slug, ${nameOf('service', 's.id')} AS name, s.thumbnail_url photo_url, s.category_id, ${nameOf('category', 's.category_id')} category_name, c.icon category_icon, s.in_stock, s.status, s.own_fields fields, s.updated_at, p.amount price, p.unit, p.step, p.min_quantity, p.max_quantity,
  (SELECT jsonb_object_agg(t.language, t.name) FROM service_translations t WHERE t.service_id = s.id) names, (SELECT t.description FROM service_translations t WHERE t.service_id = s.id AND t.language = 'en') description
  FROM services s JOIN service_categories c ON c.id = s.category_id LEFT JOIN pricing_configurations p ON p.service_id = s.id`;
export const itemOf = async (stallId: string, id: string) => { const x = uuid.safeParse(id).success ? await one(`${items} WHERE s.id = $1 AND s.stall_id = $2 AND s.deleted_at IS NULL`, [id, stallId]) : undefined; if (!x) throw notFound('Item'); return x; };
route('get', '/admin/stalls/:id/items', { tag, summary: 'Everything a stall sells', auth: 'admin', perm: 'services.view' }, async ({ params }) => { await stall(params.id!); return rows(`${items} WHERE s.stall_id = $1 AND s.deleted_at IS NULL ORDER BY c.display_order, name`, [params.id]); });
export async function saveItem(stallId: string, id: string | null, b: z.infer<typeof item>, user: Parameters<typeof saveService>[2]) {
  if (!user.permissions.has('services.publish')) throw forbidden('You need publishing rights to change what a stall sells');
  const x = await stall(stallId), old = id ? camel(await serviceDetail((await itemOf(stallId, id)).id)) as any : undefined, about = b.description || b.name.en, { codes, fallback } = await languages();
  const part = b.categoryId ?? x.category_id;
  if ((await one('SELECT category_root($1) r', [part]))!.r !== x.category_id) throw invalid('categoryId', 'Choose a part of this stall\'s group');
  const translations = Object.fromEntries(codes.filter((c) => c === fallback || c in b.name).map((c) => { const t = old?.translations?.[c] ?? {}; return [c, { ...t, name: b.name[c as 'en'], ...(c === fallback && { shortDescription: about.slice(0, 200), description: about }) }]; }));
  const full = itemBody.parse({
    requiredCustomerInfo: ['address'], confirmationType: 'instant', ...old, slug: '', serviceType: 'home', categoryId: part, status: x.state === 'live' ? 'published' : 'draft', // customers see nothing of a stall that the office has not accepted yet
    thumbnailUrl: b.photoUrl, translations, onlineBooking: true, commissionType: 'percent', commissionValue: x.commission_percent,
    pricing: { model: 'unit', amount: b.price, unit: b.unit, step: b.step, minQuantity: b.minQuantity ?? undefined, maxQuantity: b.maxQuantity ?? undefined }, allLocations: old?.allLocations ?? true, locationIds: old?.locations.map((l: Row) => l.id) ?? [], providerIds: [],
    availability: old?.availability?.length ? old.availability : [{ weekday: 0, startTime: x.opens_at, endTime: x.closes_at }],
  });
  const s = await saveService(id, full, user, { stallId, inStock: b.inStock, ownFields: JSON.stringify(b.fields) });
  await tx((db) => follow(stallId, db));
  return itemOf(stallId, s.id);
}
route('post', '/admin/stalls/:id/items', { tag, summary: 'Add an item to a stall', auth: 'admin', perm: 'services.manage', body: item }, ({ params, body: b, user }) => saveItem(params.id!, null, b, user));
route('put', '/admin/stalls/:id/items/:itemId', { tag, summary: 'Change an item', auth: 'admin', perm: 'services.manage', body: item }, ({ params, body: b, user }) => saveItem(params.id!, params.itemId!, b, user));
route('patch', '/admin/stalls/:id/items/:itemId/stock', { tag, summary: 'In stock, or out for now', auth: 'admin', perm: 'services.manage', body: z.object({ inStock: z.boolean() }) }, async ({ params, body: b, user }) => {
  const s = await itemOf(params.id!, params.itemId!);
  await update('services', s.id, b);
  await audit(user, 'update', 'service', s.id, `"${s.name}" is ${b.inStock ? 'in stock' : 'out of stock'}`);
  return itemOf(params.id!, s.id);
});
route('delete', '/admin/stalls/:id/items/:itemId', { tag, summary: 'Remove an item. Old orders keep it.', auth: 'admin', perm: 'services.delete' }, async ({ params, user }) => { const s = await itemOf(params.id!, params.itemId!); await tx((db) => removeService(s.id, user, db)); });

/* ---------- what we pay them ---------- */
route('get', '/admin/stalls/:id/payments', { tag, summary: 'What a stall earned, what we sent, and what we still owe', auth: 'admin', perm: [...MONEY] }, async ({ params }) => {
  await stall(params.id!);
  return { ...(await money(params.id!)), waiting: await one(`SELECT id, amount, sent_to, created_at FROM withdrawals WHERE stall_id = $1 AND status = 'requested'`, [params.id]), payments: await rows('SELECT y.id, y.amount, y.reference, y.created_at, u.full_name created_by FROM stall_payments y LEFT JOIN users u ON u.id = y.created_by WHERE y.stall_id = $1 ORDER BY y.created_at DESC LIMIT 200', [params.id]) };
});
route('post', '/admin/stalls/:id/payments', { tag, summary: 'Record money that was sent to a stall', auth: 'admin', perm: 'wallet.manage', body: z.object({ amount: z.number('Enter an amount').positive('Enter an amount').max(10_000_000).multipleOf(0.01, 'Use at most two decimals'), reference: optText(100) }) }, ({ params, body: b, user }) => tx(async (db) => {
  await db.query('SELECT 1 FROM stalls WHERE id = $1 FOR UPDATE', [params.id]);
  const x = await stall(params.id!, db), { owed: all } = (await money(x.id, db))!, asked = (await one(`SELECT coalesce(sum(amount), 0) n FROM withdrawals WHERE stall_id = $1 AND status = 'requested'`, [x.id], db))!.n, owed = Math.round((all - asked) * 100) / 100;
  if (b.amount > owed && asked > 0) throw invalid('amount', `They asked to withdraw ₹${asked}. Mark that as sent on the Wallet page first.`);
  if (b.amount > owed) throw invalid('amount', owed > 0 ? `We owe them ₹${owed}` : 'We owe them nothing now');
  await insert('stall_payments', { stallId: x.id, ...b, createdBy: user.id }, db);
  await audit(user, 'create', 'stall', x.id, `Paid ₹${b.amount} to "${x.name}"`, { reference: b.reference }, db);
  return money(x.id, db);
}));

/* ---------- customers ---------- */
const NOW = `(now() AT TIME ZONE 'Asia/Kolkata')`;
const shown = (lang: string, place: string) => `SELECT x.id, x.name, coalesce(auto_text(x.description, ${lang}), x.description) description, x.photo_url, x.category_id, ${tr('category', 'name', 'x.category_id', lang)} category_name, k.icon category_icon, to_char(x.opens_at, 'HH24:MI') opens_at, to_char(x.closes_at, 'HH24:MI') closes_at, x.days_off, x.is_open, x.min_order,
  x.is_open AND NOT extract(dow FROM ${NOW})::int = ANY(x.days_off) AND ${NOW}::time BETWEEN x.opens_at AND x.closes_at open_now, i.n item_count, i.names FROM stalls x JOIN service_categories k ON k.id = x.category_id AND category_live(k.id)
  CROSS JOIN LATERAL (SELECT count(*) n, (array_agg(${tr('service', 'name', 's.id', lang)} ORDER BY s.is_popular DESC, s.published_at DESC))[1:4] names FROM services s WHERE ${LIVE_ITEM} AND s.status = 'published' AND category_live(s.category_id) AND (${place}::uuid IS NULL OR offered_at(s.id, s.all_locations, (SELECT path FROM locations WHERE id = ${place})))) i
  WHERE x.deleted_at IS NULL AND x.state = 'live' AND i.n > 0 AND (${place}::uuid IS NULL OR EXISTS (SELECT 1 FROM locations here WHERE here.id = ${place} AND ${liveLocation('here')}))`;
route('get', '/public/stalls', { tag: 'Public catalogue', summary: 'Stalls that deliver, with a few of their items', query: z.object({ lang: z.string().optional(), categoryId: uuid.optional(), locationId: uuid.optional(), ids: csvList, open: flag }) }, async ({ query: q, req }) => {
  const list = await rows(`${shown('$1', '$2')} AND ($3::uuid IS NULL OR x.category_id = $3) AND ($4::text[] IS NULL OR x.id::text = ANY($4)) ORDER BY x.is_open DESC, open_now DESC, x.name, x.id LIMIT 200`, [await requestLanguage(req), q.locationId ?? null, q.categoryId ?? null, q.ids?.length ? q.ids : null]);
  // Every shop shares the same delivery people, so one look is enough.
  const brings = q.locationId && list[0] ? await bringsNow(list[0].id, q.locationId) : 'yes';
  return list.map((x) => ({ ...x, brings }));
});
route('get', '/public/stalls/:id', { tag: 'Public catalogue', summary: 'One stall. Its items come from /public/services?stallId=', query: z.object({ lang: z.string().optional(), locationId: uuid.optional() }) }, async ({ params, query: q, req }) => {
  const x = uuid.safeParse(params.id).success ? await one(`${shown('$1', '$2')} AND x.id = $3`, [await requestLanguage(req), q.locationId ?? null, params.id]) : undefined;
  if (!x) throw notFound('Stall');
  return { ...x, brings: q.locationId ? await bringsNow(x.id, q.locationId) : 'yes' };
});
