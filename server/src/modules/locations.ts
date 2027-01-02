import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Row } from '../db.ts';
import { badRequest, conflict, invalid, notFound } from '../errors.ts';
import { csvList, flag, limit, listQuery, orderBy, Page, route, text, uuid } from '../http.ts';
import { audit } from '../lib/activity.ts';
import { parseCsv, sendCsv } from '../lib/csv.ts';
import { nameOf, placeOf } from '../lib/i18n.ts';

const TYPES = ['country', 'state', 'district', 'mandal', 'city', 'town', 'village', 'locality'] as const;
const pincode = z.union([z.literal('').transform(() => null), z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code')]).nullish();
const tag = 'Locations';

const select = `SELECT l.id, l.parent_id, l.type, l.name, l.pincode, l.latitude, l.longitude, l.is_active, l.created_at, ${placeOf('l.id')} place,
  (SELECT count(*) FROM locations c WHERE c.parent_id = l.id) child_count,
  (SELECT count(*) FROM service_locations sl WHERE sl.location_id = l.id AND sl.offered) service_count,
  (SELECT count(*) FROM services s WHERE s.status = 'published' AND s.deleted_at IS NULL AND offered_at(s.id, s.all_locations, l.path)) offered_count,
  (SELECT count(*) FROM provider_areas pa WHERE pa.location_id = l.id) provider_count FROM locations l`;
/** A place is usable only when it and everything above it is enabled. */
export const liveLocation = (alias: string) => `NOT EXISTS (SELECT 1 FROM locations up WHERE up.id = ANY(${alias}.path) AND NOT up.is_active)`;

const query = listQuery.extend({ parentId: uuid.optional(), withinId: uuid.optional(), type: csvList, active: flag });
route('get', '/admin/locations', { tag, summary: 'List or search locations', auth: 'admin', perm: ['locations.view', 'services.view', 'providers.view', 'bookings.view'], query }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'l.name', 'l.pincode');
  w.when(q.parentId, 'l.parent_id = ?', q.parentId).when(q.withinId, 'l.path @> ARRAY[?::uuid] AND l.id <> ?::uuid', q.withinId, q.withinId).when(q.type?.length, 'l.type = ANY(?)', q.type).when(q.active !== undefined, 'l.is_active = ?', q.active);
  const [data, total] = await Promise.all([
    rows(`${select} ${w.sql} ${orderBy(q.sort, { name: 'l.name', type: 'location_rank(l.type)', children: 'child_count' }, 'location_rank(l.type), l.name, l.id')} ${limit(q)}`, w.values),
    one(`SELECT count(*) n FROM locations l ${w.sql}`, w.values),
  ]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/locations/wanted', { tag, summary: 'Places where people asked us to come, most wanted first', auth: 'admin', perm: 'locations.view' }, () => rows(`SELECT min(place) place, count(*) n, max(created_at) last_at, coalesce(array_agg(phone ORDER BY created_at DESC) FILTER (WHERE phone IS NOT NULL), '{}') phones FROM area_requests GROUP BY lower(place) ORDER BY n DESC, last_at DESC LIMIT 100`));
route('get', '/admin/locations/summary', { tag, summary: 'How many locations exist at each level', auth: 'admin', perm: 'locations.view' }, () => rows('SELECT type, count(*) total, count(*) FILTER (WHERE is_active) active FROM locations GROUP BY type ORDER BY location_rank(type)'));
route('get', '/admin/locations/export', { tag, summary: 'Export every place below the state level as CSV, in the import format', auth: 'admin', perm: 'locations.view' }, async ({ res }) => {
  const data = await rows(`SELECT l.type, l.name, l.pincode, l.latitude, l.longitude, l.is_active, (SELECT jsonb_object_agg(CASE WHEN a.type IN ('city','town','village') THEN 'place' ELSE a.type END, a.name) FROM locations a WHERE a.id = ANY(l.path) AND a.id <> l.id) up FROM locations l WHERE l.type NOT IN ('country','state') ORDER BY l.path`);
  sendCsv(res, 'locations', [['state', 'state'], ['district', 'district'], ['mandal', 'mandal'], ['parent_place', 'place'], ['name', 'name'], ['type', 'type'], ['pincode', 'pincode'], ['latitude', 'latitude'], ['longitude', 'longitude'], ['active', 'is_active']], data.map((r) => ({ ...r, ...r.up })));
});

const IMPORT_TYPES = ['city', 'town', 'village', 'locality', 'mandal', 'district'];
/**
 * Columns: state, district, mandal, name, type, pincode, latitude, longitude, parent_place (for localities).
 * Missing parents are created. Existing places are matched by name and updated, so a file can be re-imported.
 */
export async function importLocations(csv: string, dryRun: boolean) {
  let records: Record<string, string>[];
  try { records = parseCsv(csv); } catch { throw badRequest('That file could not be read as CSV'); }
  if (!records.length) throw badRequest('The file has no rows');
  if (records.length > 20_000) throw badRequest('Import up to 20,000 rows at a time');
  const missing = ['state', 'district', 'name', 'type'].filter((c) => !(c in records[0]!));
  if (missing.length) throw badRequest(`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`);

  const errors: { row: number; message: string }[] = [];
  const result = { rows: records.length, created: 0, updated: 0, unchanged: 0, errors, dryRun };
  class Rollback extends Error {}
  await tx(async (db) => {
    const known = new Map<string, Row>();
    const key = (parent: string | null, type: string, name: string) => `${parent}|${type}|${name.toLowerCase()}`;
    for (const l of await rows('SELECT id, parent_id, type, name, pincode, latitude, longitude FROM locations', [], db)) known.set(key(l.parent_id, l.type, l.name), l);
    const india = [...known.values()].find((l) => l.type === 'country');
    if (!india) throw badRequest('Add the country before importing');
    const ensure = async (parent: string, type: string, name: string, extra: Row = {}) => {
      const found = known.get(key(parent, type, name));
      if (found) return { row: found, isNew: false };
      const row = await insert('locations', { parentId: parent, type, name, ...extra }, db);
      known.set(key(parent, type, name), row);
      result.created++;
      return { row, isNew: true };
    };
    for (const [i, r] of records.entries()) {
      const fail = (message: string) => { if (errors.length < 200) errors.push({ row: i + 2, message }); };
      const type = (r.type ?? '').toLowerCase();
      if (!r.name || r.name.length > 120) { fail('Name is missing or too long'); continue; }
      if (!IMPORT_TYPES.includes(type)) { fail(`"${r.type}" is not a known type`); continue; }
      if (r.pincode && !/^[1-9]\d{5}$/.test(r.pincode)) { fail(`"${r.pincode}" is not a valid PIN code`); continue; }
      const lat = r.latitude ? Number(r.latitude) : null, lng = r.longitude ? Number(r.longitude) : null;
      if ((lat != null && !(Math.abs(lat) <= 90)) || (lng != null && !(Math.abs(lng) <= 180))) { fail('Latitude or longitude is not valid'); continue; }
      const state = known.get(key(india.id, 'state', r.state ?? ''));
      if (!state) { fail(`State "${r.state}" was not found`); continue; }
      let parent = state;
      if (type !== 'district') {
        if (!r.district) { fail('District is missing'); continue; }
        parent = (await ensure(state.id, 'district', r.district)).row;
        if (r.mandal && type !== 'mandal') parent = (await ensure(parent.id, 'mandal', r.mandal)).row;
        if (type === 'locality') {
          const place = ['village', 'town', 'city'].map((t) => known.get(key(parent.id, t, r.parent_place ?? ''))).find(Boolean);
          if (!place) { fail(`Parent place "${r.parent_place ?? ''}" was not found`); continue; }
          parent = place;
        }
      }
      const extra = { pincode: r.pincode || null, latitude: lat, longitude: lng };
      const { row, isNew } = await ensure(parent.id, type, r.name, extra);
      if (isNew) continue;
      const changes = Object.fromEntries(Object.entries(extra).filter(([k, v]) => v != null && v !== row[k]));
      if (Object.keys(changes).length) { Object.assign(row, await update('locations', row.id, changes, db)); result.updated++; } else result.unchanged++;
    }
    if (dryRun || errors.length) throw new Rollback();
  }).catch((e) => { if (!(e instanceof Rollback)) throw e; });
  return { ...result, imported: !dryRun && !errors.length };
}
route('post', '/admin/locations/import', { tag, summary: 'Import locations from CSV text. Nothing is saved if any row has an error.', auth: 'admin', perm: 'locations.manage', body: z.object({ csv: z.string().min(1).max(2_000_000), dryRun: z.boolean().default(false) }) }, async ({ body: b, user, res }) => {
  const r = await importLocations(b.csv, b.dryRun);
  if (r.imported) await audit(user, 'import', 'location', null, `Imported ${r.created} new and updated ${r.updated} locations`);
  res.locals.ok = true;
  return r;
});
route('get', '/admin/locations/:id', { tag, summary: 'Location with its ancestors, services and providers', auth: 'admin', perm: ['locations.view', 'services.view', 'bookings.view'] }, async ({ params }) => {
  const l = await one(`${select} WHERE l.id = $1`, [params.id]);
  if (!l) throw notFound('Location');
  const [ancestors, services, providers] = await Promise.all([
    rows('SELECT a.id, a.name, a.type, a.is_active FROM locations l JOIN locations a ON a.id = ANY(l.path) WHERE l.id = $1 ORDER BY location_rank(a.type)', [params.id]),
    rows(`SELECT s.id, ${nameOf('service', 's.id')} AS name, s.status, ${nameOf('category', 's.category_id')} category_name, offered_at(s.id, s.all_locations, h.path) offered FROM services s JOIN locations h ON h.id = $1 WHERE s.deleted_at IS NULL AND s.status <> 'archived' ORDER BY category_name, name`, [params.id]),
    rows(`SELECT DISTINCT p.id, p.full_name, p.status, p.photo_url FROM providers p JOIN provider_areas pa ON pa.provider_id = p.id JOIN locations h ON h.id = $1 AND pa.location_id = ANY(h.path) ORDER BY p.full_name LIMIT 100`, [params.id]),
  ]);
  return { ...l, ancestors, services, providers };
});
const coordinates = { latitude: z.number().min(-90).max(90).nullish(), longitude: z.number().min(-180).max(180).nullish() };
route('post', '/admin/locations', { tag, summary: 'Add a location', auth: 'admin', perm: 'locations.manage', body: z.object({ parentId: uuid, type: z.enum(TYPES).exclude(['country']), name: text(120, 'Name'), pincode, ...coordinates }) }, async ({ body: b, user }) => {
  const l = await insert('locations', b);
  await audit(user, 'create', 'location', l.id, `Added ${b.type} "${b.name}"`);
  return one(`${select} WHERE l.id = $1`, [l.id]);
});
route('patch', '/admin/locations/:id', { tag, summary: 'Edit, enable or disable a location', auth: 'admin', perm: 'locations.manage', body: z.object({ name: text(120, 'Name').optional(), pincode, ...coordinates, isActive: z.boolean().optional() }) }, async ({ params, body: b, user }) => {
  const l = await update('locations', params.id!, b);
  if (!l) throw notFound('Location');
  await audit(user, 'update', 'location', l.id, b.isActive === undefined ? `Updated location "${l.name}"` : `${b.isActive ? 'Enabled' : 'Disabled'} location "${l.name}"`);
  return one(`${select} WHERE l.id = $1`, [l.id]);
});
route('put', '/admin/locations/:id/services', { tag, summary: 'Switch services on or off at a location and everything inside it. Services that are not named keep their setting.', auth: 'admin', perm: 'locations.manage', body: z.object({ on: z.array(uuid).max(5000).default([]), off: z.array(uuid).max(5000).default([]) }) }, ({ params, body: b, user }) => tx(async (db) => {
  const l = await one('SELECT name, parent_id FROM locations WHERE id = $1', [params.id], db);
  if (!l) throw notFound('Location');
  if (b.on.some((id) => b.off.includes(id))) throw invalid('on', 'A service cannot be both on and off');
  for (const [ids, on] of [[b.on, true], [b.off, false]] as const) {
    if (!ids.length) continue;
    // Without its own setting the place follows the area above it. Only a difference from that is kept.
    await db.query('DELETE FROM service_locations WHERE location_id = $1 AND service_id = ANY($2::uuid[]) AND offered <> $3', [params.id, ids, on]);
    await db.query('INSERT INTO service_locations (service_id, location_id, offered) SELECT s.id, h.id, $3 FROM services s JOIN locations h ON h.id = $1 WHERE s.id = ANY($2::uuid[]) AND s.deleted_at IS NULL AND offered_at(s.id, s.all_locations, h.path) <> $3 ON CONFLICT DO NOTHING', [params.id, ids, on]);
  }
  const stranded = await one(`SELECT ${nameOf('service', 's.id')} AS name FROM services s WHERE s.id = ANY($1::uuid[]) AND s.status = 'published' AND s.deleted_at IS NULL AND NOT s.all_locations AND NOT EXISTS (SELECT 1 FROM service_locations x WHERE x.service_id = s.id AND x.offered) LIMIT 1`, [b.off], db);
  if (stranded) throw conflict(`"${stranded.name}" is published and has no other location. Unpublish it first`);
  await audit(user, 'update', 'location', params.id!, `Changed services offered in "${l.name}"`, undefined, db);
}));
route('delete', '/admin/locations/:id', { tag, summary: 'Delete an unused location', auth: 'admin', perm: 'locations.manage' }, ({ params, user }) => tx(async (db) => {
  const l = await one(`${select} WHERE l.id = $1`, [params.id], db);
  if (!l) throw notFound('Location');
  if (l.type === 'country') throw conflict('The country cannot be deleted');
  if (l.child_count) throw conflict('It contains other locations. Delete those first, or disable it');
  if (l.service_count || l.provider_count || await one('SELECT 1 FROM customers WHERE location_id = $1 UNION ALL SELECT 1 FROM providers WHERE location_id = $1 UNION ALL SELECT 1 FROM bookings WHERE location_id = $1 LIMIT 1', [params.id], db)) throw conflict('It is in use by services, providers, customers or bookings. Disable it instead');
  await db.query('DELETE FROM locations WHERE id = $1', [params.id]);
  await audit(user, 'delete', 'location', params.id!, `Deleted ${l.type} "${l.name}"`, undefined, db);
}));
