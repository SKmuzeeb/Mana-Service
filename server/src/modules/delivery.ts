// The people who bring orders. They are on a monthly salary: no wallet and no commission, only cash from customers that they hand in.
import { z } from 'zod';
import { insert, one, rows, tx } from '../db.ts';
import { invalid, notFound } from '../errors.ts';
import { optText, route } from '../http.ts';
import { audit, notifyProfile } from '../lib/activity.ts';
import { placeOf } from '../lib/i18n.ts';
import { balanceOf } from '../lib/wallet.ts';

const tag = 'Delivery team';
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month');
const amount = z.number('Enter an amount').positive('Enter an amount').max(1_000_000).multipleOf(0.01, 'Use at most two decimals');
const inMonth = `b.completed_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND b.completed_at < (($1::date + interval '1 month') AT TIME ZONE 'Asia/Kolkata')`;
const money = ['wallet.view', 'wallet.manage'] as const;
route('get', '/admin/delivery-team', { tag, summary: 'Delivery people with their orders, salary and the cash they hold, for one month', auth: 'admin', perm: 'providers.view', query: z.object({ month: month.optional() }) }, async ({ query: q, user }) => {
  const first = `${q.month ?? new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 7)}-01`, seesMoney = money.some((p) => user.permissions.has(p));
  const team = await rows(`SELECT p.id, p.full_name, p.phone, p.photo_url, p.status, ${placeOf('p.location_id')} place, p.monthly_salary, EXISTS (SELECT 1 FROM provider_areas a WHERE a.provider_id = p.id) has_area,
    (SELECT count(*) FROM bookings b WHERE b.provider_id = p.id AND b.salaried AND b.status = 'completed' AND ${inMonth}) delivered, (SELECT count(*) FROM bookings b WHERE b.provider_id = p.id AND b.status IN ('provider_assigned','in_progress')) open,
    -coalesce((SELECT sum(amount) FROM wallet_entries WHERE provider_id = p.id), 0) cash, coalesce((SELECT sum(amount) FROM salary_payments WHERE provider_id = p.id AND month = $1::date), 0) paid
    FROM providers p WHERE p.kind = 'goods' AND p.status <> 'rejected' AND p.phone NOT LIKE 'deleted-%' ORDER BY p.status = 'suspended', p.full_name, p.id`, [first]);
  return { month: first.slice(0, 7), team: seesMoney ? team : team.map(({ monthly_salary: _s, cash: _c, paid: _p, ...t }) => t) };
});
const person = async (id: string, db: Parameters<typeof balanceOf>[0]) => { const p = await one(`SELECT id, full_name, monthly_salary FROM providers WHERE id = $1 AND kind = 'goods' FOR UPDATE`, [id], db); if (!p) throw notFound('Delivery person'); return p; };
route('get', '/admin/delivery-team/:id/salary', { tag, summary: 'Salary paid to one delivery person', auth: 'admin', perm: [...money] }, ({ params }) => rows('SELECT s.id, s.month, s.amount, s.reference, s.created_at, u.full_name created_by FROM salary_payments s LEFT JOIN users u ON u.id = s.created_by WHERE s.provider_id = $1 ORDER BY s.month DESC, s.created_at DESC LIMIT 60', [params.id]));
route('post', '/admin/delivery-team/:id/salary', { tag, summary: 'Record a salary that was paid', auth: 'admin', perm: 'wallet.manage', body: z.object({ month, amount, reference: optText(100) }) }, ({ params, body: b, user }) => tx(async (db) => {
  const p = await person(params.id!, db);
  const before = Number((await one('SELECT coalesce(sum(amount), 0) n FROM salary_payments WHERE provider_id = $1 AND month = $2', [p.id, `${b.month}-01`], db))!.n);
  if (p.monthly_salary != null && before >= p.monthly_salary && before > 0) throw invalid('month', `₹${before} is already paid for this month`); // tapped twice, or the wrong month
  const s = await insert('salary_payments', { providerId: p.id, month: `${b.month}-01`, amount: b.amount, reference: b.reference, createdBy: user.id }, db);
  await audit(user, 'create', 'provider', p.id, `Paid ₹${b.amount} salary to "${p.full_name}" for ${b.month}`, { reference: b.reference }, db);
  await notifyProfile('providers', p.id, { type: 'account', title: `Your salary of ₹${b.amount} is sent`, body: b.reference, link: 'wallet' }, db);
  return { id: s.id };
}));
route('post', '/admin/delivery-team/:id/cash', { tag, summary: 'They handed in cash that customers gave them', auth: 'admin', perm: 'wallet.manage', body: z.object({ amount }) }, ({ params, body: b, user, res }) => tx(async (db) => {
  res.locals.ok = true;
  const p = await person(params.id!, db), holds = -(await balanceOf(db, p.id));
  if (b.amount > holds) throw invalid('amount', holds > 0 ? `They hold ₹${holds}` : 'They hold no cash now');
  await insert('wallet_entries', { providerId: p.id, kind: 'adjustment', amount: b.amount, note: 'Cash handed in', createdBy: user.id }, db);
  await audit(user, 'update', 'provider', p.id, `"${p.full_name}" handed in ₹${b.amount}`, undefined, db);
  await notifyProfile('providers', p.id, { type: 'account', title: `We received ₹${b.amount} in cash from you`, body: '', link: 'wallet' }, db);
  return { cash: Math.round((holds - b.amount) * 100) / 100 };
}));
