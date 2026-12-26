import { z } from 'zod';
import { insert, one, pool, rows, tx, update, Where } from '../db.ts';
import { badRequest, conflict, invalid, notFound } from '../errors.ts';
import { flag, limit, listQuery, Page, route } from '../http.ts';
import { audit } from '../lib/activity.ts';
import { clearLanguageCache, languages, nameOf } from '../lib/i18n.ts';

const tag = 'Translations';
route('get', '/admin/languages', { tag, summary: 'Languages with translation coverage', auth: 'admin' }, () => rows(`SELECT l.*,
  (SELECT count(*) FROM service_translations t JOIN services s ON s.id = t.service_id AND s.deleted_at IS NULL WHERE t.language = l.code AND t.name <> '' AND t.short_description <> '' AND t.description <> '') services_done, (SELECT count(*) FROM services WHERE deleted_at IS NULL) services_total,
  (SELECT count(*) FROM category_translations t WHERE t.language = l.code) categories_done, (SELECT count(*) FROM service_categories) categories_total,
  (SELECT count(*) FROM ui_translations t WHERE t.language = l.code) interface_done, (SELECT count(DISTINCT key) FROM ui_translations) interface_total FROM languages l ORDER BY sort_order`));
route('patch', '/admin/languages/:code', { tag, summary: 'Enable a language or make it the fallback', auth: 'admin', perm: 'translations.manage', body: z.object({ isActive: z.boolean().optional(), isDefault: z.literal(true).optional() }) }, ({ params, body: b, user }) => tx(async (db) => {
  const l = await one('SELECT * FROM languages WHERE code = $1 FOR UPDATE', [params.code], db);
  if (!l) throw notFound('Language');
  if (b.isActive === false && l.is_default) throw conflict('The fallback language must stay on');
  if (b.isDefault) {
    const gaps = await one(`SELECT (SELECT count(*) FROM services s WHERE s.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM service_translations t WHERE t.service_id = s.id AND t.language = $1 AND t.name <> '' AND t.short_description <> '' AND t.description <> ''))
      + (SELECT count(*) FROM service_categories c WHERE NOT EXISTS (SELECT 1 FROM category_translations t WHERE t.category_id = c.id AND t.language = $1)) n`, [l.code], db);
    if (gaps!.n) throw conflict(`${gaps!.n} services or categories have no complete ${l.name} text yet. Finish those before making it the fallback`);
    await db.query('UPDATE languages SET is_default = false WHERE is_default');
  }
  await update('languages', l.code, { isActive: b.isDefault ? true : b.isActive, isDefault: b.isDefault }, db, 'code');
  await audit(user, 'update', 'language', l.code, b.isDefault ? `Made ${l.name} the fallback language` : `${b.isActive ? 'Enabled' : 'Disabled'} ${l.name}`, undefined, db);
}).then(clearLanguageCache));

const FIELDS = { service: ['name', 'short_description', 'description', 'booking_requirements'], category: ['name', 'description'] } as const;
const kinds = z.enum(['service', 'category']);
const q = listQuery.extend({ language: z.string().max(3), missing: flag });
for (const kind of ['service', 'category'] as const) {
  const table = kind === 'service' ? 'services' : 'service_categories';
  const complete = kind === 'service' ? `AND t.short_description <> '' AND t.description <> ''` : '';
  route('get', `/admin/translations/${kind}`, { tag, summary: `${kind === 'service' ? 'Service' : 'Category'} text side by side with the fallback language`, auth: 'admin', perm: 'translations.view', query: q }, async ({ query }) => {
    const { fallback } = await languages();
    const has = (lang: string) => `EXISTS (SELECT 1 FROM ${kind}_translations t WHERE t.${kind}_id = e.id AND t.language = ${lang} ${complete})`;
    const w = new Where();
    const lang = w.param(query.language);
    w.add(`${lang}::text IS NOT NULL`).when(kind === 'service', `e.${kind === 'service' ? 'deleted_at' : 'created_at'} IS NULL`).search(query.search, nameOf(kind, 'e.id'));
    if (query.missing !== undefined) w.add(`${query.missing ? 'NOT ' : ''}${has(lang)}`);
    const count = await one(`SELECT count(*) n FROM ${table} e ${w.sql}`, w.values);
    const source = w.param(fallback);
    const obj = (l: string) => `(SELECT to_jsonb(t) - '${kind}_id' - 'language' FROM ${kind}_translations t WHERE t.${kind}_id = e.id AND t.language = ${l})`;
    const data = await rows(`SELECT e.id, ${nameOf(kind, 'e.id')} AS name, ${has(lang)} complete, ${obj(source)} source, ${obj(lang)} target FROM ${table} e WHERE ${source}::text IS NOT NULL AND ${w.sql.slice(6)} ORDER BY complete, name ${limit(query)}`, w.values);
    return new Page(data, query, count!.n);
  });
}
const content = z.object({ name: z.string().trim().max(120), shortDescription: z.string().trim().max(200).optional(), description: z.string().trim().max(10_000).optional(), bookingRequirements: z.string().trim().max(2000).optional() });
route('put', '/admin/translations/:kind/:id/:language', { tag, summary: 'Save the text of a service or category in one language', auth: 'admin', perm: 'translations.manage', body: content }, async ({ params, body: b, user }) => {
  const kind = kinds.safeParse(params.kind).data;
  if (!kind) throw notFound('Translation type');
  const { codes, fallback } = await languages();
  if (!codes.includes(params.language!)) throw badRequest('That language is not enabled');
  if (!b.name) throw invalid('name', 'Name is required');
  if (kind === 'service' && params.language === fallback && !(b.shortDescription && b.description)) throw invalid('description', 'The fallback language needs every field');
  const data = Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && (FIELDS[kind] as readonly string[]).includes(k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`))));
  const cols = Object.keys(data).map((k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
  const t = await insert(`${kind}_translations`, { [`${kind}Id`]: params.id, language: params.language, ...data }, pool, `ON CONFLICT (${kind}_id, language) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = now() RETURNING *`);
  await audit(user, 'translate', kind, params.id!, `Saved ${params.language} text for "${b.name}"`);
  return t;
});

route('get', '/admin/translations/interface', { tag, summary: 'Interface text. The key is the English source.', auth: 'admin', perm: 'translations.view', query: q }, async ({ query }) => {
  const w = new Where();
  const lang = w.param(query.language);
  w.add(`${lang}::text IS NOT NULL`).search(query.search, 'k.key', 't.value');
  if (query.missing !== undefined) w.add(`(t.value IS NULL) = ?`, query.missing);
  const from = `FROM (SELECT DISTINCT key FROM ui_translations) k LEFT JOIN ui_translations t ON t.key = k.key AND t.language = ${lang}`;
  const [data, total] = await Promise.all([rows(`SELECT k.key, t.value, t.updated_at ${from} ${w.sql} ORDER BY t.value IS NOT NULL, k.key ${limit(query)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, query, total!.n);
});
route('put', '/admin/translations/interface', { tag, summary: 'Save one interface phrase. An empty value falls back to English.', auth: 'admin', perm: 'translations.manage', body: z.object({ key: z.string().min(1).max(500), language: z.string().max(3), value: z.string().trim().max(1000) }) }, async ({ body: b, user }) => {
  if (!(await one('SELECT 1 FROM ui_translations WHERE key = $1', [b.key]))) throw notFound('Phrase');
  if (b.language === 'en') throw badRequest('English is the source text and is set in the app itself');
  if (!b.value) await pool.query('DELETE FROM ui_translations WHERE key = $1 AND language = $2', [b.key, b.language]);
  else await insert('ui_translations', { ...b, updatedBy: user.id }, pool, 'ON CONFLICT (key, language) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = now()');
});
