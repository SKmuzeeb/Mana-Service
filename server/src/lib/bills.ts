// The customer's bill. It is made once, when the job is finished and paid, and never changes. Refunds are shown beside it.
import { randomBytes } from 'node:crypto';
import { insert, one, pool, rows, tx, type Db, type Row } from '../db.ts';
import { logger } from '../logger.ts';
import { tellCustomer } from './activity.ts';
import { siteUrls } from './addresses.ts';
import { amountText } from './groups.ts';
import { placeOf } from './i18n.ts';
import { button, esc, layout, mailReady, sendMail } from './mail.ts';
import { getSettings } from './settings.ts';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const PAID = `(SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) FROM payments WHERE booking_id = b.id)`;

/** Makes the bill if the job is finished, paid in full and has none yet. Safe to call after every payment. `quiet` tells nobody, for jobs from before bills existed. */
export async function issueBill(db: Db, bookingId: string, quiet = false) {
  const b = await one(`SELECT b.id, b.code, b.customer_id, b.price, b.discount, b.doorstep_fee, b.gst_percent, b.gst, b.total, b.scheduled_date, b.start_time, b.completed_at, b.quantity, b.unit, b.more, (SELECT jsonb_agg(jsonb_build_object('names', (SELECT jsonb_object_agg(t.language, t.name) FROM service_translations t WHERE t.service_id = i.service_id AND t.name <> ''), 'quantity', i.quantity, 'unit', i.unit, 'price', i.price) ORDER BY i.position) FROM booking_items i WHERE i.booking_id = b.id) items, b.address, ${placeOf('b.location_id')} place, c.full_name customer, p.full_name provider,
    (SELECT jsonb_object_agg(t.language, t.name) FROM service_translations t WHERE t.service_id = b.service_id AND t.name <> '') services, (SELECT coalesce(cp.code, pr.name) FROM promotions pr LEFT JOIN coupons cp ON cp.promotion_id = pr.id WHERE pr.id = b.promotion_id LIMIT 1) offer
    FROM bookings b JOIN customers c ON c.id = b.customer_id LEFT JOIN providers p ON p.id = b.provider_id
    WHERE b.id = $1 AND b.status = 'completed' AND b.total IS NOT NULL AND ${PAID} >= b.total AND NOT EXISTS (SELECT 1 FROM bills x WHERE x.booking_id = b.id)`, [bookingId], db);
  if (!b) return;
  const s = await getSettings();
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('bills'))`); // numbers follow each other without a gap
  const serial = Number((await one('SELECT coalesce(max(serial), 0) + 1 n FROM bills', [], db))!.n), number = `HW-${String(serial).padStart(5, '0')}`;
  const details = { business: { name: s.businessName, address: s.address, phone: s.supportPhone, email: s.supportEmail, gstin: s.gstin }, customer: { name: b.customer, address: [b.address, b.place].filter(Boolean).join(', ') },
    code: b.code, date: b.scheduled_date, time: b.start_time, provider: b.provider, services: b.services ?? {}, quantity: b.quantity, unit: b.unit, ...(b.more > 0 && { items: b.items }), price: Number(b.price), discount: Number(b.discount), offer: b.offer ?? null, ...(b.doorstep_fee > 0 && { doorstepFee: Number(b.doorstep_fee) }), ...(b.gst > 0 && { gstPercent: Number(b.gst_percent), gst: Number(b.gst) }) };
  await insert('bills', { serial, number, bookingId, token: randomBytes(24).toString('hex'), details: JSON.stringify(details), total: b.total, mailDue: !quiet, ...(quiet && { issuedAt: b.completed_at ?? undefined }) }, db);
  if (!quiet) await tellCustomer(b, 'bill', { number, amount: rupees(Number(b.total)) }, db);
}
/** Finished, paid jobs without a bill: those from before this version. */
export async function issueMissing() {
  for (const b of await rows(`SELECT b.id FROM bookings b WHERE b.status = 'completed' AND b.total IS NOT NULL AND ${PAID} >= b.total AND NOT EXISTS (SELECT 1 FROM bills x WHERE x.booking_id = b.id) ORDER BY b.completed_at LIMIT 500`))
    await tx((db) => issueBill(db, b.id, true)).catch((err) => logger.error({ err }, 'A bill could not be made'));
}

/** What the bill page shows. The money is read live, so a later refund appears. */
export async function readBill(where: { token: string } | { id: string }, lang: string) {
  const [col, v] = 'token' in where ? ['token', where.token] : ['id', where.id];
  const x = await one(`SELECT l.number, l.token, l.total, l.issued_at, l.details, l.mailed_at, (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', y.kind, 'amount', y.amount, 'method', y.method, 'reference', y.reference, 'at', y.created_at) ORDER BY y.created_at), '[]') FROM payments y WHERE y.booking_id = l.booking_id) payments FROM bills l WHERE l.${col} = $1`, [v]);
  if (!x) return;
  const { services, quantity, unit, items: kept, ...d } = x.details as Row, sum = (k: string) => x.payments.filter((p: Row) => p.kind === k).reduce((n: number, p: Row) => n + Number(p.amount), 0);
  const called = async (names: Row, n: number | null, u: string | null) => [names[lang] ?? (names.en && (await one('SELECT auto_text($1::text, $2) v', [names.en, lang]))?.v) ?? names.en ?? Object.values(names)[0] ?? '', await amountText(n, u, lang)].filter(Boolean).join(' • ');
  const items: { name: string; price: number | null }[] = [], same = !!kept && Math.abs(kept.reduce((n: number, i: Row) => n + Number(i.price), 0) - Number(d.price)) < 0.005; // the office may have agreed another price for all of it
  for (const i of kept ?? []) items.push({ name: await called(i.names ?? {}, i.quantity, i.unit), price: same ? Number(i.price) : null });
  return { number: x.number, token: x.token, total: x.total, issued_at: x.issued_at, ...d, service: items.length ? items.map((i) => i.name).join(', ') : await called(services, quantity ?? null, unit ?? null), items, payments: x.payments, paid: sum('payment'), refunded: sum('refund') };
}

const WORDS = {
  en: { subject: 'Your bill {number} from {business}', hello: 'Hello {name},', thanks: 'Thank you for choosing us. Your job is done and paid. Here is your bill.', number: 'Bill number', booking: 'Booking', date: 'Date', by: 'Work done by', price: 'Price', discount: 'Discount', doorstep: 'Doorstep cost', total: 'Total', paid: 'Paid', open: 'See or save the bill', keep: 'Whoever has this link can see the bill.' },
  te: { subject: '{business} నుంచి మీ బిల్లు {number}', hello: 'నమస్తే {name},', thanks: 'మాతో బుక్ చేసినందుకు థ్యాంక్స్. మీ పని పూర్తయింది, పేమెంట్ వచ్చింది. ఇదిగో మీ బిల్లు.', number: 'బిల్లు నంబర్', booking: 'బుకింగ్', date: 'తేదీ', by: 'పని చేసినవారు', price: 'ధర', discount: 'డిస్కౌంట్', doorstep: 'ఇంటికి వచ్చే ఖర్చు', total: 'మొత్తం', paid: 'పే చేశారు', open: 'బిల్లు చూడండి లేదా సేవ్ చేయండి', keep: 'ఈ లింక్ ఉన్న ఎవరైనా బిల్లు చూడగలరు.' },
  hi: { subject: '{business} से आपका बिल {number}', hello: 'नमस्ते {name},', thanks: 'हमें चुनने के लिए धन्यवाद। आपका काम पूरा हो गया और भुगतान मिल गया। यह रहा आपका बिल।', number: 'बिल नंबर', booking: 'बुकिंग', date: 'तारीख', by: 'काम किया', price: 'कीमत', discount: 'छूट', doorstep: 'घर आने का खर्च', total: 'कुल', paid: 'भुगतान हुआ', open: 'बिल देखें या सेव करें', keep: 'जिसके पास यह लिंक है, वह बिल देख सकता है।' },
} as const;
export function billMail(to: string, b: NonNullable<Awaited<ReturnType<typeof readBill>>> & Row, lang: string, site: string) {
  const w = WORDS[lang as 'en'] ?? WORDS.en, fill = (s: string) => s.replace('{number}', b.number).replace('{business}', b.business.name).replace('{name}', b.customer.name), link = `${site}/bill/${b.token}`;
  const date = new Date(`${b.date}T00:00:00Z`).toLocaleDateString(`${lang}-IN`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const lines: [string, string, boolean?][] = [[w.number, b.number], [w.booking, b.code], [w.date, date], ...(b.provider ? [[w.by, b.provider] as [string, string]] : []), ...(b.items?.length ? [...b.items.map((i: Row) => [i.name, i.price == null ? '' : rupees(i.price)] as [string, string]), [w.price, rupees(b.price)] as [string, string]] : [[b.service, rupees(b.price)] as [string, string]]), ...(b.discount > 0 ? [[w.discount, `− ${rupees(b.discount)}`] as [string, string]] : []), ...(b.doorstepFee > 0 ? [[w.doorstep, rupees(b.doorstepFee)] as [string, string]] : []), ...(b.gst > 0 ? [[`GST (${b.gstPercent}%)`, rupees(b.gst)] as [string, string]] : []), [w.total, rupees(Number(b.total)), true], [w.paid, rupees(b.paid - b.refunded)]];
  return { to, subject: fill(w.subject), text: `${fill(w.hello)}\n\n${w.thanks}\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${w.open}: ${link}\n${w.keep}`,
    html: layout(`<p style="margin:0 0 8px;font-size:16px">${esc(fill(w.hello))}</p><p style="margin:0 0 16px;font-size:14px;line-height:21px;color:#494845">${w.thanks}</p><table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">${lines.map(([k, v, big]) => `<tr><td style="padding:8px 0;border-top:1px solid #EEEAE2;color:${big ? '#00607A;font-weight:bold;font-size:17px' : '#494845'}">${esc(k)}</td><td align="right" style="padding:8px 0;border-top:1px solid #EEEAE2;${big ? 'color:#00607A;font-weight:bold;font-size:17px' : ''}">${esc(v)}</td></tr>`).join('')}</table><div style="height:20px"></div>${button(link, w.open)}<p style="margin:0;font-size:12px;color:#6b6963">${w.keep}</p>`, { name: b.business.name, title: `${w.number} ${b.number}`, pre: `${w.total}: ${rupees(Number(b.total))}`, contact: { phone: b.business.phone, email: b.business.email, address: b.business.address }, note: b.business.gstin ? `GSTIN ${b.business.gstin}` : '' }) };
}
/** Emails the bills that wait for it, up to five tries each. The row is claimed first, so two servers never send the same bill. */
export async function sendBills() {
  if (!mailReady()) return;
  const due = await rows(`UPDATE bills SET mail_tries = mail_tries + 1, mail_next = now() + interval '10 minutes' WHERE id IN (SELECT id FROM bills WHERE mail_due AND mail_tries < 5 AND mail_next <= now() ORDER BY issued_at LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING id, booking_id`);
  for (const x of due) {
    const c = (await one(`SELECT coalesce(u.email, c.email) email, coalesce(u.language, 'en') lang FROM bookings b JOIN customers c ON c.id = b.customer_id LEFT JOIN users u ON u.id = c.user_id WHERE b.id = $1`, [x.booking_id]))!;
    try { if (c.email) await sendMail(billMail(c.email, (await readBill({ id: x.id }, c.lang))!, c.lang, (await siteUrls()).customer)); }
    catch { continue; } // sendMail has written down why
    await pool.query('UPDATE bills SET mail_due = false, mailed_at = CASE WHEN $2 THEN now() END WHERE id = $1', [x.id, !!c.email]);
  }
}
