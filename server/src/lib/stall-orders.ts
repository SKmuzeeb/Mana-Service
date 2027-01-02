// An order from a stall rings at the stall first. Delivery people are called only after it says yes.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';
import { one, rows, tx, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { notifyTeam, tellCustomer, tellProvider } from './activity.ts';
import { history, lock, setBookingStatus, type Actor } from './booking.ts';
import { itemsIn, LOOKS_UNTIL } from './groups.ts';
import { jobName, placeOf } from './i18n.ts';
import type { Push } from './push.ts';

const AGAIN = 30, TELL_OFFICE = 3;
const OPEN = `b.stall_answer = 'waiting' AND b.rings AND b.provider_id IS NULL AND b.status IN ('requested','pending_confirmation','confirmed') AND ${LOOKS_UNTIL} > localtimestamp`;
const keyOf = (id: string) => createHmac('sha256', config.JWT_SECRET).update(`stall-order:${id}`).digest('base64url');
const rightKey = (id: string, key: string) => { const a = Buffer.from(keyOf(id)), b = Buffer.from(key); return a.length === b.length && timingSafeEqual(a, b); };
const NOW = { te: 'కస్టమర్ వెయిట్ చేస్తున్నారు', hi: 'ग्राहक इंतज़ार कर रहा है', en: 'The customer is waiting' } as Record<string, string>;

/** What the owner sees. Never the customer's number or full address: the delivery person has those. */
export const orderCard = (lang: string) => `b.id, b.code, b.status, b.stall_answer, b.stall_answered_at, b.ready_at, b.created_at, b.completed_at, b.price, b.provider_earning share, b.customer_notes, b.cancel_reason, b.more, ${jobName(lang)} name, ${itemsIn(lang)} items, ${placeOf('b.location_id')} place,
  (SELECT split_part(c.full_name, ' ', 1) FROM customers c WHERE c.id = b.customer_id) customer_name, (SELECT jsonb_build_object('name', p.full_name, 'phone', CASE WHEN b.status = 'provider_assigned' THEN p.phone END) FROM providers p WHERE p.id = b.provider_id) rider, ${OPEN} ringing`;
export async function ringingAt(ownerId: string, lang: string) {
  return (await rows(`SELECT ${orderCard('$2')} FROM bookings b JOIN stalls x ON x.id = b.stall_id WHERE x.owner_id = $1 AND ${OPEN} ORDER BY b.created_at`, [ownerId, lang])).map((o) => ({ ...o, key: keyOf(o.id) }));
}
export async function stillWaiting(id: string, key: string) {
  if (!rightKey(id, key)) throw notFound('Order');
  return !!(await one(`SELECT 1 FROM bookings b WHERE b.id = $1 AND ${OPEN}`, [id]));
}
/** The alerts that are due, and a word to the office about stalls that do not answer. */
export async function callStalls(): Promise<Push[]> {
  const due = await rows(`UPDATE bookings b SET stall_ring_at = now() + interval '${AGAIN} seconds' WHERE b.stall_ring_at <= now() AND ${OPEN} RETURNING b.id`), out: Push[] = [];
  for (const { id } of due) {
    const o = await one(`SELECT u.id user_id, u.language, b.price, x.name stall, coalesce((SELECT s.thumbnail_url FROM booking_items i JOIN services s ON s.id = i.service_id WHERE i.booking_id = b.id AND s.thumbnail_url <> '' ORDER BY i.position LIMIT 1), x.photo_url) photo, (SELECT string_agg(coalesce((SELECT t.name FROM service_translations t WHERE t.service_id = i.service_id AND t.language = u.language), (SELECT t.name FROM service_translations t WHERE t.service_id = i.service_id AND t.language = 'en')) || ' × ' || i.quantity::float8, ', ' ORDER BY i.position) FROM booking_items i WHERE i.booking_id = b.id) what
      FROM bookings b JOIN stalls x ON x.id = b.stall_id JOIN owners o ON o.id = x.owner_id JOIN users u ON u.id = o.user_id WHERE b.id = $1`, [id]);
    if (o) out.push({ userId: o.user_id, data: { type: 'ring', id, key: keyOf(id), service: String(o.what ?? '').slice(0, 190), when: NOW[o.language] ?? NOW.en!, place: '', price: o.price == null ? '' : `₹${Number(o.price).toLocaleString('en-IN')}`, distance: '', photo: o.photo ?? '' } });
  }
  await tx(async (db) => {
    for (const b of await rows(`UPDATE bookings b SET stall_told_at = now() WHERE b.stall_told_at IS NULL AND b.created_at < now() - interval '${TELL_OFFICE} minutes' AND ${OPEN} RETURNING b.id, b.code, b.stall_id`, [], db)) {
      const x = (await one('SELECT name, phone FROM stalls WHERE id = $1', [b.stall_id], db))!;
      await notifyTeam('bookings.manage', { type: 'booking', title: `${x.name} has not answered ${b.code}`, body: `Call them${x.phone ? ` on ${x.phone}` : ''}, then accept or decline the order for them.`, link: `/bookings/${b.id}` }, db);
    }
  });
  return out;
}

type Who = { ownerId: string } | { key: string } | { staff: Actor };
/** Yes calls the delivery people. No cancels the order without a fee, and the office returns what was paid. */
export async function answerOrder(id: string, accept: boolean, who: Who, reason = '') {
  if ('key' in who && !rightKey(id, who.key)) throw notFound('Order');
  return tx(async (db) => {
    const x = await one('SELECT x.name, x.owner_id FROM bookings b JOIN stalls x ON x.id = b.stall_id WHERE b.id = $1', [id], db);
    if (!x || ('ownerId' in who && x.owner_id !== who.ownerId)) throw notFound('Order');
    const b = await lock(db, id), actor: Actor = 'staff' in who ? who.staff : { id: null, name: x.name, type: 'system' };
    if (b.stall_answer === 'accepted' && accept) return { bookingId: id }; // answered twice, on the lock screen and in the app
    if (b.stall_answer !== 'waiting' || !b.rings || !['requested', 'pending_confirmation', 'confirmed'].includes(b.status)) throw new AppError(409, 'taken', 'This order was already answered or cancelled');
    await update('bookings', id, { stallAnswer: accept ? 'accepted' : 'declined', stallAnsweredAt: new Date(), ...(accept && { ringNextAt: new Date() }) }, db);
    if (accept) {
      await history(db, id, actor, 'stall_accepted', b.status, b.status, x.name);
      await tellCustomer(b, 'shopyes', { shop: x.name }, db);
    } else {
      await setBookingStatus(db, id, 'cancelled', actor, reason ? `${x.name}: ${reason}` : `${x.name} could not take this order`);
      await notifyTeam('bookings.manage', { type: 'booking', title: `${x.name} declined ${b.code}`, body: reason, link: `/bookings/${id}` }, db);
    }
    return { bookingId: accept ? id : null };
  });
}
/** Everything is packed, so the delivery person can come in and take it. */
export const orderReady = (id: string, ownerId: string) => tx(async (db: Db) => {
  const x: Row | undefined = await one('SELECT x.name FROM bookings b JOIN stalls x ON x.id = b.stall_id WHERE b.id = $1 AND x.owner_id = $2', [id, ownerId], db);
  if (!x) throw notFound('Order');
  const b = await lock(db, id);
  if (b.ready_at) return; // tapped twice
  if (b.stall_answer === 'waiting' || !['requested', 'pending_confirmation', 'confirmed', 'provider_assigned'].includes(b.status)) throw conflict('This order is not being packed now');
  await update('bookings', id, { readyAt: new Date() }, db);
  await tellProvider(b, 'packed', { shop: x.name }, db);
});
