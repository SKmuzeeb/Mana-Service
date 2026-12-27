// Adds the starting catalogue (data/catalogue.ts) with its photos. Safe to run again: it only adds what is missing and never changes your edits.
// Production:  npm run catalogue prod
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { settings, envFrom } from '../../deploy/settings.ts';
import { catalogue, type Service, type Text } from '../data/catalogue.ts';

if (process.argv[2] !== 'local') Object.assign(process.env, settings(envFrom(process.argv[2])));
const { insert, one, pool, tx } = await import('../src/db.ts'), { saveFile } = await import('../src/lib/storage.ts');
const LANG = ['en', 'te', 'hi'] as const;

async function photo(path: string) {
  const r = await fetch(`https://images.pexels.com/photos/${path}?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800`);
  if (!r.ok) throw new Error(`Photo ${path}: ${r.status}`);
  const data = await sharp(Buffer.from(await r.arrayBuffer())).resize(1200, 800, { fit: 'cover' }).webp({ quality: 76 }).toBuffer();
  const name = `${randomUUID()}.webp`;
  await saveFile(name, 'image/webp', data);
  return { url: `/uploads/${name}`, size: data.length };
}
async function category(slug: string, icon: string, name: Text, about: Text | null, parentId: string | null, displayOrder: number) {
  const old = await one('SELECT id FROM service_categories WHERE slug = $1', [slug]);
  if (old) return old.id as string;
  return tx(async (db) => {
    const c = await insert('service_categories', { slug, icon, parentId, displayOrder }, db);
    for (const [i, language] of LANG.entries()) await insert('category_translations', { categoryId: c.id, language, name: name[i], description: about?.[i] ?? '' }, db);
    return c.id as string;
  });
}
const admin = await one(`SELECT id FROM users WHERE user_type = 'admin' ORDER BY created_at LIMIT 1`);
let added = 0, bytes = 0;
// The site shows the newest first within a group, so each service is dated a second before the previous one.
const start = Date.now(); let n = 0;
for (const [g, group] of catalogue.entries()) {
  const parent = await category(group.slug, group.icon, group.name, group.about, null, g + 1);
  for (const [k, sub] of group.subs.entries()) {
    const categoryId = await category(sub.slug, sub.icon, sub.name, null, parent, k + 1);
    for (const s of sub.services as Service[]) {
      n++;
      if (await one('SELECT 1 FROM services WHERE slug = $1', [s.slug])) continue;
      const { url, size } = await photo(s.photo);
      await tx(async (db) => {
        const row = await insert('services', { slug: s.slug, categoryId, serviceType: 'home', durationMinutes: s.minutes, status: 'published', publishedAt: new Date(start - n * 1000), createdBy: admin?.id ?? null, thumbnailUrl: url,
          requiredCustomerInfo: ['address', 'landmark', 'problem_description'], allLocations: true, isFeatured: !!s.featured, isPopular: !!s.popular, showOnHomepage: !!(s.featured || s.popular) }, db);
        for (const [i, language] of LANG.entries()) await insert('service_translations', { serviceId: row.id, language, name: s.name[i], shortDescription: s.short[i], description: `${s.short[i]}\n\n${sub.note[i]}`, inclusions: sub.includes[i], keywords: language === 'en' ? (s.keywords ?? '').split(',').filter(Boolean) : [] }, db);
        const [model, amount] = s.price;
        await insert('pricing_configurations', { serviceId: row.id, model: { S: 'starting', H: 'hourly', Q: 'quote' }[model], amount: amount ?? null, minimumHours: model === 'H' ? 1 : null }, db);
        for (let weekday = 0; weekday < 7; weekday++) for (const [startTime, endTime] of [['09:00', '12:00'], ['12:00', '15:00'], ['15:00', '18:00']]) await insert('service_availability', { serviceId: row.id, weekday, startTime, endTime }, db);
      });
      added++; bytes += size;
    }
    const cover = await one('SELECT thumbnail_url FROM services WHERE category_id = $1 AND thumbnail_url IS NOT NULL ORDER BY published_at DESC LIMIT 1', [categoryId]);
    if (cover) await pool.query('UPDATE service_categories SET cover_url = $1 WHERE id = ANY($2) AND cover_url IS NULL', [cover.thumbnail_url, k === 0 ? [categoryId, parent] : [categoryId]]);
  }
}
console.log(`${added} services added, ${(bytes / 1e6).toFixed(1)} MB of photos.`);
await pool.end();
