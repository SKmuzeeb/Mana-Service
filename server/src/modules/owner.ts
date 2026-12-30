// StallResto: the owner of a stall or restaurant looks after it alone. Everything here stays inside the one stall that belongs to the signed-in owner.
import { rateLimit } from 'express-rate-limit';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { config } from '../config.ts';
import { insert, one, rows, tx, update, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { email, limit, listQuery, optText, optUpload, Page, phone, route, text, time, uuid } from '../http.ts';
import { audit, notifyTeam } from '../lib/activity.ts';
import { moveLogin } from '../lib/codes.ts';
import { verifyPassword } from '../lib/crypto.ts';
import { requestLanguage, tr } from '../lib/i18n.ts';
import { ringSoon } from '../lib/offers.ts';
import { answerOrder, orderCard, orderReady, ringingAt, stillWaiting } from '../lib/stall-orders.ts';
import { item, itemOf, items, money, openStall, save, saveItem, stall, stallType } from './stalls.ts';
import { removeService } from './services.ts';

const tag = 'StallResto';
/** The code that the office uses asks for the office's rights. The owner has them for their own stall only, because each route looks the stall up by its owner. */
const inCharge = (u: AuthUser): AuthUser => ({ ...u, permissions: new Set(['services.manage', 'services.publish', 'services.delete']) });
const own = async (u: AuthUser): Promise<Row | null> => { const x = await one('SELECT id FROM stalls WHERE owner_id = $1 AND deleted_at IS NULL', [u.profileId]); return x ? stall(x.id) : null; };
const mine = async (u: AuthUser): Promise<Row> => { const x = await own(u); if (!x) throw new AppError(404, 'no_stall', 'Add your stall or restaurant first'); return x; };
const me = async (u: AuthUser) => ({ ...(await one('SELECT o.id, o.full_name, o.phone, o.email, o.status, o.created_at, (SELECT x.password_hash IS NOT NULL FROM users x WHERE x.id = o.user_id) has_password FROM owners o WHERE o.id = $1', [u.profileId]))!, stall: await own(u) });

route('get', '/owner/me', { tag, summary: 'Own profile and stall', auth: 'owner' }, ({ user }) => me(user));
route('patch', '/owner/me', { tag, summary: 'Change own name, phone number or language', auth: 'owner', body: z.object({ fullName: text(100, 'Name').optional(), phone: phone.optional(), email: email.optional(), language: z.enum(['en', 'te', 'hi']).optional() }) }, async ({ user, body: { language, ...b } }) => {
  await tx(async (db) => {
    const old = (await one('SELECT * FROM owners WHERE id = $1 FOR UPDATE', [user.profileId], db))!, now = (await update('owners', old.id, { ...b, updatedAt: new Date() }, db))!;
    await moveLogin('owner', old, now, db, 'self');
    await update('users', user.id, { fullName: now.full_name, language }, db);
  });
  return me(user);
});
route('get', '/owner/groups', { tag, summary: 'Where a stall can stand, with the units and parts of each group', auth: 'owner' }, async ({ req }) => {
  const lang = await requestLanguage(req);
  return rows(`WITH RECURSIVE under AS (SELECT id, id root, 0 depth, display_order FROM service_categories WHERE parent_id IS NULL AND kind = 'goods' AND is_active UNION ALL SELECT c.id, u.root, u.depth + 1, c.display_order FROM service_categories c JOIN under u ON c.parent_id = u.id WHERE c.is_active)
    SELECT c.id, c.icon, c.cover_url photo_url, c.units, ${tr('category', 'name', 'c.id', '$1')} AS name, (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', ${tr('category', 'name', 'p.id', '$1')}) ORDER BY p.depth, p.display_order), '[]') FROM under p WHERE p.root = c.id AND p.depth > 0) parts FROM service_categories c JOIN under u ON u.id = c.id AND u.depth = 0 ORDER BY c.display_order, name`, [lang]);
});

/* ---------- the stall ---------- */
const body = z.object({
  type: stallType, name: text(80, 'Name'), categoryId: uuid, description: optText(300), photoUrl: optUpload, phone, address: text(300, 'Address'), locationId: uuid,
  opensAt: time, closesAt: time, daysOff: z.array(z.number().int().min(0).max(6)).max(6, 'Keep at least one day open').default([]), minOrder: z.number('Enter an amount').min(0, 'Enter 0 or more').max(100_000).default(0),
}).refine((b) => b.closesAt > b.opensAt, { path: ['closesAt'], message: 'Must be after the opening time' });
route('put', '/owner/stall', { tag, summary: 'Add the own stall, or change it. A new one waits for the office. What Homiwell keeps and where it delivers stay with the office.', auth: 'owner', body }, async ({ user, body: b }) => {
  await tx(async (db) => {
    await db.query('SELECT 1 FROM owners WHERE id = $1 FOR UPDATE', [user.profileId]); // tapped twice
    const old = await one('SELECT id FROM stalls WHERE owner_id = $1 AND deleted_at IS NULL', [user.profileId], db), x = old ? await stall(old.id, db) : null;
    const kept = { everywhere: x?.everywhere ?? true, areaIds: x?.areas.map((a: Row) => a.id) ?? [], isOpen: x?.is_open ?? true, commissionPercent: x?.commission_percent ?? 10, ownerName: user.name };
    const again = !x || x.state === 'rejected', s = await save(x?.id ?? null, { ...b, ...kept }, db, again ? { ownerId: user.profileId, state: 'pending', stateReason: '' } : {});
    await audit(user, x ? 'update' : 'create', 'stall', s.id, `${x ? 'Changed' : 'Added'} "${s.name}" in StallResto`, undefined, db);
    if (again) await notifyTeam('services.publish', { type: 'stall', title: `${s.name} wants to sell with us`, body: `${user.name} sent in a ${b.type}. Check it and accept it.`, link: `/stalls/${s.id}` }, db);
  });
  return me(user);
});
route('patch', '/owner/stall/open', { tag, summary: 'Take orders, or stop them for now', auth: 'owner', body: z.object({ isOpen: z.boolean() }) }, async ({ user, body: b }) => { await openStall((await mine(user)).id, b.isOpen, user); return me(user); });

/* ---------- the menu ---------- */
route('get', '/owner/items', { tag, summary: 'The own menu', auth: 'owner' }, async ({ user }) => rows(`${items} WHERE s.stall_id = $1 AND s.deleted_at IS NULL ORDER BY c.display_order, name`, [(await mine(user)).id]));
route('post', '/owner/items', { tag, summary: 'Add an item', auth: 'owner', body: item }, async ({ user, body: b }) => saveItem((await mine(user)).id, null, b, inCharge(user)));
route('put', '/owner/items/:id', { tag, summary: 'Change an item', auth: 'owner', body: item }, async ({ user, params, body: b }) => saveItem((await mine(user)).id, params.id!, b, inCharge(user)));
route('patch', '/owner/items/:id', { tag, summary: 'Change only the price, or whether it is in stock', auth: 'owner', body: z.object({ price: z.number('Enter a price').positive('Enter a price').max(1_000_000).optional(), inStock: z.boolean().optional() }) }, async ({ user, params, body: b }) => {
  const x = await mine(user), s = await itemOf(x.id, params.id!);
  await tx(async (db) => {
    if (b.inStock != null) await update('services', s.id, { inStock: b.inStock }, db);
    if (b.price != null && b.price !== s.price) { await db.query('UPDATE pricing_configurations SET amount = $2, updated_at = now() WHERE service_id = $1', [s.id, b.price]); await audit(user, 'update', 'service', s.id, `Price of "${s.name}": ₹${s.price} to ₹${b.price}`, undefined, db); }
  });
  return itemOf(x.id, s.id);
});
route('delete', '/owner/items/:id', { tag, summary: 'Remove an item. Old orders keep it.', auth: 'owner' }, async ({ user, params }) => { const s = await itemOf((await mine(user)).id, params.id!); await tx((db) => removeService(s.id, inCharge(user), db)); });

/* ---------- orders ---------- */
const WHICH = { open: `b.status NOT IN ('completed','cancelled','rejected')`, done: `b.status IN ('completed','cancelled','rejected')` };
route('get', '/owner/orders', { tag, summary: 'Own orders. One whose advance is not paid yet is left out.', auth: 'owner', query: listQuery.extend({ which: z.enum(['open', 'done']).default('open') }) }, async ({ user, query: q, req }) => {
  const x = await mine(user), where = `WHERE b.stall_id = $1 AND NOT b.advance_waiting AND ${WHICH[q.which]}`;
  const [data, total] = await Promise.all([rows(`SELECT ${orderCard('$2')} FROM bookings b ${where} ORDER BY b.created_at ${q.which === 'open' ? 'ASC' : 'DESC'}, b.id ${limit(q)}`, [x.id, await requestLanguage(req)]), one(`SELECT count(*) n FROM bookings b ${where}`, [x.id])]);
  return new Page(data, q, total!.n);
});
route('get', '/owner/orders/:id', { tag, summary: 'One own order', auth: 'owner' }, async ({ user, params, req }) => {
  const b = uuid.safeParse(params.id).success ? await one(`SELECT ${orderCard('$3')} FROM bookings b WHERE b.id = $1 AND b.stall_id = $2 AND NOT b.advance_waiting`, [params.id, (await mine(user)).id, await requestLanguage(req)]) : undefined;
  if (!b) throw notFound('Order');
  return b;
});
route('get', '/owner/offers', { tag, summary: 'Orders that are ringing now', auth: 'owner' }, async ({ user, req }) => ringingAt(user.profileId!, await requestLanguage(req)));
const said = async (res: Response, r: ReturnType<typeof answerOrder>) => { res.locals.ok = true; const x = await r; ringSoon(); return x; };
route('post', '/owner/orders/:id/accept', { tag, summary: 'Yes, we make it. Delivery people are called now.', auth: 'owner' }, ({ user, params, res }) => said(res, answerOrder(params.id!, true, { ownerId: user.profileId! })));
route('post', '/owner/orders/:id/decline', { tag, summary: 'No, we cannot. The order is cancelled and the customer pays nothing.', auth: 'owner', body: z.object({ reason: optText(200) }) }, ({ user, params, body: b, res }) => said(res, answerOrder(params.id!, false, { ownerId: user.profileId! }, b.reason)));
route('post', '/owner/orders/:id/ready', { tag, summary: 'It is packed. The delivery person is told.', auth: 'owner' }, async ({ user, params }) => { await orderReady(params.id!, user.profileId!); ringSoon(); });
const answers = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } }), key = z.string().min(20).max(100);
route('post', '/owner/ringing/:id', { tag, summary: 'Is this order still ringing? For the lock screen, with the key that came with the alert.', use: [answers], body: z.object({ key }) }, async ({ params, body: b, res }) => { res.locals.ok = true; return { ringing: await stillWaiting(params.id!, b.key) }; });
route('post', '/owner/ringing/:id/answer', { tag, summary: 'Accept or decline an order from the lock screen', use: [answers], body: z.object({ key, accept: z.boolean() }).loose() }, ({ params, body: b, res }) => said(res, answerOrder(params.id!, b.accept, { key: b.key })));
route('post', '/admin/bookings/:id/stall-answer', { tag: 'Stalls', summary: 'Answer an order for a stall that does not', auth: 'admin', perm: 'bookings.manage', body: z.object({ accept: z.boolean(), reason: optText(200) }) }, ({ params, body: b, user, res }) => said(res, answerOrder(params.id!, b.accept, { staff: { id: user.id, name: user.name, type: 'admin' } }, b.reason)));

/* ---------- money ---------- */
route('get', '/owner/money', { tag, summary: 'Own sales, what Homiwell still owes, and what it paid', auth: 'owner' }, async ({ user }) => {
  const x = await mine(user), today = `(b.completed_at AT TIME ZONE 'Asia/Kolkata')::date`, now = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
  return { ...(await money(x.id)), commission_percent: x.commission_percent,
    ...(await one(`SELECT count(*) FILTER (WHERE ${today} = ${now}) today_orders, coalesce(sum(b.price) FILTER (WHERE ${today} = ${now}), 0) today_sales, count(*) FILTER (WHERE date_trunc('month', ${today}) = date_trunc('month', ${now})) month_orders, coalesce(sum(b.price) FILTER (WHERE date_trunc('month', ${today}) = date_trunc('month', ${now})), 0) month_sales FROM bookings b WHERE b.stall_id = $1 AND b.status = 'completed'`, [x.id]))!,
    payments: await rows('SELECT id, amount, reference, created_at FROM stall_payments WHERE stall_id = $1 ORDER BY created_at DESC LIMIT 100', [x.id]) };
});

/* ---------- the app itself ---------- */
route('get', '/owner/notifications', { tag, summary: 'Own notifications', auth: 'owner' }, ({ user }) => rows('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [user.id]));
route('post', '/owner/notifications/read', { tag, summary: 'Mark all notifications as read', auth: 'owner' }, async ({ user }) => { await rows('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [user.id]); });
route('put', '/owner/me/device', { tag, summary: 'Ring for new orders on this phone. It stops when this session ends.', auth: 'owner', body: z.object({ token: z.string().min(20).max(4096) }) }, async ({ user, body: b }) => { await insert('devices', { token: b.token, userId: user.id, sessionId: user.sessionId }, undefined, 'ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, session_id = excluded.session_id, updated_at = now()'); });
const closing = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many attempts. Please try again in a few minutes.' } } });
route('post', '/owner/me/delete', { tag, summary: 'Delete the own account, for good. The stall closes and goes back to the office.', auth: 'owner', use: [closing], body: z.object({ password: z.string().max(128).default('') }) }, async ({ user, body: b }) => {
  const u = (await one('SELECT password_hash FROM users WHERE id = $1', [user.id]))!;
  if (u.password_hash && !(await verifyPassword(u.password_hash, b.password))) throw invalid('password', 'That is not your password');
  await tx(async (db) => {
    const x = await one('SELECT id, name FROM stalls WHERE owner_id = $1 AND deleted_at IS NULL FOR UPDATE', [user.profileId], db);
    if (x) {
      if (await one(`SELECT 1 FROM bookings WHERE stall_id = $1 AND status NOT IN ('completed','cancelled','rejected')`, [x.id], db)) throw conflict('You still have open orders. Finish them first, then delete your account.');
      const { owed } = (await money(x.id, db))!;
      if (owed > 0) throw conflict(`We still owe you ₹${owed}. Wait until it is paid, then delete your account.`);
      await update('stalls', x.id, { ownerId: null, ownerName: '', phone: null, isOpen: false, updatedAt: new Date() }, db);
      await notifyTeam('services.publish', { type: 'stall', title: `The owner of ${x.name} deleted their account`, body: 'The stall is closed now.', link: `/stalls/${x.id}` }, db);
    }
    await db.query('DELETE FROM invites WHERE profile_id = $1', [user.profileId]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    await db.query('DELETE FROM owners WHERE id = $1', [user.profileId]);
  });
});
