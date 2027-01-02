// Arranges the catalogue into four group services: Home Help, Electrician, Veggies, and Milk & Meat, with the first vegetables, milk and meat.
// Safe to run again: it only adds what is missing. Nothing is deleted, and bookings keep their services.
//   node server/scripts/groups.ts local|dev|qa|prod [--providers]     --providers lets every approved provider sell the new products (test copies only)
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { settings, envFrom } from '../../deploy/settings.ts';

const env = process.argv[2], everyone = process.argv.includes('--providers');
if (!env) throw new Error('Say which copy: local, dev, qa or prod');
if (everyone && env === 'prod') throw new Error('--providers is only for test copies');
if (env !== 'local') Object.assign(process.env, settings(envFrom(env)));
const { insert, one, pool, tx } = await import('../src/db.ts'), { saveFile } = await import('../src/lib/storage.ts');
type Say = [string, string, string]; // English, Telugu, Hindi
const LANG = ['en', 'te', 'hi'] as const, said = ([en, te, hi]: Say) => ({ en, te, hi });

async function photo(id: number) {
  const r = await fetch(`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800`);
  if (!r.ok) throw new Error(`Photo ${id}: ${r.status}`);
  const name = `${randomUUID()}.webp`;
  await saveFile(name, 'image/webp', await sharp(Buffer.from(await r.arrayBuffer())).resize(1200, 800, { fit: 'cover' }).webp({ quality: 78 }).toBuffer());
  return `/uploads/${name}`;
}
const find = async (slug: string) => (await one('SELECT id FROM service_categories WHERE slug = $1', [slug]))?.id as string | undefined;
async function group(slug: string, icon: string, order: number, name: Say, about: Say, cover: number, more: object = {}) {
  const id = await find(slug), url = await photo(cover);
  if (id) return id;
  return tx(async (db) => {
    const c = await insert('service_categories', { slug, icon, parentId: null, displayOrder: order, coverUrl: url, ...more }, db);
    for (const [i, language] of LANG.entries()) await insert('category_translations', { categoryId: c.id, language, name: name[i], description: about[i] }, db);
    return c.id as string;
  });
}

// Production already has its own arrangement: it keeps every group and only gets Veggies and Milk & Meat after them.
const help = await find('home-services'), arranged = !!(await find('home-help'));
if (!help && !arranged) throw new Error('The starting catalogue is missing. Run server/scripts/catalogue.ts first.');
const first = !arranged && !(await find('electrician-and-repairs'));
const electric = arranged ? '' : await group('electrician-and-repairs', 'zap', 2, ['Electrician', 'ఎలక్ట్రీషియన్', 'इलेक्ट्रीशियन'], ['Wiring, fans, lights and repairs of machines', 'వైరింగ్, ఫ్యాన్లు, లైట్లు, మెషీన్ల రిపేర్', 'वायरिंग, पंखे, लाइट और मशीनों की मरम्मत'], 34054464);
if (first) {
  await pool.query(`UPDATE category_translations SET name = CASE language WHEN 'te' THEN 'ఇంటి సాయం' WHEN 'hi' THEN 'घर की मदद' ELSE 'Home Help' END WHERE category_id = $1`, [help]);
  await pool.query('UPDATE service_categories SET display_order = 1, cover_url = $2 WHERE id = $1', [help, await photo(36715260)]);
  await pool.query(`UPDATE service_categories SET parent_id = $1 WHERE slug = 'electrical' OR parent_id = (SELECT id FROM service_categories WHERE slug = 'repair-services')`, [electric]);
  await pool.query(`UPDATE service_categories SET parent_id = $1, display_order = display_order + 10 WHERE parent_id IS NULL AND id <> ALL($2) AND slug <> 'repair-services' AND slug NOT IN ('veggies', 'milk-and-meat')`, [help, [help, electric]]);
  // Work that hangs directly under the old repair group moves along, so nothing disappears from the app.
  await pool.query(`UPDATE services SET category_id = $1 WHERE category_id = (SELECT id FROM service_categories WHERE slug = 'repair-services')`, [electric]);
  await pool.query(`UPDATE service_categories SET is_active = false, parent_id = $1 WHERE slug = 'repair-services'`, [electric]);
}
const cut = (key: string, required: boolean, label: Say, options: Say[] = [], type = 'choice') => ({ key, type, required, label: said(label), options: options.map(said), only: null as string | null });
const veggies = await group('veggies', 'carrot', arranged ? 6 : 3, ['Veggies', 'కూరగాయలు', 'सब्ज़ियाँ'], ['Fresh vegetables by the kilo', 'తాజా కూరగాయలు, కిలోల్లో', 'ताज़ी सब्ज़ियाँ, किलो में'], 40728713, { kind: 'goods', units: ['kg', 'bunch', 'piece'], fields: JSON.stringify([cut('ripe', false, ['When will you cook them?', 'ఎప్పుడు వండుతారు?', 'कब पकाएँगे?'], [['Today', 'ఈరోజు', 'आज'], ['In 2 or 3 days', '2, 3 రోజుల్లో', '2-3 दिन में']])]) });
const milk = await group('milk-and-meat', 'milk', arranged ? 7 : 4, ['Milk & Meat', 'పాలు & మాంసం', 'दूध और मांस'], ['Milk by the litre, meat by the kilo', 'పాలు లీటర్లలో, మాంసం కిలోల్లో', 'दूध लीटर में, मांस किलो में'], 5946755, { kind: 'goods', units: ['litre', 'kg', 'piece', 'dozen', 'tray'] });
async function part(slug: string, icon: string, order: number, name: Say, cover: number) {
  const id = await find(slug); if (id) return id;
  const url = await photo(cover);
  return tx(async (db) => { const c = await insert('service_categories', { slug, icon, parentId: milk, displayOrder: order, coverUrl: url }, db); for (const [i, language] of LANG.entries()) await insert('category_translations', { categoryId: c.id, language, name: name[i] }, db); return c.id as string; });
}
const dairy = await part('milk-and-eggs', 'milk', 1, ['Milk & eggs', 'పాలు & గుడ్లు', 'दूध और अंडे'], 5947086), meat = await part('fresh-meat', 'beef', 2, ['Fresh meat', 'తాజా మాంసం', 'ताज़ा मांस'], 8251004);

type Item = [slug: string, category: string, photo: number, name: Say, short: Say, price: number, unit: string, step: number, min: number, max: number];
const kilo = [0.25, 0.25, 20] as const, half = [0.5, 0.5, 20] as const;
const farm: Say = ['Fresh from nearby farms', 'దగ్గరి పొలాల నుంచి తాజాగా', 'पास के खेतों से ताज़ा'];
const list: Item[] = [
  ['tomato', veggies, 17617616, ['Tomato', 'టమాట', 'टमाटर'], farm, 40, 'kg', ...kilo],
  ['onion', veggies, 22668491, ['Onion', 'ఉల్లిపాయ', 'प्याज़'], farm, 36, 'kg', ...kilo],
  ['potato', veggies, 36400786, ['Potato', 'బంగాళాదుంప', 'आलू'], farm, 32, 'kg', ...kilo],
  ['brinjal', veggies, 41293327, ['Brinjal', 'వంకాయ', 'बैंगन'], farm, 48, 'kg', ...kilo],
  ['okra', veggies, 39284004, ['Lady finger', 'బెండకాయ', 'भिंडी'], farm, 60, 'kg', ...kilo],
  ['green-chilli', veggies, 10899475, ['Green chilli', 'పచ్చిమిర్చి', 'हरी मिर्च'], farm, 80, 'kg', 0.1, 0.1, 5],
  ['carrot', veggies, 41499025, ['Carrot', 'క్యారెట్', 'गाजर'], farm, 56, 'kg', ...kilo],
  ['spinach', veggies, 7195223, ['Spinach', 'పాలకూర', 'पालक'], farm, 15, 'bunch', 1, 1, 20],
  ['cow-milk', dairy, 5947086, ['Cow milk', 'ఆవు పాలు', 'गाय का दूध'], ['Milked today', 'ఈరోజు పితికిన పాలు', 'आज का ताज़ा दूध'], 64, 'litre', ...half],
  ['buffalo-milk', dairy, 4578396, ['Buffalo milk', 'గేదె పాలు', 'भैंस का दूध'], ['Thick and fresh', 'చిక్కటి తాజా పాలు', 'गाढ़ा और ताज़ा'], 80, 'litre', ...half],
  ['curd', dairy, 35175194, ['Curd', 'పెరుగు', 'दही'], ['Set at home, thick', 'ఇంట్లో తోడుపెట్టిన గట్టి పెరుగు', 'घर का जमा गाढ़ा दही'], 90, 'kg', ...half],
  ['eggs', dairy, 34851176, ['Eggs', 'గుడ్లు', 'अंडे'], ['Clean and checked', 'శుభ్రంగా, చూసి ఇస్తాం', 'साफ़ और जाँचे हुए'], 84, 'dozen', 1, 1, 20],
  ['chicken', meat, 8251004, ['Chicken', 'చికెన్', 'चिकन'], ['Cut fresh after you order', 'ఆర్డర్ చేశాకే కోసి ఇస్తాం', 'ऑर्डर के बाद ताज़ा काटा जाता है'], 240, 'kg', 0.5, 0.5, 20],
  ['mutton', meat, 6281507, ['Mutton', 'మటన్', 'मटन'], ['Cut fresh after you order', 'ఆర్డర్ చేశాకే కోసి ఇస్తాం', 'ऑर्डर के बाद ताज़ा काटा जाता है'], 820, 'kg', 0.25, 0.25, 20],
  ['fish', meat, 40101211, ['Fish (rohu)', 'చేప (రోహు)', 'मछली (रोहू)'], ['Cleaned and cut for you', 'శుభ్రం చేసి కోసి ఇస్తాం', 'साफ़ करके काटी हुई'], 220, 'kg', 0.5, 0.5, 20],
];
const admin = await one(`SELECT id FROM users WHERE user_type = 'admin' ORDER BY created_at LIMIT 1`), start = Date.now(); let added = 0;
for (const [n, [slug, categoryId, pic, name, short, amount, unit, step, minQuantity, maxQuantity]] of list.entries()) {
  if (await one('SELECT 1 FROM services WHERE slug = $1', [slug])) continue;
  const thumbnailUrl = await photo(pic);
  await tx(async (db) => {
    const s = await insert('services', { slug, categoryId, serviceType: 'home', status: 'published', publishedAt: new Date(start - n * 1000), createdBy: admin?.id ?? null, thumbnailUrl, requiredCustomerInfo: ['address'], allLocations: true, confirmationType: 'instant', isPopular: n % 4 === 0 }, db);
    for (const [i, language] of LANG.entries()) await insert('service_translations', { serviceId: s.id, language, name: name[i], shortDescription: short[i], description: short[i] }, db);
    await insert('pricing_configurations', { serviceId: s.id, model: 'unit', amount, unit, step, minQuantity, maxQuantity }, db);
    for (let weekday = 0; weekday < 7; weekday++) for (const [startTime, endTime] of [['06:00', '10:00'], ['10:00', '14:00'], ['14:00', '20:00']]) await insert('service_availability', { serviceId: s.id, weekday, startTime, endTime }, db);
    if (everyone) await db.query(`INSERT INTO provider_services (provider_id, service_id, status, source) SELECT id, $1, 'approved', 'admin' FROM providers p WHERE status IN ('approved','active') AND NOT EXISTS (SELECT 1 FROM provider_services o WHERE o.provider_id = p.id AND service_kind(o.service_id) <> service_kind($1)) ON CONFLICT DO NOTHING`, [s.id]);
  });
  added++;
}
// What this group asks when someone orders.
await pool.query(`UPDATE service_categories SET fields = $2 WHERE id = $1 AND fields = '[]'`, [milk, JSON.stringify([{ ...cut('note', true, ['Which cut?', 'ఎలా కోయాలి?', 'कैसे काटें?'], [['Curry cut', 'కూర ముక్కలు', 'करी कट'], ['Small pieces', 'చిన్న ముక్కలు', 'छोटे टुकड़े'], ['Boneless', 'ఎముకలు లేకుండా', 'बिना हड्डी']]), only: meat }])]);
console.log(`${first ? 'Groups arranged. ' : ''}${added} products added.`);
await pool.end();
