import type { AuthUser } from '../auth.ts';
import { pool, type Db, type Row } from '../db.ts';

export function audit(user: AuthUser | null, action: string, entityType: string, entityId: string | null, summary: string, changes?: Row, db: Db = pool, ip?: string) {
  return db.query('INSERT INTO audit_logs (actor_id, actor_name, action, entity_type, entity_id, summary, changes, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [user?.id ?? null, user?.name ?? 'System', action, entityType, entityId, summary, changes ? JSON.stringify(changes) : null, ip ?? null]);
}

/** Before/after of the fields that actually changed. */
export function diff(before: Row, after: Row, fields: string[]) {
  const out: Row = {};
  for (const f of fields) if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) out[f] = { from: before[f] ?? null, to: after[f] ?? null };
  return Object.keys(out).length ? out : undefined;
}

/** Notifies every active team member whose role holds the permission. */
export function notifyTeam(permission: string, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool, except?: string) {
  return db.query(`INSERT INTO notifications (user_id, type, title, body, link)
    SELECT u.id, $2, $3, $4, $5 FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_key = $1
    WHERE u.is_active AND u.id IS DISTINCT FROM $6::uuid`, [permission, n.type, n.title, n.body ?? '', n.link ?? null, except ?? null]);
}
/** Notifies the app user behind a customer or provider, if they have an account. */
export function notifyProfile(table: 'customers' | 'providers', id: string | null, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool) {
  return id ? db.query(`INSERT INTO notifications (user_id, type, title, body, link) SELECT user_id, $2, $3, $4, $5 FROM ${table} WHERE id = $1 AND user_id IS NOT NULL`,
    [id, n.type, n.title, n.body ?? '', n.link ?? null]) : undefined;
}
