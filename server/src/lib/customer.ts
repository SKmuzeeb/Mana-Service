// What customers change about themselves, and what they need before paying.
import type { AuthUser } from '../auth.ts';
import { one, update, type Db } from '../db.ts';
import { AppError, invalid } from '../errors.ts';
import { moveLogin } from './codes.ts';

/** Changes a customer's own profile, and what they sign in with. The number stays while a booking is open, because somebody may have to call. */
export async function changeCustomer(user: AuthUser, change: { phone?: string | null; email?: string | null; [k: string]: unknown }, db: Db) {
  const before = (await one('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [user.profileId], db))!;
  if (change.phone === null && before.phone && (await one(`SELECT 1 FROM bookings WHERE customer_id = $1 AND status NOT IN ('completed','cancelled','rejected')`, [before.id], db))) throw invalid('phone', 'We need your number while you have an open booking. You can change it, but not remove it.');
  if (change.email === null && before.email) throw invalid('email', 'We need your email address, because it gets the code when you forget your password');
  const after = await update('customers', before.id, change, db);
  if (after) await moveLogin('customer', before, after, db, 'self');
}
/** Nobody pays online without a number to call. One given now is saved for the next time. */
export async function phoneForPaying(user: AuthUser, given: string | null | undefined, db: Db) {
  if (given) await changeCustomer(user, { phone: given }, db);
  const c = (await one('SELECT phone FROM customers WHERE id = $1', [user.profileId], db))!;
  if (!c.phone) throw new AppError(422, 'phone_required', 'Add your mobile number before you pay', { phone: 'Add your mobile number before you pay' });
}
