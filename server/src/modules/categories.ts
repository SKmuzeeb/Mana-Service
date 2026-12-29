import { z } from 'zod';
import { insert, one, rows, tx, update, type Db } from '../db.ts';
import { conflict, invalid, notFound } from '../errors.ts';
import { optText, optUpload, route, slug, text, uuid } from '../http.ts';
import { audit, diff } from '../lib/activity.ts';
import { follow, translateSoon } from '../lib/translate.ts';
import { groupBody, tellGroup } from '../lib/groups.ts';
import { languages, nameOf } from '../lib/i18n.ts';

export const slugify = (s: string) => s.normalize('NFKD').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
/** Finds a free slug: "plumbing", "plumbing-2", ... */
export async function freeSlug(table: 'services' | 'service_categories', base: string, db: Db, ownId?: string) {
  const root = base || 'item';
  const used = new Set((await rows(`SELECT slug FROM ${table} WHERE slug LIKE $1 AND id IS DISTINCT FROM $2::uuid`, [`${root}%`, ownId ?? null], db)).map((r) => r.slug));
  if (!used.has(root)) return root;
  for (let i = 2; ; i++) if (!used.has(`${root}-${i}`)) return `${root}-${i}`;
}

const translation = z.object({ name: z.string().trim().max(100).default(''), description: optText(1000), seoTitle: optText(120), seoDescription: optText(300) });
const body = z.object({
  parentId: uuid.nullish(), slug: z.union([z.literal(''), slug]).optional(), icon: text(40, 'Icon').default('wrench'), coverUrl: optUpload,
  displayOrder: z.number().int().min(0).max(9999).default(0), isActive: z.boolean().default(true), ...groupBody,
  translations: z.record(z.string(), translation),
});
type Body = z.infer<typeof body>;

const select = `SELECT c.*, ${nameOf('category', 'c.id')} AS name,
  (SELECT jsonb_object_agg(t.language, to_jsonb(t) - 'category_id' - 'language' - 'updated_at') FROM category_translations t WHERE t.category_id = c.id) translations,
  (SELECT count(*) FROM services s WHERE s.category_id = c.id AND s.deleted_at IS NULL) service_count,
  (SELECT count(*) FROM services s WHERE s.category_id = c.id AND s.deleted_at IS NULL AND s.status = 'published') live_count,
  (SELECT coalesce(jsonb_agg(DISTINCT ps.provider_id), '[]') FROM provider_services ps JOIN services s ON s.id = ps.service_id AND s.deleted_at IS NULL JOIN providers p ON p.id = ps.provider_id AND p.status IN ('approved','active','inactive') WHERE s.category_id = c.id AND ps.status = 'approved') provider_ids,
  (SELECT count(DISTINCT b.id) FROM bookings b JOIN booking_lines n ON n.booking_id = b.id JOIN services s ON s.id = n.service_id WHERE s.category_id = c.id AND b.status NOT IN ('completed','cancelled','rejected')) open_bookings FROM service_categories c`;

async function checkParent(id: string | null, parentId: string | null | undefined, db: Db) {
  if (!parentId) return;
  const chain = await rows(`WITH RECURSIVE up AS (SELECT id, parent_id, 1 d FROM service_categories WHERE id = $1
    UNION ALL SELECT c.id, c.parent_id, d + 1 FROM service_categories c JOIN up ON c.id = up.parent_id WHERE d < 20) SELECT id FROM up`, [parentId], db);
  if (!chain.length) throw invalid('parentId', 'That parent category no longer exists');
  if (chain.some((c) => c.id === id)) throw invalid('parentId', 'A category cannot sit inside itself');
}
async function saveTranslations(id: string, t: Body['translations'], db: Db) {
  const { codes, fallback } = await languages();
  if (!t[fallback]?.name) throw invalid(`translations.${fallback}.name`, 'Category name is required');
  const before = Object.fromEntries((await rows('SELECT * FROM category_translations WHERE category_id = $1', [id], db)).map((x) => [x.language, x]));
  for (const code of codes) {
    if (!t[code]) continue;
    const v = follow(before, t, code, fallback);
    if (!v.name && !v.description) { await db.query('DELETE FROM category_translations WHERE category_id = $1 AND language = $2', [id, code]); continue; }
    await insert('category_translations', { categoryId: id, language: code, ...v }, db,
      'ON CONFLICT (category_id, language) DO UPDATE SET name = excluded.name, description = excluded.description, seo_title = excluded.seo_title, seo_description = excluded.seo_description, updated_at = now()');
  }
}

const tag = 'Categories';
route('get', '/admin/categories', { tag, summary: 'All categories, flat, in display order', auth: 'admin', perm: ['categories.view', 'services.view'] }, () => rows(`${select} ORDER BY c.display_order, name`));
route('post', '/admin/categories', { tag, summary: 'Create a category', auth: 'admin', perm: 'categories.manage', body }, ({ body: b, user }) => tx(async (db) => {
  await checkParent(null, b.parentId, db);
  const { translations, fields, ...rest } = b;
  const { fallback } = await languages();
  const name = translations[fallback]?.name ?? '';
  const c = await insert('service_categories', { ...rest, fields: fields && JSON.stringify(fields), slug: b.slug || await freeSlug('service_categories', slugify(name), db) }, db);
  await saveTranslations(c.id, translations, db);
  translateSoon();
  await audit(user, 'create', 'category', c.id, `Created category "${name}"`, undefined, db);
  return one(`${select} WHERE c.id = $1`, [c.id], db);
}));
route('put', '/admin/categories/order', { tag, summary: 'Save display order for sibling categories', auth: 'admin', perm: 'categories.manage', body: z.object({ ids: z.array(uuid).min(1).max(500) }) }, ({ body: b }) => tx(async (db) => {
  await db.query('UPDATE service_categories c SET display_order = o.n FROM unnest($1::uuid[]) WITH ORDINALITY o(id, n) WHERE c.id = o.id', [b.ids]);
}));
route('put', '/admin/categories/:id', { tag, summary: 'Update a category', auth: 'admin', perm: 'categories.manage', body }, ({ params, body: b, user }) => tx(async (db) => {
  const before = await one('SELECT * FROM service_categories WHERE id = $1 FOR UPDATE', [params.id], db);
  if (!before) throw notFound('Category');
  await checkParent(params.id!, b.parentId, db);
  const { translations, fields, ...rest } = b;
  const after = await update('service_categories', params.id!, { ...rest, fields: fields && JSON.stringify(fields), parentId: b.parentId ?? null, slug: b.slug || before.slug }, db);
  await saveTranslations(params.id!, translations, db);
  translateSoon();
  if (before.kind !== after!.kind && !after!.parent_id && (await one('SELECT 1 FROM services WHERE category_root(category_id) = $1 AND deleted_at IS NULL UNION ALL SELECT 1 FROM stalls WHERE category_id = $1 AND deleted_at IS NULL', [params.id], db))) throw conflict('This group already has services or stalls. Make a new group for the other kind');
  if (before.kind !== after!.kind || before.parent_id !== after!.parent_id) { // people keep to one kind of work, so a group with providers in it cannot simply change sides
    const both = await one(`SELECT count(*) n FROM (SELECT provider_id FROM provider_services GROUP BY provider_id HAVING count(DISTINCT service_kind(service_id)) > 1) x`, [], db);
    if (both!.n) throw conflict(`${both!.n} ${both!.n > 1 ? 'providers do' : 'provider does'} this and other work of the same kind. Remove these services from them first`);
  }
  if (before.is_active !== after!.is_active) await tellGroup(params.id!, after!.is_active, db);
  const out = await one(`${select} WHERE c.id = $1`, [params.id], db);
  await audit(user, 'update', 'category', params.id!, `Updated category "${out!.name}"`, diff(before, after!, ['slug', 'icon', 'parent_id', 'is_active', 'display_order', 'kind', 'units', 'fields']), db);
  return out;
}));
route('patch', '/admin/categories/:id/status', { tag, summary: 'Activate or deactivate a category', auth: 'admin', perm: 'categories.manage', body: z.object({ isActive: z.boolean() }) }, ({ params, body: b, user }) => tx(async (db) => {
  const before = await one('SELECT is_active FROM service_categories WHERE id = $1 FOR UPDATE', [params.id], db);
  if (!before) throw notFound('Category');
  await update('service_categories', params.id!, b, db);
  if (before.is_active !== b.isActive) await tellGroup(params.id!, b.isActive, db);
  const out = await one(`${select} WHERE c.id = $1`, [params.id], db);
  await audit(user, 'update', 'category', params.id!, `${b.isActive ? 'Activated' : 'Deactivated'} category "${out!.name}"`, undefined, db);
  return out;
}));
route('delete', '/admin/categories/:id', { tag, summary: 'Delete an empty category', auth: 'admin', perm: 'categories.manage' }, ({ params, user }) => tx(async (db) => {
  const c = await one(`${select} WHERE c.id = $1`, [params.id], db);
  if (!c) throw notFound('Category');
  if (await one('SELECT 1 FROM service_categories WHERE parent_id = $1', [params.id], db)) throw conflict('Move or delete its subcategories first');
  if (c.service_count) throw conflict(`${c.service_count} service${c.service_count > 1 ? 's use' : ' uses'} this category. Move them first, or deactivate the category instead`);
  if (await one('SELECT 1 FROM services WHERE category_id = $1', [params.id], db)) throw conflict('Deleted services with booking history still belong here. Deactivate the category instead');
  if (await one('SELECT 1 FROM stalls WHERE category_id = $1', [params.id], db)) throw conflict('Stalls belong to this group. Switch the group off instead');
  await db.query('DELETE FROM service_categories WHERE id = $1', [params.id]);
  await audit(user, 'delete', 'category', params.id!, `Deleted category "${c.name}"`, undefined, db);
}));
