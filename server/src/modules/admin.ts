import { z } from 'zod';
import type { AuthUser } from '../auth.ts';
import { insert, one, pool, rows, tx, update, Where, type Db } from '../db.ts';
import { conflict, forbidden, invalid, notFound } from '../errors.ts';
import { email, isoDate, limit, listQuery, optText, Page, password, route, text, uuid } from '../http.ts';
import { audit, diff } from '../lib/activity.ts';
import { hashPassword } from '../lib/crypto.ts';
import { jobNameOf, nameOf, placeOf } from '../lib/i18n.ts';
import { getSettings, settingsSchema } from '../lib/settings.ts';

/* ---------- search and notifications ---------- */
route('get', '/admin/search', { tag: 'Search', summary: 'Search services, bookings, providers and customers at once', auth: 'admin', query: z.object({ q: z.string().trim().min(2).max(100) }) }, async ({ query, user }) => {
  const like = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
  const find = (perm: string, sql: string) => (user.permissions.has(perm) ? rows(sql, [like]) : Promise.resolve([]));
  const [stalls, services, bookings, providers, customers] = await Promise.all([
    find('services.view', `SELECT x.id, x.name title, ${nameOf('category', 'x.category_id')} subtitle FROM stalls x WHERE x.deleted_at IS NULL AND (x.name ILIKE $1 OR x.phone ILIKE $1) ORDER BY x.name LIMIT 5`),
    find('services.view', `SELECT s.id, s.stall_id, ${nameOf('service', 's.id')} title, coalesce((SELECT name FROM stalls WHERE id = s.stall_id), ${nameOf('category', 's.category_id')}) subtitle FROM services s WHERE s.deleted_at IS NULL AND EXISTS (SELECT 1 FROM service_translations t WHERE t.service_id = s.id AND t.name ILIKE $1) ORDER BY title LIMIT 5`),
    find('bookings.view', `SELECT b.id, b.code title, c.full_name || ' · ' || ${jobNameOf()} subtitle FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE b.code ILIKE $1 OR c.full_name ILIKE $1 OR c.phone ILIKE $1 ORDER BY b.created_at DESC LIMIT 5`),
    find('providers.view', `SELECT p.id, p.full_name title, ${placeOf('p.location_id')} subtitle FROM providers p WHERE p.full_name ILIKE $1 OR p.phone ILIKE $1 ORDER BY p.full_name LIMIT 5`),
    find('customers.view', `SELECT c.id, c.full_name title, coalesce(c.phone, c.email) subtitle FROM customers c WHERE c.full_name ILIKE $1 OR c.phone ILIKE $1 OR c.email ILIKE $1 ORDER BY c.full_name LIMIT 5`),
  ]);
  return { stalls, services, bookings, providers, customers };
});
route('get', '/admin/notifications', { tag: 'Notifications', summary: 'Latest notifications', auth: 'admin' }, async ({ user }) => ({
  unread: (await one('SELECT count(*) n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [user.id]))!.n,
  items: await rows('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [user.id]),
}));
route('post', '/admin/notifications/read', { tag: 'Notifications', summary: 'Mark one notification, or all of them, as read', auth: 'admin', body: z.object({ id: uuid.optional() }) }, async ({ user, body: b }) => {
  await pool.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR id = $2)', [user.id, b.id ?? null]);
});

/* ---------- business settings ---------- */
route('get', '/admin/settings', { tag: 'Settings', summary: 'Business settings', auth: 'admin' }, () => getSettings());
route('put', '/admin/settings', { tag: 'Settings', summary: 'Update business settings', auth: 'admin', perm: 'settings.manage', body: settingsSchema }, ({ body: b, user }) => tx(async (db) => {
  const before = await getSettings();
  for (const [key, value] of Object.entries(b)) await db.query('INSERT INTO settings (key, value, updated_by) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = now()', [key, JSON.stringify(value), user.id]);
  await audit(user, 'update', 'settings', null, 'Updated business settings', diff(before, b, Object.keys(b)), db);
  return b;
}));

/* ---------- roles ---------- */
const roleSelect = `SELECT r.*, (SELECT coalesce(array_agg(permission_key), '{}') FROM role_permissions WHERE role_id = r.id) permissions, (SELECT count(*) FROM users WHERE role_id = r.id) member_count FROM roles r`;
route('get', '/admin/roles', { tag: 'Team', summary: 'Roles with their permissions', auth: 'admin', perm: ['team.manage', 'roles.manage'] }, () => rows(`${roleSelect} ORDER BY r.created_at, r.name`));
route('get', '/admin/permissions', { tag: 'Team', summary: 'Every permission that a role can have', auth: 'admin', perm: ['team.manage', 'roles.manage'] }, () => rows('SELECT key, module, description FROM permissions ORDER BY sort_order'));
const roleBody = z.object({ name: text(60, 'Role name'), description: optText(200), permissions: z.array(z.string()).max(200) });
async function setPermissions(roleId: string, keys: string[], user: AuthUser, db: Db) {
  if (keys.some((k) => !user.permissions.has(k))) throw forbidden('You can only give permissions that you have yourself');
  await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
  await db.query('INSERT INTO role_permissions SELECT $1, key FROM permissions WHERE key = ANY($2)', [roleId, keys]);
}
route('post', '/admin/roles', { tag: 'Team', summary: 'Create a role', auth: 'admin', perm: 'roles.manage', body: roleBody }, ({ body: b, user }) => tx(async (db) => {
  const key = `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
  const r = await insert('roles', { key, name: b.name, description: b.description }, db);
  await setPermissions(r.id, b.permissions, user, db);
  await audit(user, 'create', 'role', r.id, `Created role "${b.name}"`, undefined, db);
  return one(`${roleSelect} WHERE r.id = $1`, [r.id], db);
}));
route('put', '/admin/roles/:id', { tag: 'Team', summary: 'Change a role. Super Admin cannot be changed.', auth: 'admin', perm: 'roles.manage', body: roleBody }, ({ params, body: b, user }) => tx(async (db) => {
  const r = await one(`${roleSelect} WHERE r.id = $1`, [params.id], db);
  if (!r) throw notFound('Role');
  if (r.key === 'super_admin') throw conflict('Super Admin always has full access');
  await update('roles', r.id, { name: b.name, description: b.description }, db);
  await setPermissions(r.id, b.permissions, user, db);
  const added = b.permissions.filter((p) => !r.permissions.includes(p)), removed = r.permissions.filter((p: string) => !b.permissions.includes(p));
  await audit(user, 'update', 'role', r.id, `Updated role "${b.name}"`, { added, removed }, db);
  return one(`${roleSelect} WHERE r.id = $1`, [r.id], db);
}));
route('delete', '/admin/roles/:id', { tag: 'Team', summary: 'Delete a custom role that nobody has', auth: 'admin', perm: 'roles.manage' }, async ({ params, user }) => {
  const r = await one(`${roleSelect} WHERE r.id = $1`, [params.id]);
  if (!r) throw notFound('Role');
  if (r.is_system) throw conflict('Built-in roles cannot be deleted');
  if (r.member_count) throw conflict('Move its members to another role first');
  await pool.query('DELETE FROM roles WHERE id = $1', [r.id]);
  await audit(user, 'delete', 'role', r.id, `Deleted role "${r.name}"`);
});

/* ---------- team ---------- */
const teamSelect = `SELECT u.id, u.full_name, u.email, u.phone, u.avatar_url, u.is_active, u.last_login_at, u.created_at, u.role_id, r.name role_name, r.key role_key FROM users u JOIN roles r ON r.id = u.role_id`;
/** Nobody may create, change or remove an account that is more powerful than their own. */
async function checkRole(roleId: string, user: AuthUser, db: Db = pool) {
  const r = await one(`${roleSelect} WHERE r.id = $1`, [roleId], db);
  if (!r) throw invalid('roleId', 'Choose a role');
  if (r.permissions.some((p: string) => !user.permissions.has(p))) throw forbidden(`Only someone with full ${r.name} access can do this`);
}
route('get', '/admin/team', { tag: 'Team', summary: 'Team members', auth: 'admin', perm: 'team.manage' }, () => rows(`${teamSelect} WHERE u.user_type = 'admin' ORDER BY u.is_active DESC, u.full_name`));
route('post', '/admin/team', { tag: 'Team', summary: 'Add a team member', auth: 'admin', perm: 'team.manage', body: z.object({ fullName: text(100, 'Name'), email, roleId: uuid, password }) }, async ({ body: b, user }) => {
  await checkRole(b.roleId, user);
  const u = await insert('users', { userType: 'admin', fullName: b.fullName, email: b.email, roleId: b.roleId, passwordHash: await hashPassword(b.password) });
  await audit(user, 'create', 'user', u.id, `Added team member "${b.fullName}"`);
  return one(`${teamSelect} WHERE u.id = $1`, [u.id]);
});
route('patch', '/admin/team/:id', { tag: 'Team', summary: 'Change role, reset password or deactivate', auth: 'admin', perm: 'team.manage', body: z.object({ fullName: text(100, 'Name').optional(), roleId: uuid.optional(), isActive: z.boolean().optional(), password: password.optional() }) }, ({ params, body: b, user }) => tx(async (db) => {
  const t = await one(`${teamSelect} WHERE u.id = $1 AND u.user_type = 'admin'`, [params.id], db);
  if (!t) throw notFound('Team member');
  if (t.id === user.id) throw conflict('Use your account page to change your own details');
  await checkRole(t.role_id, user, db);
  if (b.roleId) await checkRole(b.roleId, user, db);
  await update('users', t.id, { fullName: b.fullName, roleId: b.roleId, isActive: b.isActive, passwordHash: b.password ? await hashPassword(b.password) : undefined, ...(b.password ? { failedAttempts: 0, lockedUntil: null } : {}) }, db);
  if (b.isActive === false || b.password) await db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [t.id]);
  const out = await one(`${teamSelect} WHERE u.id = $1`, [t.id], db);
  await audit(user, 'update', 'user', t.id, `Updated team member "${out!.full_name}"`, { ...diff(t, out!, ['full_name', 'role_name', 'is_active']), ...(b.password ? { password: 'reset' } : {}) }, db);
  return out;
}));

/* ---------- audit log ---------- */
route('get', '/admin/audit', { tag: 'Settings', summary: 'Audit log', auth: 'admin', perm: 'audit.view', query: listQuery.extend({ entityType: z.string().max(30).optional(), actorId: uuid.optional(), from: isoDate.optional(), to: isoDate.optional() }) }, async ({ query: q }) => {
  const w = new Where().search(q.search, 'summary', 'actor_name').when(q.entityType, 'entity_type = ?', q.entityType).when(q.actorId, 'actor_id = ?', q.actorId).when(q.from, 'created_at >= ?::date', q.from).when(q.to, 'created_at < ?::date + 1', q.to);
  const [data, total] = await Promise.all([rows(`SELECT * FROM audit_logs ${w.sql} ORDER BY id DESC ${limit(q)}`, w.values), one(`SELECT count(*) n FROM audit_logs ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
