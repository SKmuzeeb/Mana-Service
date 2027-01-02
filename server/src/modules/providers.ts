import { z } from 'zod';
import { insert, one, rows, tx, update, Where, type Db, type Row } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { officeKind, oneKind } from '../lib/kinds.ts';
import { moveLogin } from '../lib/codes.ts';
import { csvList, email, limit, listQuery, optText, optUpload, orderBy, Page, phone, route, text, uuid } from '../http.ts';
import { audit, diff, notifyProfile } from '../lib/activity.ts';
import { decrypt, encrypt } from '../lib/crypto.ts';
import { sendCsv } from '../lib/csv.ts';
import { nameOf, placeOf, tr } from '../lib/i18n.ts';
import { freeEmail, invite, inviteAgain, inviteState, sendInvites } from '../lib/invites.ts';
import { getSettings } from '../lib/settings.ts';
import { slots } from './services.ts';

const tag = 'Providers';
const STATUSES = ['pending', 'approved', 'rejected', 'suspended', 'active', 'inactive'] as const;
type Status = (typeof STATUSES)[number];
export const CAN_WORK = ['approved', 'active'];
/** Which status changes make sense from each status. */
const NEXT: Record<Status, Status[]> = {
  pending: ['approved', 'rejected'], approved: ['active', 'inactive', 'suspended'], active: ['inactive', 'suspended'],
  inactive: ['active', 'suspended'], suspended: ['active', 'inactive'], rejected: ['approved', 'pending'],
};
const query = listQuery.extend({ status: csvList, serviceId: uuid.optional(), locationId: uuid.optional(), identity: z.string().optional(), /** `visit` also finds those who have not chosen yet. */ kind: z.enum(['visit', 'goods']).optional() });
const listSelect = `SELECT p.id, p.full_name, p.phone, p.email, p.photo_url, p.kind, p.monthly_salary, p.experience_years, p.status, p.rating_avg, p.rating_count, p.created_at, coalesce(i.status, 'not_submitted') identity_status, ${placeOf('p.location_id')} place,
  (SELECT count(*) FROM bookings b WHERE b.provider_id = p.id AND b.status = 'completed') completed_bookings,
  (SELECT coalesce(array_agg(${nameOf('service', 'ps.service_id')}), '{}') FROM provider_services ps WHERE ps.provider_id = p.id AND ps.status = 'approved') services`;
const from = 'FROM providers p LEFT JOIN provider_identity i ON i.provider_id = p.id';
function filters(q: z.infer<typeof query>) {
  return new Where().search(q.search, 'p.full_name', 'p.phone', 'p.email').when(q.status?.length, 'p.status = ANY(?)', q.status)
    .when(q.serviceId, 'EXISTS (SELECT 1 FROM provider_services ps WHERE ps.provider_id = p.id AND ps.service_id = ?)', q.serviceId)
    .when(q.locationId, '(EXISTS (SELECT 1 FROM locations l WHERE l.id = p.location_id AND l.path @> ARRAY[?::uuid]) OR EXISTS (SELECT 1 FROM provider_areas pa JOIN locations l ON l.id = ? WHERE pa.provider_id = p.id AND pa.location_id = ANY(l.path)))', q.locationId, q.locationId)
    .when(q.kind, `(p.kind IS NOT DISTINCT FROM 'goods') = ?`, q.kind === 'goods')
    .when(q.identity, `coalesce(i.status, 'not_submitted') = ?`, q.identity);
}
const sorts = { name: 'p.full_name', rating: 'p.rating_avg', createdAt: 'p.created_at', bookings: 'completed_bookings', experience: 'p.experience_years', status: 'p.status' };

export async function providerDetail(id: string, db?: Db, lang = 'en') {
  const p = await one(`SELECT p.*, ${placeOf('p.location_id')} place,
    jsonb_build_object('status', coalesce(i.status, 'not_submitted'), 'document_type', i.document_type, 'document_last4', i.document_last4, 'verified_at', i.verified_at) identity,
    CASE WHEN d.provider_id IS NOT NULL THEN jsonb_build_object('account_holder', d.account_holder, 'bank_name', d.bank_name, 'ifsc', d.ifsc, 'account_last4', d.account_last4, 'has_upi', d.upi_encrypted IS NOT NULL) END payment_details,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', ps.service_id, 'kind', service_kind(ps.service_id), 'name', ${nameOf('service', 'ps.service_id')}, 'status', ps.status, 'source', ps.source, 'on', category_live(s.category_id), 'group', ${tr('category', 'name', 'category_off(s.category_id)', '$2')})), '[]') FROM provider_services ps JOIN services s ON s.id = ps.service_id AND s.deleted_at IS NULL WHERE ps.provider_id = p.id) services,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'type', l.type, 'place', ${placeOf('l.id')}) ORDER BY l.name), '[]') FROM provider_areas pa JOIN locations l ON l.id = pa.location_id WHERE pa.provider_id = p.id) areas,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI')) ORDER BY a.weekday, a.start_time), '[]') FROM provider_availability a WHERE a.provider_id = p.id) availability,
    (SELECT jsonb_build_object('total', count(*), 'completed', count(*) FILTER (WHERE status = 'completed'), 'cancelled', count(*) FILTER (WHERE status = 'cancelled'), 'upcoming', count(*) FILTER (WHERE status IN ('provider_assigned','in_progress'))) FROM bookings b WHERE b.provider_id = p.id) stats
    ${from} LEFT JOIN provider_payment_details d ON d.provider_id = p.id WHERE p.id = $1`, [id, lang], db);
  if (!p) throw notFound('Provider');
  return { ...p, next_statuses: NEXT[p.status as Status] };
}
export async function setAreas(id: string, ids: string[], db: Db) {
  await db.query('DELETE FROM provider_areas WHERE provider_id = $1', [id]);
  await db.query('INSERT INTO provider_areas SELECT $1, id FROM unnest($2::uuid[]) id ON CONFLICT DO NOTHING', [id, ids]);
}
/** Older apps do not send `anyTime`. For them, no hours at all means any time, as their page says. */
export async function setAvailability(id: string, list: Row[] | undefined, anyTime: boolean | undefined, db: Db) {
  if (!list && anyTime === undefined) return;
  await update('providers', id, { anyTime: anyTime ?? !list!.length }, db);
  if (!list) return;
  await db.query('DELETE FROM provider_availability WHERE provider_id = $1', [id]);
  for (const a of list) await insert('provider_availability', { providerId: id, ...a }, db);
}

const body = z.object({
  fullName: text(100, 'Name'), phone, email, photoUrl: optUpload, bio: optText(1000), address: optText(300), locationId: uuid.nullish(), experienceYears: z.number().int().min(0).max(70).default(0), travelKm: z.number().int().min(5, 'Enter 5 to 200').max(200, 'Enter 5 to 200').optional(),
  serviceIds: z.array(uuid).max(200).optional(), areaIds: z.array(uuid).max(500).optional(), availability: slots.optional(), anyTime: z.boolean().optional(),
  /** Service work, paid per job, or deliveries, on a salary. */ kind: z.enum(['visit', 'goods']).optional(), monthlySalary: z.number('Enter an amount').min(0, 'Enter 0 or more').max(1_000_000).nullish(),
});
async function save(id: string | null, b: z.infer<typeof body>, db: Db) {
  const { serviceIds, areaIds, availability, anyTime, kind, ...data } = b;
  const row = { ...data, photoUrl: b.photoUrl ?? null, locationId: b.locationId ?? null };
  const p = id ? await update('providers', id, row, db) : await insert('providers', row, db);
  if (!p) throw notFound('Provider');
  if (kind) await officeKind(p.id, kind, db);
  if (serviceIds) await assignServices(p.id, serviceIds, db);
  if (areaIds) await setAreas(p.id, areaIds, db);
  await setAvailability(p.id, availability, anyTime, db);
  return p;
}
async function assignServices(id: string, ids: string[], db: Db) {
  await db.query('DELETE FROM provider_services WHERE provider_id = $1 AND service_id <> ALL($2::uuid[])', [id, ids]);
  await db.query(`INSERT INTO provider_services (provider_id, service_id, status, source) SELECT $1, id, 'approved', 'admin' FROM unnest($2::uuid[]) id ON CONFLICT (provider_id, service_id) DO NOTHING`, [id, ids]);
  await oneKind([id], db);
}

route('get', '/admin/providers', { tag, summary: 'List providers', auth: 'admin', perm: 'providers.view', query }, async ({ query: q }) => {
  const w = filters(q);
  const [data, total] = await Promise.all([rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 'p.created_at DESC, p.id')} ${limit(q)}`, w.values), one(`SELECT count(*) n ${from} ${w.sql}`, w.values)]);
  return new Page(data, q, total!.n);
});
route('get', '/admin/providers/counts', { tag, summary: 'Number of providers in each status', auth: 'admin', perm: 'providers.view', query: z.object({ kind: z.enum(['visit', 'goods']).optional() }) }, ({ query: q }) => one(`SELECT count(*) "all", ${STATUSES.map((s) => `count(*) FILTER (WHERE status = '${s}') ${s}`).join(', ')} FROM providers WHERE $1::text IS NULL OR (kind IS NOT DISTINCT FROM 'goods') = ($1 = 'goods')`, [q.kind ?? null]));
route('get', '/admin/providers/export', { tag, summary: 'Export filtered providers as CSV', auth: 'admin', perm: 'providers.view', query }, async ({ query: q, res, user }) => {
  const w = filters(q);
  const data = await rows(`${listSelect} ${from} ${w.sql} ${orderBy(q.sort, sorts, 'p.created_at DESC, p.id')}`, w.values);
  await audit(user, 'export', 'provider', null, `Exported ${data.length} providers`);
  sendCsv(res, 'providers', [['Name', 'full_name'], ['Phone', 'phone'], ['Email', 'email'], ['Place', 'place'], ['Services', 'services'], ['Experience (years)', 'experience_years'], ['Status', 'status'], ['Identity', 'identity_status'], ['Rating', 'rating_avg'], ['Reviews', 'rating_count'], ['Completed bookings', 'completed_bookings'], ['Registered', 'created_at']], data.map((r) => ({ ...r, services: r.services.join('; ') })));
});
route('post', '/admin/providers', { tag, summary: 'Add a provider', auth: 'admin', perm: 'providers.manage', body }, async ({ body: b, user }) => {
  const id = await tx(async (db) => {
    await freeEmail('provider', b.email, db);
    const p = await save(null, b, db);
    await audit(user, 'create', 'provider', p.id, `Added provider "${p.full_name}"`, undefined, db);
    await invite('provider', p, user, db);
    return p.id as string;
  });
  void sendInvites();
  return withInvite(id);
});
/** Only for the office: how the invitation of someone who cannot sign in yet is doing. */
const withInvite = async (id: string) => { const p = await providerDetail(id); return { ...p, invite: await inviteState('provider', p) }; };
route('post', '/admin/providers/:id/invite', { tag, summary: 'Email a provider a new link to choose their password', auth: 'admin', perm: 'providers.manage' }, async ({ params, user }) => { await inviteAgain('provider', params.id!, user); return withInvite(params.id!); });
route('get', '/admin/providers/:id', { tag, summary: 'Provider profile. Bank and identity numbers are masked.', auth: 'admin', perm: 'providers.view' }, ({ params }) => withInvite(params.id!));
route('put', '/admin/providers/:id', { tag, summary: 'Update a provider', auth: 'admin', perm: 'providers.manage', body }, async ({ params, body: b, user }) => {
  await tx(async (db) => {
  const before = await one('SELECT * FROM providers WHERE id = $1 FOR UPDATE', [params.id], db);
  const moved = b.email !== before?.email?.toLowerCase(); if (before && moved) await freeEmail('provider', b.email, db, before);
  const p = await save(params.id!, b, db);
  if (b.kind && before?.kind && before.kind !== b.kind) await notifyProfile('providers', p.id, { type: 'account', title: b.kind === 'goods' ? 'You now do deliveries' : 'You now do service work', body: 'Our office changed the kind of work you do.' }, db);
  if (moved) await invite('provider', p, user, db);
  await moveLogin('provider', before!, p, db, 'staff');
  await audit(user, 'update', 'provider', p.id, `Updated provider "${p.full_name}"`, diff(before!, p, ['full_name', 'phone', 'email', 'address', 'location_id', 'experience_years', 'kind', 'monthly_salary']), db);
  });
  void sendInvites();
  return withInvite(params.id!);
});
route('post', '/admin/providers/:id/status', { tag, summary: 'Approve, reject, suspend or change activity', auth: 'admin', perm: 'providers.approve', body: z.object({ status: z.enum(STATUSES), reason: optText(500) }).refine((b) => !['rejected', 'suspended'].includes(b.status) || b.reason, { path: ['reason'], message: 'Give a reason. The provider will see it.' }) }, ({ params, body: b, user, res }) => tx(async (db) => {
  const p = await one('SELECT * FROM providers WHERE id = $1 FOR UPDATE', [params.id], db);
  if (!p) throw notFound('Provider');
  if (!NEXT[p.status as Status].includes(b.status)) throw conflict(`A provider who is ${p.status} cannot be changed to ${b.status}`);
  if (b.status === 'approved' && (await getSettings()).requireIdentityForApproval && !(await one(`SELECT 1 FROM provider_identity WHERE provider_id = $1 AND status = 'verified'`, [p.id], db))) throw conflict('Verify this provider\'s identity before approving. You can change this rule in Settings');
  if (['suspended', 'inactive'].includes(b.status)) {
    const open = await one(`SELECT count(*) n FROM bookings WHERE provider_id = $1 AND status IN ('provider_assigned','in_progress')`, [p.id], db);
    if (open!.n) throw conflict(`This provider has ${open!.n} open booking${open!.n > 1 ? 's' : ''}. Reassign ${open!.n > 1 ? 'them' : 'it'} first`);
  }
  await update('providers', p.id, { status: b.status, statusReason: b.reason || null, approvedAt: b.status === 'approved' ? new Date() : undefined }, db);
  await notifyProfile('providers', p.id, { type: 'account', title: `Your account is now ${b.status}`, body: b.reason }, db);
  await audit(user, b.status, 'provider', p.id, `Changed "${p.full_name}" from ${p.status} to ${b.status}`, b.reason ? { reason: b.reason } : undefined, db);
  res.locals.ok = true;
  return providerDetail(p.id, db);
}));
route('put', '/admin/providers/:id/services', { tag, summary: 'Assign services to a provider', auth: 'admin', perm: 'providers.manage', body: z.object({ serviceIds: z.array(uuid).max(200) }) }, ({ params, body: b, user }) => tx(async (db) => {
  await assignServices(params.id!, b.serviceIds, db);
  const p = await providerDetail(params.id!, db);
  await audit(user, 'update', 'provider', params.id!, `Changed services assigned to "${(p as Row).full_name}"`, undefined, db);
  return p;
}));
route('patch', '/admin/providers/:id/services/:serviceId', { tag, summary: 'Approve or reject a service the provider asked to offer', auth: 'admin', perm: 'providers.approve', body: z.object({ status: z.enum(['approved', 'rejected']) }) }, async ({ params, body: b, user }) => {
  const r = await one('UPDATE provider_services SET status = $3 WHERE provider_id = $1 AND service_id = $2 RETURNING 1', [params.id, params.serviceId, b.status]);
  if (!r) throw notFound('Service request');
  const p = await providerDetail(params.id!);
  await audit(user, 'update', 'provider', params.id!, `${b.status === 'approved' ? 'Approved' : 'Rejected'} a service for "${(p as Row).full_name}"`);
  return p;
});

/* ---------- identity and bank details: encrypted at rest, masked by default ---------- */
export const identityBody = z.object({ documentType: z.enum(['aadhaar', 'pan', 'voter_id', 'driving_licence']), documentNumber: z.string().trim().toUpperCase().transform((s) => s.replace(/[\s-]/g, '')) }).superRefine((v, c) => {
  const ok = { aadhaar: /^\d{12}$/, pan: /^[A-Z]{5}\d{4}[A-Z]$/, voter_id: /^[A-Z]{3}\d{7}$/, driving_licence: /^[A-Z0-9]{10,17}$/ }[v.documentType];
  if (!ok.test(v.documentNumber)) c.addIssue({ code: 'custom', path: ['documentNumber'], message: 'That number does not match the document type' });
});
export const bankBody = z.object({
  accountHolder: text(100, 'Account holder'), bankName: text(100, 'Bank name'), ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code'),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Enter 9 to 18 digits'), upiId: z.union([z.literal(''), z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Enter a valid UPI ID')]).default(''),
});
export const saveIdentity = (id: string, b: z.infer<typeof identityBody>, db?: Db) => insert('provider_identity', { providerId: id, status: 'pending', documentType: b.documentType, documentEncrypted: encrypt(b.documentNumber), documentLast4: b.documentNumber.slice(-4) }, db,
  `ON CONFLICT (provider_id) DO UPDATE SET status = 'pending', document_type = excluded.document_type, document_encrypted = excluded.document_encrypted, document_last4 = excluded.document_last4, verified_by = NULL, verified_at = NULL, updated_at = now()`);
export const saveBank = (id: string, b: z.infer<typeof bankBody>, db?: Db) => insert('provider_payment_details', { providerId: id, accountHolder: b.accountHolder, bankName: b.bankName, ifsc: b.ifsc, accountEncrypted: encrypt(b.accountNumber), accountLast4: b.accountNumber.slice(-4), upiEncrypted: b.upiId ? encrypt(b.upiId) : null }, db,
  'ON CONFLICT (provider_id) DO UPDATE SET account_holder = excluded.account_holder, bank_name = excluded.bank_name, ifsc = excluded.ifsc, account_encrypted = excluded.account_encrypted, account_last4 = excluded.account_last4, upi_encrypted = excluded.upi_encrypted, updated_at = now()');
export const saveCustomerBank = (id: string, b: z.infer<typeof bankBody>, db?: Db) => insert('customer_payment_details', { customerId: id, accountHolder: b.accountHolder, bankName: b.bankName, ifsc: b.ifsc, accountEncrypted: encrypt(b.accountNumber), accountLast4: b.accountNumber.slice(-4), upiEncrypted: b.upiId ? encrypt(b.upiId) : null }, db,
  'ON CONFLICT (customer_id) DO UPDATE SET account_holder = excluded.account_holder, bank_name = excluded.bank_name, ifsc = excluded.ifsc, account_encrypted = excluded.account_encrypted, account_last4 = excluded.account_last4, upi_encrypted = excluded.upi_encrypted, updated_at = now()');
export const saveOwnerBank = (id: string, b: z.infer<typeof bankBody>, db?: Db) => insert('owner_payment_details', { ownerId: id, accountHolder: b.accountHolder, bankName: b.bankName, ifsc: b.ifsc, accountEncrypted: encrypt(b.accountNumber), accountLast4: b.accountNumber.slice(-4), upiEncrypted: b.upiId ? encrypt(b.upiId) : null }, db,
  'ON CONFLICT (owner_id) DO UPDATE SET account_holder = excluded.account_holder, bank_name = excluded.bank_name, ifsc = excluded.ifsc, account_encrypted = excluded.account_encrypted, account_last4 = excluded.account_last4, upi_encrypted = excluded.upi_encrypted, updated_at = now()');

route('put', '/admin/providers/:id/identity', { tag, summary: 'Record an identity document', auth: 'admin', perm: 'providers.sensitive', body: identityBody }, async ({ params, body: b, user }) => {
  await saveIdentity(params.id!, b);
  await audit(user, 'update', 'provider', params.id!, 'Recorded an identity document');
  return providerDetail(params.id!);
});
route('patch', '/admin/providers/:id/identity', { tag, summary: 'Mark identity verified or rejected', auth: 'admin', perm: 'providers.approve', body: z.object({ status: z.enum(['verified', 'rejected']) }) }, async ({ params, body: b, user }) => {
  const r = await one(`UPDATE provider_identity SET status = $2, verified_by = $3, verified_at = CASE WHEN $2 = 'verified' THEN now() END, updated_at = now() WHERE provider_id = $1 AND document_encrypted IS NOT NULL RETURNING 1`, [params.id, b.status, user.id]);
  if (!r) throw conflict('No identity document has been submitted yet');
  await notifyProfile('providers', params.id!, { type: 'account', title: b.status === 'verified' ? 'Your identity is verified' : 'Your identity document was not accepted' });
  await audit(user, 'update', 'provider', params.id!, `Marked identity as ${b.status}`);
  return providerDetail(params.id!);
});
route('put', '/admin/providers/:id/bank', { tag, summary: 'Record bank details', auth: 'admin', perm: 'providers.sensitive', body: bankBody }, async ({ params, body: b, user }) => {
  await saveBank(params.id!, b);
  await audit(user, 'update', 'provider', params.id!, 'Changed bank details');
  return providerDetail(params.id!);
});
route('post', '/admin/providers/:id/reveal', { tag, summary: 'Show full bank and identity numbers. Every use is recorded in the audit log.', auth: 'admin', perm: 'providers.sensitive', body: z.object({ what: z.enum(['identity', 'bank']) }) }, async ({ params, body: b, user, req, res }) => {
  const r = await one(b.what === 'bank' ? 'SELECT account_encrypted a, upi_encrypted u FROM provider_payment_details WHERE provider_id = $1' : 'SELECT document_encrypted a FROM provider_identity WHERE provider_id = $1', [params.id]);
  if (!r?.a) throw new AppError(404, 'not_found', 'Nothing has been recorded yet');
  await audit(user, 'reveal', 'provider', params.id!, `Viewed full ${b.what === 'bank' ? 'bank details' : 'identity number'}`, undefined, undefined, req.ip);
  res.locals.ok = true; res.set('Cache-Control', 'no-store');
  return b.what === 'bank' ? { accountNumber: decrypt(r.a), upiId: r.u ? decrypt(r.u) : null } : { documentNumber: decrypt(r.a) };
});
