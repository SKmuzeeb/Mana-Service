// Calls the nearest free providers for a new booking, like a taxi app. Their phones ring until they answer or the job is gone.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';
import { insert, one, rows, tx, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { logger } from '../logger.ts';
import { notifyTeam } from './activity.ts';
import { DELIVERING, keepsQuiet, assignProvider, candidates, lock, type Actor } from './booking.ts';
import { amountText, DELIVERY, itemsIn, LOOKS_UNTIL } from './groups.ts';
import { jobName, placeOf } from './i18n.ts';
import { push, type Push } from './push.ts';
import { callStalls } from './stall-orders.ts';

// A phone rings at any hour of the day. Whoever wants quiet turns off new jobs in their app.
/** This many phones ring at once. If nobody accepts, the next nearest join in while the first keep ringing. */
const AT_ONCE = 3, NEXT_AFTER = 45, LOOK_AGAIN = 60, TELL_OFFICE = 5;
const WAITING = `b.provider_id IS NULL AND b.rings AND coalesce(b.stall_answer, 'accepted') = 'accepted' AND b.status IN ('requested','pending_confirmation','confirmed') AND ${LOOKS_UNTIL} > localtimestamp`;

/** Lets the phone answer one offer from its lock screen without a signed-in page. */
const keyOf = (id: string) => createHmac('sha256', config.JWT_SECRET).update(`job-offer:${id}`).digest('base64url');
const rightKey = (id: string, key: string) => { const a = Buffer.from(keyOf(id)), b = Buffer.from(key); return a.length === b.length && timingSafeEqual(a, b); };

/** What a provider sees before accepting: the work, the time and the area, but not who the customer is or the exact address. */
const card = (lang: string) => `o.id, o.distance_km, b.instant, b.scheduled_date, b.start_time, b.end_time, b.total, CASE WHEN b.stall_id IS NULL AND p.kind IS DISTINCT FROM 'goods' THEN b.provider_earning END provider_earning, (SELECT name FROM stalls WHERE id = b.stall_id) stall_name, EXISTS (SELECT 1 FROM bookings x WHERE x.provider_id = o.provider_id AND p.kind IS DISTINCT FROM 'goods' AND x.scheduled_date = b.scheduled_date AND x.status IN ('provider_assigned','in_progress') AND too_close(x.start_time, x.end_time, b.start_time, b.end_time, travel_minutes(x.id, b.id))) clash, b.quantity, b.unit, ${jobName(lang)} service_name, ${itemsIn(lang, 'false')} items, ${DELIVERY} delivery, ${placeOf('b.location_id')} place`;
export async function ringingFor(providerId: string, lang: string) {
  const list = await rows(`SELECT ${card('$2')} FROM job_offers o JOIN bookings b ON b.id = o.booking_id JOIN providers p ON p.id = o.provider_id WHERE o.provider_id = $1 AND o.status = 'ringing' AND p.status IN ('approved','active') AND ${WAITING} ORDER BY o.created_at`, [providerId, lang]);
  return list.map((o) => ({ ...o, key: keyOf(o.id) }));
}
export async function stillRinging(id: string, key: string) {
  if (!rightKey(id, key)) throw notFound('Job');
  return !!(await one(`SELECT 1 FROM job_offers o JOIN bookings b ON b.id = o.booking_id WHERE o.id = $1 AND o.status = 'ringing' AND ${WAITING}`, [id]));
}

const when = (o: Row, lang: string) => {
  if (o.instant) return { te: 'ఇప్పుడే', hi: 'अभी' }[lang] ?? 'Now';
  const day = new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${o.scheduled_date}T00:00:00Z`));
  const [h, m] = (o.start_time as string).split(':').map(Number);
  return `${day}, ${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
};
/** One round for one booking. Returns the phones to ring. */
async function call(id: string): Promise<Push[]> {
  return tx(async (db) => {
    // Two copies of the program may look at the same time, so the second one skips it.
    const b = await one(`SELECT b.*, coalesce(b.stall_answered_at, b.created_at) < now() - interval '${TELL_OFFICE} minutes' waited FROM bookings b WHERE b.id = $1 AND ${WAITING} AND b.ring_next_at <= now() FOR UPDATE SKIP LOCKED`, [id], db);
    if (!b) return [];
    const asked = new Map((await rows('SELECT provider_id, status FROM job_offers WHERE booking_id = $1', [id], db)).map((o) => [o.provider_id, o.status]));
    const next = (await candidates(db, b)).filter((p) => p.user_id && !p.blockers.length && !keepsQuiet(p.warnings) && !asked.has(p.id)).slice(0, AT_ONCE);
    const out: Push[] = [];
    const offers: { offer: string; user: string }[] = [];
    for (const p of next) offers.push({ offer: (await insert('job_offers', { bookingId: id, providerId: p.id, distanceKm: p.distance_km }, db)).id, user: p.user_id });
    // A phone that was off or out of reach may have missed its alert, so it goes out again until there is an answer. A phone that already rings ignores it.
    for (const o of await rows(`SELECT o.id, p.user_id FROM job_offers o JOIN providers p ON p.id = o.provider_id WHERE o.booking_id = $1 AND o.status = 'ringing' AND NOT o.id = ANY($2)`, [id, offers.map((x) => x.offer)], db)) offers.push({ offer: o.id, user: o.user_id });
    for (const { offer, user } of offers) {
      const o = (await one(`SELECT ${card('u.language')}, u.language FROM job_offers o JOIN bookings b ON b.id = o.booking_id JOIN providers p ON p.id = o.provider_id JOIN users u ON u.id = p.user_id WHERE o.id = $1`, [offer], db))!;
      out.push({ userId: user, data: { type: 'ring', id: offer, key: keyOf(offer), service: [o.stall_name, o.service_name, await amountText(o.quantity, o.unit, o.language, db)].filter(Boolean).join(' • '), when: when(o, o.language), place: o.place ?? '', price: o.delivery || (o.provider_earning ?? o.total) == null ? '' : `₹${Number(o.provider_earning ?? o.total).toLocaleString('en-IN')}`, distance: o.distance_km == null ? '' : `${o.distance_km} km`, photo: o.items.find((x: Row) => x.thumbnail_url)?.thumbnail_url ?? '' } });
    }
    const quiet = ![...asked.values()].includes('ringing'), tell = !b.office_told_at && !next.length && (quiet && b.stall_id == null || b.waited);
    if (tell) await notifyTeam('bookings.manage', { type: 'booking', title: `No provider has taken ${b.code}`, body: asked.size ? 'Nobody we called has accepted yet. Please choose someone.' : 'No free provider covers this service, place and time. Please choose someone.', link: `/bookings/${id}` }, db);
    await update('bookings', id, { ringNextAt: new Date(Date.now() + (next.length ? NEXT_AFTER : LOOK_AGAIN) * 1000), officeToldAt: tell ? new Date() : undefined }, db);
    return out;
  });
}

let running = false, again = false;
/** Stops phones whose job is gone, calls the next providers and shows waiting news on phones. Runs every few seconds and right after a booking or an answer. */
export async function ringJobs() {
  if (running) { again = true; return; }
  running = true;
  try {
    do {
      again = false;
      const gone = await rows(`UPDATE job_offers o SET status = 'closed', answered_at = now() FROM bookings b, providers p WHERE b.id = o.booking_id AND p.id = o.provider_id AND o.status = 'ringing' AND (NOT (${WAITING}) OR p.status NOT IN ('approved','active')
        ) RETURNING o.id, p.user_id`);
      // Out with an order now: this one stops ringing, is forgotten, and rings again as soon as they have delivered.
      gone.push(...(await rows(`DELETE FROM job_offers o USING providers p WHERE p.id = o.provider_id AND o.status = 'ringing' AND p.kind = 'goods' AND ${DELIVERING('p.id')} RETURNING o.id, p.user_id`)));
      const out: Push[] = gone.map((o) => ({ userId: o.user_id, data: { type: 'stop', id: o.id } }));
      out.push(...(await callStalls()));
      for (const b of await rows(`SELECT b.id FROM bookings b WHERE ${WAITING} AND b.ring_next_at <= now() ORDER BY b.scheduled_date, b.start_time LIMIT 25`)) out.push(...(await call(b.id)));
      // Whoever marks a notification sends it, so two copies of the program never send it twice. Old ones are only kept in the list.
      const news = await rows(`UPDATE notifications n SET push_due = false FROM users u WHERE n.push_due AND u.id = n.user_id RETURNING n.id, n.user_id, n.title, n.body, n.link, n.created_at, n.created_at > now() - interval '30 minutes' fresh`);
      for (const n of news.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))) if (n.fresh) out.push({ userId: n.user_id, data: { type: 'news', id: n.id, title: n.title, body: n.body, link: n.link ?? '' } });
      await push(out);
    } while (again);
  } finally { running = false; }
}
/** For after a request: the answer does not wait for the phones. */
export const ringSoon = () => { if (!config.isTest) ringJobs().catch((e) => logger.error({ err: e }, 'Calling providers failed')); };

type Spot = { latitude?: number | null; longitude?: number | null };
/** The provider's answer, from the app or from the lock screen. The first to accept gets the job. The phone also says where it is, because it may have been silent for hours. */
export async function answerOffer(id: string, accept: boolean, who: { profileId: string } | { key: string }, spot: Spot = {}) {
  if ('key' in who && !rightKey(id, who.key)) throw notFound('Job');
  if (accept && spot.latitude != null && spot.longitude != null) await rows(`UPDATE providers p SET latitude = $2, longitude = $3, located_at = now() FROM job_offers o WHERE o.id = $1 AND p.id = o.provider_id AND o.status = 'ringing' AND ($4::uuid IS NULL OR p.id = $4)`, [id, spot.latitude, spot.longitude, 'profileId' in who ? who.profileId : null]);
  try { return await answer(id, accept, who); } catch (e) {
    if (accept && e instanceof AppError && ['too_far', 'no_time'].includes(e.code)) await answer(id, false, who); // stops their phone, and the next ones are called
    throw e;
  }
}
async function answer(id: string, accept: boolean, who: { profileId: string } | { key: string }) {
  const bookingId = await tx(async (db) => {
    const o = await one(`SELECT o.*, p.full_name, p.user_id, p.status provider_status FROM job_offers o JOIN providers p ON p.id = o.provider_id WHERE o.id = $1`, [id], db);
    if (!o || ('profileId' in who && o.provider_id !== who.profileId)) throw notFound('Job');
    const b = await lock(db, o.booking_id); // everyone who accepts waits here, so only the first one finds it free
    const { status } = (await one('SELECT status FROM job_offers WHERE id = $1', [id], db))!;
    if (accept && status === 'accepted') return o.booking_id as string; // answered twice, for example on the lock screen and in the app
    if (!accept) { if (status === 'ringing') await finish(db, id, 'declined'); if (status === 'ringing') await hurry(db, b.id); return null; }
    if (status !== 'ringing' || b.provider_id) throw new AppError(409, 'taken', 'Someone else has already taken this job');
    if (!['approved', 'active'].includes(o.provider_status)) throw conflict('Your account is not taking jobs now');
    const actor: Actor = { id: o.user_id, name: o.full_name, type: 'provider' };
    await assignProvider(db, b.id, o.provider_id, actor, true);
    await finish(db, id, 'accepted');
    await notifyTeam('bookings.manage', { type: 'booking', title: `${o.full_name} accepted ${b.code}`, link: `/bookings/${b.id}` }, db);
    return b.id as string;
  });
  ringSoon();
  return { bookingId };
}
const finish = (db: Db, id: string, status: string) => update('job_offers', id, { status, answeredAt: new Date() }, db);
/** When everyone called so far has said no, the next ones are called at once. */
const hurry = (db: Db, bookingId: string) => db.query(`UPDATE bookings SET ring_next_at = now() WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM job_offers WHERE booking_id = $1 AND status = 'ringing')`, [bookingId]);
