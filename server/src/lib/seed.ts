import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';
import { insert, one, tx } from '../db.ts';
import { hashPassword } from './crypto.ts';
import { PERMISSIONS, ROLES } from './permissions.ts';

const root = join(import.meta.dirname, '../..');
/** Data every installation needs. Safe to run again: it adds what is missing and keeps your changes. */
export async function seed() {
  await tx(async (db) => {
    for (const [i, [code, name, nativeName]] of [['en', 'English', 'English'], ['te', 'Telugu', 'తెలుగు'], ['hi', 'Hindi', 'हिन्दी']].entries()) await insert('languages', { code, name, nativeName, isDefault: code === 'en', sortOrder: i }, db, 'ON CONFLICT (code) DO NOTHING');
    for (const [i, [key, module, description]] of PERMISSIONS.entries()) await insert('permissions', { key, module, description, sortOrder: i }, db, 'ON CONFLICT (key) DO UPDATE SET module = excluded.module, description = excluded.description, sort_order = excluded.sort_order');
    for (const { permissions, ...r } of ROLES) {
      const row = await insert('roles', { ...r, isSystem: true }, db, 'ON CONFLICT (key) DO NOTHING RETURNING id');
      const id = row?.id ?? (r.key === 'super_admin' ? (await one('SELECT id FROM roles WHERE key = $1', [r.key], db))!.id : null);
      if (id) await db.query('INSERT INTO role_permissions SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING', [id, permissions]);
    }
    const states: string[] = JSON.parse(await readFile(join(root, 'data/india-states.json'), 'utf8'));
    let india = await one(`SELECT id FROM locations WHERE type = 'country' AND name = 'India'`, [], db);
    india ??= await insert('locations', { type: 'country', name: 'India' }, db);
    for (const name of states) await insert('locations', { parentId: india.id, type: 'state', name }, db, 'ON CONFLICT DO NOTHING');
    for (const code of ['en', 'te', 'hi']) {
      const file = join(root, `../shared/i18n/${code}.json`);
      if (!existsSync(file)) continue;
      // New wording replaces the old, but never a phrase that the office changed in Admin.
      const map: Record<string, string> = JSON.parse(await readFile(file, 'utf8'));
      await db.query('INSERT INTO ui_translations (key, language, value) SELECT k, $1, v FROM unnest($2::text[], $3::text[]) AS t(k, v) ON CONFLICT (key, language) DO UPDATE SET value = excluded.value, updated_at = now() WHERE ui_translations.updated_by IS NULL AND ui_translations.value <> excluded.value', [code, Object.keys(map), Object.values(map)]);
    }
    if (!(await one(`SELECT 1 FROM users WHERE user_type = 'admin' LIMIT 1`, [], db))) {
      if (!config.SEED_ADMIN_EMAIL || config.SEED_ADMIN_PASSWORD.length < 10) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (10+ characters) to create the first Super Admin');
      const role = await one(`SELECT id FROM roles WHERE key = 'super_admin'`, [], db);
      await insert('users', { userType: 'admin', roleId: role!.id, fullName: 'Homiwell Admin', email: config.SEED_ADMIN_EMAIL.toLowerCase(), passwordHash: await hashPassword(config.SEED_ADMIN_PASSWORD) }, db);
    }
  });
}
