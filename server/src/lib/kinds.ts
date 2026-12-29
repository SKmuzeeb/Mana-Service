import { one, rows, update, type Db } from '../db.ts';
import { AppError, conflict, invalid } from '../errors.ts';

export type Kind = 'visit' | 'goods';
/** Service work and deliveries are done by different people, so nobody may have both. Call it after a change of services, inside the same transaction. */
export async function oneKind(ids: string[], db: Db, field = 'serviceIds') {
  const both = await one(`SELECT p.full_name FROM provider_services ps JOIN providers p ON p.id = ps.provider_id WHERE p.id = ANY($1) GROUP BY p.id HAVING count(DISTINCT service_kind(ps.service_id)) > 1 OR max(service_kind(ps.service_id)) <> p.kind LIMIT 1`, [ids], db);
  if (both) throw invalid(field, field === 'providerIds' ? `${both.full_name} does the other kind of work. One person cannot do both service work and deliveries` : 'Choose either service work or deliveries. One person cannot do both');
  await db.query(`UPDATE providers p SET kind = x.kind FROM (SELECT ps.provider_id, max(service_kind(ps.service_id)) kind FROM provider_services ps WHERE ps.provider_id = ANY($1) GROUP BY 1) x WHERE x.provider_id = p.id AND p.kind IS NULL AND x.kind IS NOT NULL`, [ids]);
}
/** The provider chooses their work. Free until they are approved; from then on only the office changes it. */
export async function chooseKind(id: string, kind: Kind, db: Db) {
  const p = (await one('SELECT kind, status FROM providers WHERE id = $1 FOR UPDATE', [id], db))!;
  if (p.kind === kind) return;
  if (p.kind && !['pending', 'rejected'].includes(p.status)) throw new AppError(409, 'ask_office', 'To change the kind of work you do, please contact our office.');
  await setKind(id, kind, db);
}
/** Nothing may be left hanging from the old work: no open jobs, and no money that we still owe them. */
export async function officeKind(id: string, kind: Kind, db: Db) {
  const p = (await one(`SELECT p.kind, p.full_name, (SELECT count(*) FROM bookings WHERE provider_id = p.id AND status IN ('provider_assigned','in_progress')) open, (SELECT coalesce(sum(amount), 0) FROM wallet_entries WHERE provider_id = p.id) balance FROM providers p WHERE p.id = $1 FOR UPDATE`, [id], db))!;
  if (p.kind === kind) return;
  if (p.kind && p.open) throw conflict(`${p.full_name} still has open jobs. Finish or reassign them first`);
  if (p.kind && p.balance !== 0) throw conflict(p.balance > 0 ? `${p.full_name} still has ₹${p.balance} in the wallet. Pay it first` : `${p.full_name} still has to give us ₹${-p.balance}. Record it first`);
  await setKind(id, kind, db);
}
async function setKind(id: string, kind: Kind, db: Db) {
  await db.query('DELETE FROM provider_services WHERE provider_id = $1 AND service_kind(service_id) IS DISTINCT FROM $2', [id, kind]);
  await update('providers', id, { kind }, db);
}
export const kindsOf = async (ids: string[], db: Db) => (await rows('SELECT DISTINCT service_kind(x) k FROM unnest($1::uuid[]) x WHERE service_kind(x) IS NOT NULL', [ids], db)).map((r) => r.k as Kind);
