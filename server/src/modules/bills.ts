import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.ts';
import { one, rows } from '../db.ts';
import { conflict, notFound } from '../errors.ts';
import { route } from '../http.ts';
import { audit } from '../lib/activity.ts';
import { readBill } from '../lib/bills.ts';
import { requestLanguage } from '../lib/i18n.ts';
import { reportProblem, SOURCES, type Source } from '../lib/problems.ts';

route('get', '/public/bills/:token', { tag: 'Bills', summary: 'A bill, for whoever has its secret link' }, async ({ params, req, res }) => {
  const b = /^[0-9a-f]{48}$/.test(params.token!) ? await readBill({ token: params.token! }, await requestLanguage(req)) : undefined;
  if (!b) throw notFound('Bill');
  res.set('Cache-Control', 'private, no-store');
  return b;
});
route('post', '/admin/bookings/:id/bill/send', { tag: 'Bills', summary: 'Email the bill to the customer again', auth: 'admin', perm: 'bookings.manage' }, async ({ params, user, res }) => {
  const c = await one('SELECT coalesce(u.email, c.email) email, l.number FROM bills l JOIN bookings b ON b.id = l.booking_id JOIN customers c ON c.id = b.customer_id LEFT JOIN users u ON u.id = c.user_id WHERE b.id = $1', [params.id]);
  if (!c) throw notFound('Bill');
  if (!c.email) throw conflict('This customer has no email address');
  await rows('UPDATE bills SET mail_due = true, mail_tries = 0, mail_next = now() WHERE booking_id = $1', [params.id]);
  await audit(user, 'update', 'booking', params.id!, `Sent bill ${c.number} by email`);
  res.locals.ok = true;
  return { sent: true };
});

/* ---------- what broke ---------- */
const few = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } });
const cut = (n: number) => z.string().default('').transform((s) => s.slice(0, n));
route('post', '/public/problems', { tag: 'Problems', summary: 'An app or website tells us that it broke', use: [few], body: z.object({ source: z.enum(Object.keys(SOURCES).filter((s) => s !== 'server') as [Source, ...Source[]]), message: z.string().trim().min(1).transform((s) => s.slice(0, 600)), detail: cut(6000), place: cut(300), version: cut(40) }) }, async ({ body }) => { await reportProblem(body); });
route('get', '/admin/problems', { tag: 'Problems', summary: 'What broke in the last 90 days, open ones first', auth: 'admin', perm: 'problems.view' }, () => rows(`SELECT id, source, message, detail, place, version, times, first_at, last_at, fixed_at FROM problems ORDER BY fixed_at IS NOT NULL, last_at DESC LIMIT 100`));
route('post', '/admin/problems/:id/fixed', { tag: 'Problems', summary: 'Mark as fixed. It opens again if it comes back.', auth: 'admin', perm: 'problems.view' }, async ({ params, user, res }) => {
  const p = await one('UPDATE problems SET fixed_at = now(), fixed_by = $2 WHERE id = $1 RETURNING id, message', [params.id, user.id]);
  if (!p) throw notFound('Problem');
  await audit(user, 'update', 'settings', null, `Marked as fixed: ${p.message.slice(0, 100)}`);
  res.locals.ok = true;
  return { id: p.id };
});
