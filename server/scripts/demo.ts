// Fictional data for trying the product. Never run against production. `npm run db:reset` removes it again.
import { demoProvider } from './demo-provider.ts';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../src/config.ts';
import { insert, one, pool, rows, tx, update, type Db, type Row } from '../src/db.ts';
import { hashPassword } from '../src/lib/crypto.ts';
import { migrate } from '../src/lib/migrate.ts';
import { seed } from '../src/lib/seed.ts';
import { importLocations } from '../src/modules/locations.ts';
import { categories, services } from '../data/demo-catalogue.ts';

if (config.APP_ENV === 'prod') { console.error('Refusing to add demo data to a production system.'); process.exit(1); }
await migrate();
await seed();
if (await one('SELECT 1 FROM service_categories LIMIT 1')) { console.error('This database already has data. Run `npm run db:reset` first.'); process.exit(1); }

let state = 20261226;
const rnd = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
const weighted = <T>(a: [T, number][]) => { let r = rnd() * a.reduce((s, x) => s + x[1], 0); for (const [v, w] of a) if ((r -= w) <= 0) return v; return a[0]![0]; };
const day = 864e5;
const iso = (d: Date) => new Date(d.getTime() + 5.5 * 36e5).toISOString().slice(0, 10);

await importLocations(await readFile(join(import.meta.dirname, '../data/sample-locations.csv'), 'utf8'), false);

await tx(async (db: Db) => {
  const admin = (await one(`SELECT id, full_name FROM users WHERE user_type = 'admin' LIMIT 1`, [], db))!;
  const hash = await hashPassword(config.SEED_ADMIN_PASSWORD);
  for (const [name, mail, role] of [['Lakshmi Prasad', 'manager@manaservices.test', 'service_manager'], ['Arjun Rao', 'support@manaservices.test', 'support_staff']] as const)
    await insert('users', { userType: 'admin', fullName: name, email: mail, passwordHash: hash, roleId: (await one('SELECT id FROM roles WHERE key = $1', [role], db))!.id }, db);

  const cat = new Map<string, string>();
  for (const [i, c] of categories.entries()) {
    const row = await insert('service_categories', { slug: c.slug, icon: c.icon, parentId: c.parent ? cat.get(c.parent) : null, displayOrder: i + 1 }, db);
    cat.set(c.slug, row.id);
    for (const l of ['en', 'te', 'hi'] as const) await insert('category_translations', { categoryId: row.id, language: l, name: c[l], description: l === 'en' ? c.about ?? '' : '' }, db);
  }
  const districts = await rows(`SELECT id, name FROM locations WHERE type = 'district'`, [], db);
  const svc: Row[] = [];
  for (const [i, s] of services.entries()) {
    const created = new Date(Date.now() - (250 - i * 13) * day);
    const status = s.status ?? 'published';
    const row = await insert('services', { slug: s.slug, categoryId: cat.get(s.category), serviceType: s.type ?? 'home', offeringType: s.package ? 'package' : 'individual', durationMinutes: s.minutes, status, publishedAt: status === 'published' ? created : null, createdBy: admin.id, createdAt: created,
      requiredCustomerInfo: s.type === 'online' ? ['problem_description'] : ['address', 'landmark', 'problem_description'], allLocations: !s.districts, serviceRadiusKm: s.type ? null : 15, confirmationType: s.instant ? 'instant' : 'manual', isFeatured: !!s.featured, isPopular: !!s.popular, showOnHomepage: !!(s.featured || s.popular), cancellationFeePercent: s.fee ?? 0, minProviderRating: s.minRating ?? null }, db);
    for (const l of ['en', 'te', 'hi'] as const) { const t = s[l]; if (t) await insert('service_translations', { serviceId: row.id, language: l, name: t[0], shortDescription: t[1], description: t[2], ...(l === 'en' ? { inclusions: s.includes ?? [], keywords: s.keywords ?? [], bookingRequirements: s.needs ?? '' } : {}) }, db); }
    const [model, amount, extra] = s.price;
    await insert('pricing_configurations', { serviceId: row.id, model, amount: amount ?? null, maxAmount: model === 'range' ? extra : null, minimumHours: model === 'hourly' ? extra ?? 1 : null }, db);
    for (const d of s.sundays ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6]) for (const [a, b] of [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00']]) await insert('service_availability', { serviceId: row.id, weekday: d, startTime: a, endTime: b }, db);
    if (s.districts) for (const d of districts.filter((x) => s.districts!.includes(x.name))) await insert('service_locations', { serviceId: row.id, locationId: d.id }, db);
    svc.push({ ...row, demo: s, amount: amount ?? int(4, 30) * 100, category_root: s.category });
  }

  const first = ['Ravi', 'Suresh', 'Lakshmi', 'Venkat', 'Anitha', 'Srinivas', 'Padma', 'Kiran', 'Rajesh', 'Sunitha', 'Mahesh', 'Swathi', 'Naresh', 'Kavitha', 'Ramesh', 'Divya', 'Prasad', 'Bhavani', 'Imran', 'Ayesha', 'Joseph', 'Mary', 'Harish', 'Sravani', 'Gopal', 'Revathi'];
  const last = ['Kumar', 'Reddy', 'Rao', 'Naidu', 'Sharma', 'Goud', 'Yadav', 'Chowdary', 'Varma', 'Shaik', 'Babu', 'Devi', 'Murthy', 'Teja'];
  const names = new Set<string>();
  const person = () => { for (;;) { const n = `${pick(first)} ${pick(last)}`; if (!names.has(n)) { names.add(n); return n; } } };
  const places = await rows(`SELECT id, name, path FROM locations WHERE type IN ('village','town','city','locality')`, [], db);
  const live = svc.filter((s) => s.status === 'published');

  const providers: (Row & { svc: Row[] })[] = [];
  for (let i = 0; i < 26; i++) {
    const name = person(), home = pick(places), created = new Date(Date.now() - int(i < 21 ? 200 : 1, i < 21 ? 260 : 9) * day);
    const status = i < 15 ? 'active' : i < 19 ? 'approved' : i === 19 ? 'inactive' : i === 20 ? 'suspended' : i < 25 ? 'pending' : 'rejected';
    const p = await insert('providers', { fullName: name, phone: `90000001${String(i).padStart(2, '0')}`, email: `${name.toLowerCase().replace(' ', '.')}@example.com`, address: `${int(1, 12)}-${int(10, 99)}, Main Road, ${home.name}`, locationId: home.id, experienceYears: int(1, 18), anyTime: false, status, createdAt: created, approvedAt: ['pending', 'rejected'].includes(status) ? null : created,
      statusReason: status === 'suspended' ? 'Repeated no-shows reported by customers' : status === 'rejected' ? 'Service area is not covered yet' : null, bio: 'Local professional serving nearby villages and towns.' }, db);
    const base = live[i % live.length]!;
    const mine = [base, ...live.filter((s) => s !== base && (s.category_root === base.category_root || rnd() < 0.12))].slice(0, 4);
    for (const s of mine) await insert('provider_services', { providerId: p.id, serviceId: s.id, status: status === 'pending' ? 'pending' : 'approved', source: rnd() < 0.5 ? 'admin' : 'provider' }, db);
    for (const d of new Set([home.path[2], i % 3 === 0 ? pick(districts).id : home.path[2]])) await insert('provider_areas', { providerId: p.id, locationId: d }, db);
    for (let d = 1; d <= 6; d++) await insert('provider_availability', { providerId: p.id, weekday: d, startTime: '08:00', endTime: '19:00' }, db);
    if (['active', 'approved'].includes(status)) providers.push({ ...p, svc: mine });
  }
  const customers: Row[] = [];
  for (let i = 0; i < 90; i++) {
    const name = person(), home = pick(places);
    customers.push({ ...(await insert('customers', { fullName: name, phone: `90000002${String(i).padStart(2, '0')}`, email: rnd() < 0.5 ? `${name.toLowerCase().replace(' ', '.')}@example.com` : null, address: `${int(1, 20)}-${int(1, 150)}, ${pick(['Temple Street', 'Main Road', 'School Road', 'Bus Stand Road'])}`, locationId: home.id, status: i === 40 ? 'suspended' : 'active', createdAt: new Date(Date.now() - (240 - i * 2.65) * day) }, db)), home });
  }

  // One demo customer can sign in to the customer website, with the same password as the demo staff accounts.
  const demoUser = await insert('users', { userType: 'customer', fullName: customers[0]!.full_name, phone: customers[0]!.phone, passwordHash: hash }, db);
  await update('customers', customers[0]!.id, { userId: demoUser.id }, db);

  const today = iso(new Date());
  const add = async (p: Row, ids?: Row[], code?: string) => { const r = await insert('promotions', p, db); for (const s of ids ?? []) await insert('promotion_services', { promotionId: r.id, serviceId: s.id }, db); if (code) await insert('coupons', { promotionId: r.id, code, usageLimit: 500, perCustomerLimit: 1 }, db); return r; };
  const at = (n: number) => iso(new Date(Date.now() + n * day));
  const promo = await add({ name: 'Village welcome offer', description: 'Money off a first booking', type: 'coupon', startsAt: at(-90), endsAt: at(60), discountType: 'percent', discountValue: 10, maxDiscount: 150, minOrder: 300 }, [], 'WELCOME10');
  await add({ name: 'Festival home cleaning', description: 'Get the house ready for the festival', type: 'service_offer', startsAt: at(-5), endsAt: at(20), discountType: 'flat', discountValue: 200, minOrder: 1000, allServices: false }, svc.filter((s) => s.slug.includes('clean')));
  await add({ name: 'Homepage picks', type: 'featured', startsAt: at(-30), endsAt: at(90), allServices: false }, live.slice(0, 4));
  await add({ name: 'Summer AC check', description: 'Pre-summer servicing', type: 'campaign', startsAt: at(60), endsAt: at(120), discountType: 'percent', discountValue: 15, maxDiscount: 300 });

  const reasons = ['Found another provider', 'Change of plans', 'Problem was already fixed', 'Provider was not available', 'Price was higher than expected'];
  const praise = ['Came on time and fixed it quickly.', 'Very polite and neat work.', 'Good service, fair price.', 'Explained the problem clearly. Will book again.', 'Excellent work, thank you.', ''];
  const moderate = ['Work was fine but arrived late.', 'Okay service.', 'Good work, but had to follow up twice.'], poor = ['Had to call again because the leak came back.', 'Did not finish on the same day.', 'Came two hours late without informing us.'];
  const slots: [string, string][] = [['09:00', '10:30'], ['11:00', '12:30'], ['13:00', '14:30'], ['15:00', '16:30']];
  const taken = new Set<string>();
  const H = (b: string, event: string, f: string | null, t: string, when: Date, note = '', actor: [string | null, string, string] = [admin.id, admin.full_name, 'admin']) => insert('booking_status_history', { bookingId: b, event, fromStatus: f, toStatus: t, note, createdAt: when, actorId: actor[0], actorName: actor[1], actorType: actor[2] }, db);
  const plan: number[] = [];
  for (let d = 235; d >= 0; d--) { const n = Math.floor(0.6 + ((235 - d) / 235) * 2.4 + rnd() * 1.3); for (let k = 0; k < n; k++) plan.push(d); }
  for (const ago of plan) {
    const created = new Date(Math.min(Date.now() - 6e5, new Date(`${iso(new Date(Date.now() - ago * day))}T0${int(6, 9)}:${int(10, 59)}:00+05:30`).getTime() + int(0, 9) * 36e5));
    const pool2 = customers.filter((c) => c.created_at < created && c.status === 'active');
    if (!pool2.length) continue;
    const c = pick(pool2), s = weighted(live.map((x) => [x, x.demo.weight ?? 3] as [Row, number]));
    let when = iso(new Date(created.getTime() + int(1, 4) * day));
    if (new Date(`${when}T00:00:00Z`).getUTCDay() === 0) when = iso(new Date(Date.parse(when) + day));
    const free = providers.filter((p) => p.svc.some((x) => x.id === s.id));
    let provider: Row | null = null, slot = pick(slots);
    for (let t = 0; t < 12 && free.length; t++) { const p = pick(free), sl = pick(slots), k = `${p.id}${when}${sl[0]}`; if (!taken.has(k)) { provider = p; slot = sl; taken.add(k); break; } }
    const past = when < today;
    let status = past ? weighted([['completed', 84], ['cancelled', 12], ['rejected', 4]] as [string, number][]) : weighted([['requested', 3], ['pending_confirmation', 2], ['confirmed', 2], ['provider_assigned', 5], ['cancelled', 1]] as [string, number][]);
    if (!provider && ['completed', 'provider_assigned'].includes(status)) status = past ? 'cancelled' : 'confirmed';
    const amount = s.demo.price[0] === 'quote' && ['requested', 'pending_confirmation'].includes(status) ? null : s.demo.price[0] === 'free' ? 0 : Math.round((s.amount * (s.demo.price[0] === 'fixed' ? 1 : 1 + rnd() * 0.5)) / 10) * 10;
    const coupon = ago < 85 && amount && amount >= 300 && rnd() < 0.12;
    const hasProvider = ['completed', 'provider_assigned'].includes(status);
    const visit = new Date(`${when}T${slot[1]}:00+05:30`), reason = pick(reasons);
    const b = await insert('bookings', { customerId: c.id, serviceId: s.id, providerId: hasProvider ? provider!.id : null, source: rnd() < 0.3 ? 'admin' : 'app', scheduledDate: when, startTime: slot[0], endTime: slot[1], locationId: s.service_type === 'home' ? c.home.id : null, address: s.service_type === 'home' ? c.address : '', price: amount, discount: coupon ? Math.min(150, Math.round(amount * 0.1)) : 0, promotionId: coupon ? promo.id : null, status,
      cancelReason: status === 'cancelled' ? reason : status === 'rejected' ? 'Outside our current service area' : null, cancelledBy: status === 'cancelled' ? weighted([['customer', 7], ['provider', 2], ['admin', 1]] as [string, number][]) : null, completedAt: status === 'completed' ? visit : null, createdAt: created }, db);
    const step = (n: number) => new Date(Math.min(Date.now() - 6e4, created.getTime() + n * 40 * 6e4));
    await H(b.id, 'created', null, 'requested', created, '', [null, c.full_name, 'customer']);
    if (status === 'pending_confirmation') await H(b.id, 'status_changed', 'requested', 'pending_confirmation', step(1));
    if (['confirmed', 'provider_assigned', 'completed'].includes(status)) await H(b.id, 'status_changed', 'requested', 'confirmed', step(1));
    if (hasProvider) await H(b.id, 'provider_assigned', 'confirmed', 'provider_assigned', step(2), provider!.full_name);
    if (status === 'completed') {
      const p: [null, string, string] = [null, provider!.full_name, 'provider'];
      await H(b.id, 'status_changed', 'provider_assigned', 'in_progress', new Date(visit.getTime() - 80 * 6e4), '', p);
      await H(b.id, 'status_changed', 'in_progress', 'completed', visit, '', p);
      if (b.total > 0 && (ago > 12 || rnd() < 0.7)) { await insert('payments', { bookingId: b.id, kind: 'payment', amount: b.total, method: weighted([['cash', 5], ['upi', 6], ['bank_transfer', 1]] as [string, number][]), recordedBy: admin.id, createdAt: visit }, db); await update('bookings', b.id, { paymentStatus: 'paid' }, db); }
      if (rnd() < 0.58) { const rating = weighted([[5, 52], [4, 30], [3, 10], [2, 5], [1, 3]] as [number, number][]); await insert('reviews', { bookingId: b.id, customerId: c.id, serviceId: s.id, providerId: provider!.id, rating, comment: pick(rating >= 4 ? praise : rating === 3 ? moderate : poor), status: rating === 1 && rnd() < 0.6 ? 'flagged' : 'published', createdAt: new Date(Math.min(Date.now() - 6e4, visit.getTime() + int(2, 40) * 36e5)) }, db); }
    } else if (['cancelled', 'rejected'].includes(status)) await H(b.id, 'status_changed', 'requested', status, step(3), b.cancel_reason, status === 'cancelled' && b.cancelled_by === 'customer' ? [null, c.full_name, 'customer'] : undefined);
  }
  for (const [i, [subject, description]] of [['Leak returned after repair', 'The kitchen tap is leaking again two days after the visit.'], ['Charged more than quoted', 'The final amount was higher than what was agreed on the phone.'], ['Provider arrived late', 'Waited three hours and nobody called.']].entries()) await insert('customer_issues', { customerId: customers[i * 7 + 3]!.id, subject, description, status: i === 2 ? 'resolved' : i ? 'in_progress' : 'open', resolution: i === 2 ? 'Apologised and gave a discount on the next visit.' : null, createdAt: new Date(Date.now() - (i + 1) * 2 * day) }, db);
  await demoProvider(db, hash);
  const pend = await rows(`SELECT id, full_name FROM providers WHERE status = 'pending' LIMIT 3`, [], db);
  for (const p of pend) await db.query(`INSERT INTO notifications (user_id, type, title, body, link) SELECT id, 'provider', 'New provider application', $1, $2 FROM users WHERE user_type = 'admin'`, [`${p.full_name} is waiting for approval`, `/providers/${p.id}`]);
});
const n = await one('SELECT (SELECT count(*) FROM services) s, (SELECT count(*) FROM bookings) b, (SELECT count(*) FROM providers) p, (SELECT count(*) FROM customers) c');
console.log(`Demo data added: ${n!.s} services, ${n!.p} providers, ${n!.c} customers, ${n!.b} bookings.`);
await pool.end();
