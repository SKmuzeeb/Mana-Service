// The day of the visit: reminders an hour before, and a warning when nobody has started or nobody was found.
import { one, rows, tx, update } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { notifyTeam, tellCustomer, tellProvider } from './activity.ts';
import { history, hoursUntil, lock, type Actor } from './booking.ts';

const STARTS = 'b.scheduled_date + b.start_time';
/** From this long before the visit a provider can say that they have left. */
export const LEAVE_HOURS = 3;
export const canLeave = `b.status = 'provider_assigned' AND b.on_way_at IS NULL AND ${STARTS} < localtimestamp + interval '${LEAVE_HOURS} hours'`;
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`; };

export const onTheWay = (id: string, providerId: string, actor: Actor) => tx(async (db) => {
  const b = await lock(db, id);
  if (b.provider_id !== providerId) throw notFound('Booking');
  if (b.status !== 'provider_assigned') throw conflict('This job has already started or is over');
  if (b.on_way_at) return; // tapped twice
  if (hoursUntil(b.scheduled_date, b.start_time) > LEAVE_HOURS) throw conflict(`You can say this from ${LEAVE_HOURS} hours before the visit`);
  await update('bookings', id, { onWayAt: new Date() }, db);
  await history(db, id, actor, 'on_the_way', b.status, b.status);
  await tellCustomer(b, b.instant ? 'onwaynow' : 'onway', { name: actor.name, time: clock(b.start_time) }, db);
});

/** Runs every minute. Two copies of the program never tell the same thing twice, because each locks the bookings it takes. */
export async function watchVisits() {
  const take = (where: string, fn: (b: any, db: any) => Promise<unknown>) => tx(async (db) => {
    for (const b of await rows(`SELECT b.*, p.full_name provider_name, p.phone provider_phone FROM bookings b LEFT JOIN providers p ON p.id = b.provider_id WHERE ${where} ORDER BY b.scheduled_date, b.start_time LIMIT 50 FOR UPDATE OF b SKIP LOCKED`, [], db)) await fn(b, db);
  });
  // Someone who took the job a moment ago needs no reminder yet.
  await take(`b.status = 'provider_assigned' AND b.reminded_at IS NULL AND ${STARTS} BETWEEN localtimestamp AND localtimestamp + interval '1 hour' AND NOT EXISTS (SELECT 1 FROM booking_status_history h WHERE h.booking_id = b.id AND h.event = 'provider_assigned' AND h.created_at > now() - interval '30 minutes')`, async (b, db) => {
    await update('bookings', b.id, { remindedAt: new Date() }, db);
    if (!b.on_way_at) { await tellProvider(b, 'soon', { time: clock(b.start_time) }, db); await tellCustomer(b, 'soon', { name: b.provider_name, time: clock(b.start_time) }, db); }
  });
  const recent = `b.late_told_at IS NULL AND ${STARTS} > localtimestamp - interval '12 hours'`;
  await take(`b.status = 'provider_assigned' AND ${recent} AND ${STARTS} < localtimestamp - CASE WHEN b.instant THEN interval '45 minutes' ELSE interval '15 minutes' END`, async (b, db) => {
    await update('bookings', b.id, { lateToldAt: new Date() }, db);
    await tellProvider(b, b.instant ? 'lateorder' : 'late', { time: clock(b.start_time) }, db);
    await notifyTeam('bookings.manage', { type: 'booking', title: b.instant ? `${b.code} is not delivered yet` : `${b.code} has not started`, body: `${b.instant ? 'It was ordered at' : 'It was planned for'} ${clock(b.start_time)}. ${b.provider_name} ${b.on_way_at ? 'said they are on the way' : 'has not said they are on the way'}. Call them on ${b.provider_phone}.`, link: `/bookings/${b.id}` }, db);
  });
  await take(`b.provider_id IS NULL AND b.status IN ('requested','pending_confirmation','confirmed') AND NOT b.advance_waiting AND ${recent} AND ${STARTS} < localtimestamp - CASE WHEN b.instant THEN interval '10 minutes' ELSE interval '0' END`, async (b, db) => {
    await update('bookings', b.id, { lateToldAt: new Date() }, db);
    await tellCustomer(b, 'nobody', {}, db);
    const c = await one('SELECT full_name, phone FROM customers WHERE id = $1', [b.customer_id], db);
    await notifyTeam('bookings.manage', { type: 'booking', title: b.instant ? `Nobody has taken order ${b.code}` : `Nobody was found in time for ${b.code}`, body: b.instant ? `It was ordered at ${clock(b.start_time)}. Send someone, or call ${c?.full_name}${c?.phone ? ` on ${c.phone}` : ''}.` : `The visit was planned for ${clock(b.start_time)}. Contact ${c?.full_name}${c?.phone ? ` on ${c.phone}` : ''} to agree a new time.`, link: `/bookings/${b.id}` }, db);
  });
}
