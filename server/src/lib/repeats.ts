// Visits that come again by themselves, such as cleaning every Sunday. Each visit is a booking of its own, made a few days before, which can be moved or cancelled like any other.
import { insert, one, rows, tx, update, type Db, type Row } from '../db.ts';
import { AppError, conflict, invalid, notFound } from '../errors.ts';
import { notifyTeam, tellRepeat } from './activity.ts';
import { createBooking, type NewBooking } from './booking.ts';
import { nameOf, tr } from './i18n.ts';
import { ringSoon } from './offers.ts';

export const EVERY = ['week', '2weeks', 'month'] as const;
export type Every = (typeof EVERY)[number];
/** Booked this many days before, or earlier when the service asks for more time. */
const AHEAD = 3;
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
/** The visit after this one. The 31st becomes the last day of a shorter month, and is the 31st again after it. */
export function after(date: string, every: Every, monthDay: number) {
  const d = new Date(`${date}T00:00:00Z`);
  if (every !== 'month') d.setUTCDate(d.getUTCDate() + (every === 'week' ? 7 : 14));
  else { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(Math.min(monthDay, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); }
  return d.toISOString().slice(0, 10);
}
const coming = (r: Row) => { let d = r.next_date as string; while (d <= today()) d = after(d, r.every, r.month_day); return d; };

/** Called with the first visit, which is already booked. */
export async function startRepeat(db: Db, b: Row, n: NewBooking, every: Every) {
  if (b.instant) throw invalid('repeat', 'Orders from shops cannot repeat by themselves');
  if (b.repeat_id) return; // tapped twice
  const { serviceId, hours, quantity, answers, contactName, contactPhone, locationId, address, customerNotes, latitude, longitude } = n, day = Number(b.scheduled_date.slice(8));
  const r = await insert('booking_repeats', { customerId: b.customer_id, serviceId: b.service_id, every, monthDay: day, startTime: b.start_time, nextDate: after(b.scheduled_date, every, day), wanted: JSON.stringify({ serviceId, hours, quantity, answers, contactName, contactPhone, locationId, address, customerNotes, latitude, longitude }) }, db);
  await update('bookings', b.id, { repeatId: r.id }, db);
}
export const repeatsOf = (customerId: string, lang: string) => rows(`SELECT r.id, r.every, r.start_time, r.next_date, r.status, r.wanted ->> 'address' address, ${tr('service', 'name', 'r.service_id', '$2')} service_name, s.thumbnail_url, s.slug,
  (SELECT jsonb_build_object('id', b.id, 'scheduled_date', b.scheduled_date, 'start_time', to_char(b.start_time, 'HH24:MI')) FROM bookings b WHERE b.repeat_id = r.id AND b.status NOT IN ('completed','cancelled','rejected') ORDER BY b.scheduled_date LIMIT 1) booked
  FROM booking_repeats r JOIN services s ON s.id = r.service_id WHERE r.customer_id = $1 AND r.status <> 'stopped' ORDER BY r.status, r.next_date`, [customerId, lang]);
export const changeRepeat = (id: string, customerId: string, what: 'pause' | 'resume' | 'skip' | 'stop') => tx(async (db) => {
  const r = await one('SELECT * FROM booking_repeats WHERE id = $1 AND customer_id = $2 FOR UPDATE', [id, customerId], db);
  if (!r) throw notFound('Repeat booking');
  if (r.status === 'stopped') { if (what === 'stop') return; throw conflict('This repeat booking was stopped'); }
  await update('booking_repeats', id, { updatedAt: new Date(), ...(what === 'pause' ? { status: 'paused' } : what === 'stop' ? { status: 'stopped' } : what === 'resume' ? { status: 'active', nextDate: coming(r) } : { nextDate: after(coming(r), r.every, r.month_day) }) }, db);
});

/** Runs every few minutes. Two copies of the program never book the same visit, because each locks the row it takes and moves its date on. */
export async function bookRepeats() {
  const due = await rows(`SELECT r.id FROM booking_repeats r JOIN services s ON s.id = r.service_id WHERE r.status = 'active' AND r.next_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date + greatest(${AHEAD}, ceil(s.min_advance_hours / 24.0)::int + 1) ORDER BY r.next_date LIMIT 50`);
  let made = 0;
  for (const { id } of due) {
    const take = (db: Db) => one(`SELECT r.*, to_char(r.start_time, 'HH24:MI') at, c.user_id, c.full_name, c.status customer_status, ${nameOf('service', 'r.service_id')} service_name FROM booking_repeats r JOIN customers c ON c.id = r.customer_id WHERE r.id = $1 AND r.status = 'active' FOR UPDATE OF r SKIP LOCKED`, [id], db);
    const moveOn = (db: Db, r: Row, from: string) => update('booking_repeats', id, { nextDate: after(from, r.every, r.month_day), updatedAt: new Date() }, db);
    try {
      await tx(async (db) => {
        const r = await take(db);
        if (!r) return;
        if (r.customer_status !== 'active') { await update('booking_repeats', id, { status: 'stopped' }, db); return; }
        if (r.next_date <= today()) { await update('booking_repeats', id, { nextDate: coming(r) }, db); return; } // we were asleep that day; the next round looks again
        // They are a known customer by now, so no advance is asked. They pay once the work has started.
        const b = await createBooking(db, { ...r.wanted, customerId: r.customer_id, scheduledDate: r.next_date, startTime: r.at, askAdvance: false }, { id: r.user_id, name: r.full_name, type: 'customer' });
        await update('bookings', b.id, { repeatId: id }, db);
        await moveOn(db, r, r.next_date);
        await tellRepeat(b, 'booked', { service: r.service_name, date: r.next_date, time: r.at }, db);
        made++;
      });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      await tx(async (db) => { // closed that day, no longer offered, and so on: that visit is left out and both sides hear of it
        const r = await take(db);
        if (!r) return;
        await moveOn(db, r, r.next_date);
        await tellRepeat({ customer_id: r.customer_id }, 'missed', { service: r.service_name, date: r.next_date, time: r.at }, db);
        await notifyTeam('bookings.manage', { type: 'booking', title: `A repeat visit for ${r.full_name} was not booked`, body: `${r.service_name}, ${r.next_date} at ${r.at}: ${Object.values(e.fields ?? {})[0] ?? e.message}`, link: `/customers/${r.customer_id}` }, db);
      });
    }
  }
  if (made) ringSoon();
}
