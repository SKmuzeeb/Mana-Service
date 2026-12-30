// Group services: the top-level categories. Each one says how it is sold and what else to ask, so a new kind of service needs no new code.
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { one, rows, type Db, type Row } from '../db.ts';
import { invalid } from '../errors.ts';
import { tr } from './i18n.ts';

const said = (max: number) => z.object({ en: z.string().trim().min(1, 'Enter this in English').max(max), te: z.string().trim().max(max).default(''), hi: z.string().trim().max(max).default('') });
const field = z.object({ key: z.string().regex(/^[a-z0-9]{4,20}$/).optional(), type: z.enum(['choice', 'text', 'number', 'yesno']), required: z.boolean().default(false), /** Asked only for this part of the group. */ only: z.uuid().nullish(), label: said(60), options: z.array(said(40)).max(12).default([]) })
  .superRefine((f, c) => {
    if (f.type === 'choice' && f.options.length < 2) c.addIssue({ code: 'custom', path: ['options'], message: 'Add at least two choices' });
    if (new Set(f.options.map((o) => o.en.toLowerCase())).size < f.options.length) c.addIssue({ code: 'custom', path: ['options'], message: 'Two choices are the same' });
  }).transform((f) => ({ ...f, key: f.key ?? randomBytes(4).toString('hex'), options: f.type === 'choice' ? f.options : [] }));
export const unitName = z.string().trim().min(1, 'Choose a unit').max(20);
export const groupBody = { kind: z.enum(['visit', 'goods']).optional(), units: z.array(unitName).max(12).optional(), fields: z.array(field).max(8).optional() }; // left as they are when not sent

export const answers = z.array(z.object({ key: z.string().max(20), value: z.string().trim().max(200) })).max(8).default([]);
const YES = { en: 'Yes', te: 'అవును', hi: 'हाँ' }, NO = { en: 'No', te: 'కాదు', hi: 'नहीं' };
/** Checks what the customer answered and keeps it with the question, so a later change of the group never changes an old booking. */
export function checkAnswers(fields: Row[], given: z.infer<typeof answers>, strict: boolean) {
  const out: Row[] = [];
  for (const f of fields) {
    const v = given.find((a) => a.key === f.key)?.value ?? '';
    if (!v) { if (f.required && strict) throw invalid(`answers.${f.key}`, 'Please answer this'); continue; }
    const value = f.type === 'choice' ? f.options.find((o: Row) => o.en === v) : f.type === 'yesno' ? { yes: YES, no: NO }[v] : f.type === 'number' ? (/^\d{1,6}(\.\d{1,3})?$/.test(v) ? { en: v } : undefined) : { en: v };
    if (!value) throw invalid(`answers.${f.key}`, f.type === 'number' ? 'Enter a number' : 'Please choose one of these');
    out.push({ type: f.type, label: f.label, value });
  }
  return out;
}
/** SQL for the kept answers in one language. */
export const detailsIn = (col: string, lang: string) => `(SELECT coalesce(jsonb_agg(jsonb_build_object('label', coalesce(nullif(d->'label'->>${lang}::text, ''), auto_text(d->'label'->>'en', ${lang}), d->'label'->>'en'), 'value', CASE WHEN d->>'type' IN ('text', 'number') THEN d->'value'->>'en' ELSE coalesce(nullif(d->'value'->>${lang}::text, ''), auto_text(d->'value'->>'en', ${lang}), d->'value'->>'en') END)), '[]') FROM jsonb_array_elements(${col}) d)`;
/** Brought to the door, not work that someone comes to do. */
export const DELIVERY = '(b.quantity IS NOT NULL OR b.more > 0)';
/** Until when somebody is looked for: a visit until it should start, an order from a shop for two hours after it was placed. */
export const LOOKS_UNTIL = `b.scheduled_date + b.start_time + CASE WHEN b.instant THEN interval '2 hours' ELSE interval '0' END`;
export const isDelivery = (b: { quantity?: unknown; more?: number }) => b.quantity != null || !!b.more;
/** SQL for what is in an order `b`, in one language. `answers` says when to show what the customer chose. */
export const itemsIn = (lang: string, answers = 'true') => `(SELECT coalesce(jsonb_agg(jsonb_build_object('service_id', i.service_id, 'slug', x.slug, 'group_id', category_root(x.category_id), 'stall_id', x.stall_id, 'stall_name', (SELECT name FROM stalls WHERE id = x.stall_id), 'name', ${tr('service', 'name', 'i.service_id', lang)}, 'thumbnail_url', x.thumbnail_url, 'icon', k.icon, 'published', x.status = 'published' AND x.deleted_at IS NULL, 'quantity', i.quantity, 'unit', i.unit, 'price', i.price, 'details', CASE WHEN ${answers} THEN ${detailsIn('i.details', lang)} ELSE '[]' END) ORDER BY i.position), '[]') FROM booking_items i JOIN services x ON x.id = i.service_id JOIN service_categories k ON k.id = x.category_id WHERE i.booking_id = b.id)`;
export const fieldsIn = (col: string, lang: string) => `(SELECT coalesce(jsonb_agg(jsonb_build_object('key', f->>'key', 'type', f->>'type', 'required', f->'required', 'label', coalesce(nullif(f->'label'->>${lang}::text, ''), auto_text(f->'label'->>'en', ${lang}), f->'label'->>'en'), 'options', (SELECT coalesce(jsonb_agg(jsonb_build_object('value', o->>'en', 'label', coalesce(nullif(o->>${lang}::text, ''), auto_text(o->>'en', ${lang}), o->>'en'))), '[]') FROM jsonb_array_elements(f->'options') o))), '[]') FROM jsonb_array_elements(${col}) f)`;

/** How much they want, if the service is sold by quantity. */
export function checkQuantity(p: Row | null | undefined, n: number | null | undefined) {
  if (p?.model !== 'unit') return null;
  if (n == null) throw invalid('quantity', 'Choose how much you want');
  if (n < p.min_quantity) throw invalid('quantity', `The least you can order is ${p.min_quantity} ${p.unit}`);
  if (n > p.max_quantity) throw invalid('quantity', `The most you can order is ${p.max_quantity} ${p.unit}`);
  const steps = n / p.step;
  if (Math.abs(steps - Math.round(steps)) > 1e-6) throw invalid('quantity', `Choose in steps of ${p.step} ${p.unit}`);
  return n;
}
const SMALL: Record<string, string> = { kg: 'gram', litre: 'ml' };
/** `250 gram` for a quarter of a kilo, `2 litre`, in the reader's language. */
export async function amountText(quantity: number | null, unit: string | null, lang: string, db?: Db) {
  if (quantity == null || !unit) return '';
  const small = quantity < 1 ? SMALL[unit] : undefined, n = small ? Math.round(quantity * 1000) : Number(quantity), u = small ?? unit;
  return `${n} ${(await one(`SELECT coalesce((SELECT value FROM ui_translations WHERE key = $1 AND language = $2 AND value <> ''), auto_text($1::text, $2)) v`, [u, lang], db))?.v || u}`;
}

/** Tells everyone who offers something in this group that it was switched off or on again. */
export async function tellGroup(id: string, on: boolean, db: Db) {
  const people = await rows(`SELECT u.id, u.language, count(*) n FROM provider_services ps JOIN services s ON s.id = ps.service_id AND s.deleted_at IS NULL AND s.status = 'published' JOIN providers p ON p.id = ps.provider_id AND p.status IN ('approved','active','inactive') JOIN users u ON u.id = p.user_id
    WHERE ps.status = 'approved' AND $1::uuid IN (WITH RECURSIVE up AS (SELECT id, parent_id FROM service_categories WHERE id = s.category_id UNION ALL SELECT c.id, c.parent_id FROM service_categories c JOIN up ON c.id = up.parent_id) SELECT id FROM up) GROUP BY u.id, u.language`, [id], db);
  const names = (await one(`SELECT ${['en', 'te', 'hi'].map((l, i) => `${tr('category', 'name', '$1', `$${i + 2}`)} AS ${l}`).join(', ')}`, [id, 'en', 'te', 'hi'], db)) ?? {};
  const SAY: Record<string, [string, string, string, string]> = {
    en: ['{g} is switched off for now', 'You will not get new jobs for it. Jobs you already have stay yours.', '{g} is on again', 'New jobs for it can ring on your phone again.'],
    te: ['{g} ప్రస్తుతం ఆపేశాం', 'దీనికి కొత్త పనులు రావు. మీ దగ్గర ఉన్న పనులు మీవే.', '{g} మళ్ళీ మొదలైంది', 'దీనికి కొత్త పనులు మళ్ళీ మీ ఫోన్‌కి వస్తాయి.'],
    hi: ['{g} अभी बंद है', 'इसके नए काम नहीं आएँगे। जो काम आपके पास हैं, वे आपके ही रहेंगे।', '{g} फिर से चालू है', 'इसके नए काम फिर से आपके फ़ोन पर आएँगे।'],
  };
  for (const p of people) {
    const w = SAY[p.language] ?? SAY.en!, name = names[p.language] || names.en || '';
    await db.query('INSERT INTO notifications (user_id, type, title, body, link, push_due) VALUES ($1, $2, $3, $4, NULL, true)', [p.id, 'service', w[on ? 2 : 0]!.replace('{g}', name), w[on ? 3 : 1]]);
  }
  return people.length;
}
