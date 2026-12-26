// Gives one demo provider a sign-in and a few jobs from the demo customer, so both websites can be tried together.
import { insert, one, update, type Db } from '../src/db.ts';

export async function demoProvider(db: Db, passwordHash: string) {
  const p = (await one(`SELECT p.* FROM providers p WHERE p.status = 'active' AND p.user_id IS NULL ORDER BY (SELECT count(*) FROM bookings b WHERE b.provider_id = p.id AND b.status = 'provider_assigned') DESC, p.phone LIMIT 1`, [], db))!;
  const u = await insert('users', { userType: 'provider', fullName: p.full_name, phone: '9000000300', passwordHash }, db);
  await update('providers', p.id, { userId: u.id, phone: '9000000300' }, db);
  const c = (await one(`SELECT * FROM customers WHERE phone = '9000000200'`, [], db))!;
  const s = (await one(`SELECT s.id, coalesce(c.amount, 300) amount FROM provider_services ps JOIN services s ON s.id = ps.service_id LEFT JOIN pricing_configurations c ON c.service_id = s.id WHERE ps.provider_id = $1 AND ps.status = 'approved' AND s.service_type = 'home' ORDER BY s.created_at LIMIT 1`, [p.id], db))!;
  const day = (n: number) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  for (const [n, start, end, notes] of [[0, '17:00', '18:30', 'Please call when you reach the temple.'], [1, '09:00', '10:30', ''], [3, '11:00', '12:30', 'The gate is on the side street.']] as const) {
    const b = await insert('bookings', { customerId: c.id, serviceId: s.id, providerId: p.id, source: 'app', scheduledDate: day(n), startTime: start, endTime: end, locationId: c.location_id, address: c.address, customerNotes: notes, price: s.amount, status: 'provider_assigned' }, db);
    for (const [from, to] of [[null, 'requested'], ['requested', 'confirmed'], ['confirmed', 'provider_assigned']] as const) await insert('booking_status_history', { bookingId: b.id, event: from ? (to === 'confirmed' ? 'status_changed' : 'provider_assigned') : 'created', fromStatus: from, toStatus: to, note: '', actorName: 'System', actorType: 'system' }, db);
  }
}
