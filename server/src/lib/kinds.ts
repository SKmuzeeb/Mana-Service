import { one, type Db } from '../db.ts';
import { invalid } from '../errors.ts';

/** Service work and deliveries are done by different people, so nobody may have both. Call it after a change, inside the same transaction. */
export async function oneKind(ids: string[], db: Db, field = 'serviceIds') {
  const both = await one(`SELECT p.full_name FROM provider_services ps JOIN providers p ON p.id = ps.provider_id WHERE p.id = ANY($1) GROUP BY p.id HAVING count(DISTINCT service_kind(ps.service_id)) > 1 LIMIT 1`, [ids], db);
  if (both) throw invalid(field, field === 'providerIds' ? `${both.full_name} does the other kind of work. One person cannot do both service work and deliveries` : 'Choose either service work or deliveries. One person cannot do both');
}
