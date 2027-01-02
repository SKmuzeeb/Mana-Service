// Sends withdrawals to bank accounts through Cashfree Payouts, when the office has switched that on and its keys are set. Without either, the office sends them by hand.
import { constants, publicEncrypt } from 'node:crypto';
import { config } from '../config.ts';
import { one, rows, tx, type Row } from '../db.ts';
import { AppError, conflict, notFound } from '../errors.ts';
import { logger } from '../logger.ts';
import { notifyTeam } from './activity.ts';
import { decrypt } from './crypto.ts';
import { getSettings } from './settings.ts';
import { askStallWithdrawal, askWithdrawal, closeWithdrawal, providerMoney, stallMoney } from './wallet.ts';

export const payoutsReady = () => !!(config.CASHFREE_PAYOUT_ID && config.CASHFREE_PAYOUT_SECRET);
const base = () => (config.CASHFREE_ENV === 'production' ? 'https://api.cashfree.com/payout' : 'https://sandbox.cashfree.com/payout');
/** Our address on the internet changes, so Cashfree knows us by this signature, which is good for five minutes. */
const signature = () => publicEncrypt({ key: config.CASHFREE_PAYOUT_KEY, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha1' }, Buffer.from(`${config.CASHFREE_PAYOUT_ID}.${Math.floor(Date.now() / 1000)}`)).toString('base64');
interface Transfer { transfer_id: string; transfer_amount?: number; status: string; status_code?: string; status_description?: string; transfer_utr?: string; code?: string; message?: string }
/** Silence may mean that the money is already on its way, so `status` 0 is never taken for a no. */
async function ask(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Transfer }> {
  try {
    const r = await fetch(base() + path, { method, signal: AbortSignal.timeout(20_000), body: body ? JSON.stringify(body) : undefined, headers: { 'x-client-id': config.CASHFREE_PAYOUT_ID, 'x-client-secret': config.CASHFREE_PAYOUT_SECRET, 'x-api-version': '2024-01-01', 'Content-Type': 'application/json', ...(config.CASHFREE_PAYOUT_KEY && { 'x-cf-signature': signature() }) } });
    const b = await r.json().catch(() => ({})) as Transfer;
    if (!r.ok) logger.warn({ status: r.status, code: b.code, reason: b.message?.slice(0, 200) }, 'Cashfree Payouts did not accept a request');
    return { status: r.status, body: b };
  } catch (e) { logger.warn({ reason: (e as Error).name }, 'Cashfree Payouts did not answer'); return { status: 0, body: {} as Transfer }; }
}

/** Takes one waiting withdrawal and sends it. It is marked first and sent second: if we stop in between, the same number is asked about, so nobody is paid twice. */
async function sendNext(limit: number, auto: boolean): Promise<boolean> {
  const w = await tx(async (db) => {
    const x = await one(`SELECT * FROM withdrawals WHERE status = 'requested' AND payout_state IS NULL AND (payout_approved OR $2 AND amount <= $1) ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED`, [limit, auto], db);
    return x && one(`UPDATE withdrawals SET payout_state = 'sending', payout_tries = payout_tries + 1, payout_id = 'W' || replace(id::text, '-', '') || '_' || (payout_tries + 1), payout_problem = '', payout_checked_at = now() WHERE id = $1 RETURNING *`, [x.id], db);
  });
  if (!w) return false;
  await send(w);
  return true;
}
async function send(w: Row) {
  const d = await one(w.provider_id ? 'SELECT * FROM provider_payment_details WHERE provider_id = $1' : w.stall_id ? 'SELECT d.* FROM owner_payment_details d JOIN stalls s ON s.owner_id = d.owner_id WHERE s.id = $1' : 'SELECT * FROM customer_payment_details WHERE customer_id = $1', [w.provider_id ?? w.stall_id ?? w.customer_id]);
  const name = d?.account_holder.replace(/[^A-Za-z ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!d) return failed(w, 'There is no bank account');
  if (!name) return failed(w, 'The name on the account has to be in English letters');
  const r = await ask('POST', '/transfers', { transfer_id: w.payout_id, transfer_amount: Number(w.amount), transfer_mode: 'banktransfer', transfer_remarks: 'Shaan withdrawal', beneficiary_details: { beneficiary_name: name, beneficiary_instrument_details: { bank_account_number: decrypt(d.account_encrypted), bank_ifsc: d.ifsc } } });
  if (r.status >= 200 && r.status < 300 && r.body.status_code !== 'DUPLICATE_TRANSFER') return apply(w, r.body);
  if (r.status >= 400 && r.status < 500 && ![408, 409, 429].includes(r.status)) return failed(w, r.body.message || 'Cashfree refused it');
}
async function apply(w: Row, t: Transfer) {
  if (['FAILED', 'REJECTED', 'MANUALLY_REJECTED', 'REVERSED'].includes(t.status)) return failed(w, t.status_description || t.status_code || 'The bank did not take it');
  if (t.status !== 'SUCCESS' || t.status_code === 'SENT_TO_BENEFICIARY') return;
  if (t.transfer_amount != null && Number(t.transfer_amount) !== Number(w.amount)) { logger.error({ withdrawal: w.id }, 'A Cashfree payout does not match ours'); return; }
  await tx(async (db) => {
    const now = await one(`SELECT 1 FROM withdrawals WHERE id = $1 AND payout_id = $2 AND payout_state = 'sending' AND status = 'requested' FOR UPDATE`, [w.id, w.payout_id], db);
    if (now) await closeWithdrawal(db, w.id, 'paid', { id: null, payout: true }, { reference: t.transfer_utr || w.payout_id });
  });
}
const failed = (w: Row, why: string) => tx(async (db) => {
  const x = await one(`UPDATE withdrawals SET payout_state = 'failed', payout_approved = false, payout_problem = $3 WHERE id = $1 AND payout_id = $2 AND payout_state = 'sending' AND status = 'requested' RETURNING amount, sent_to`, [w.id, w.payout_id, why.slice(0, 200)], db);
  if (x) await notifyTeam('wallet.manage', { type: 'wallet', title: `₹${x.amount} could not be sent to ${x.sent_to}`, body: `${why}. Try again, or send it by hand.`, link: '/wallet' }, db);
});
/** Transfers that are on their way are asked about until the bank has answered. */
async function look() {
  for (const w of await rows(`UPDATE withdrawals SET payout_checked_at = now() WHERE id IN (SELECT id FROM withdrawals WHERE payout_state = 'sending' AND status = 'requested' AND payout_checked_at < now() - interval '1 minute' ORDER BY payout_checked_at LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING *`)) {
    const r = await ask('GET', `/transfers?transfer_id=${encodeURIComponent(w.payout_id)}`);
    if (r.status === 200) await apply(w, r.body); else if (r.status === 404) await send(w); // our first request never arrived; the same number cannot be paid twice
  }
  // A bank can still send money back some days later. The office then decides with the person.
  for (const w of await rows(`UPDATE withdrawals SET payout_checked_at = now() WHERE id IN (SELECT id FROM withdrawals WHERE payout_state = 'sending' AND status = 'paid' AND decided_at > now() - interval '5 days' AND payout_checked_at < now() - interval '12 hours' LIMIT 20 FOR UPDATE SKIP LOCKED) RETURNING *`)) {
    const r = await ask('GET', `/transfers?transfer_id=${encodeURIComponent(w.payout_id)}`);
    if (r.status !== 200 || r.body.status !== 'REVERSED') continue;
    await rows(`UPDATE withdrawals SET payout_state = 'failed', payout_problem = 'The bank sent the money back' WHERE id = $1`, [w.id]);
    await notifyTeam('wallet.manage', { type: 'wallet', title: `The bank sent back ₹${w.amount}`, body: `It was for ${w.sent_to}. Ask them for the right account, and add the money to their wallet again.`, link: '/wallet' });
  }
}
/** Everyone whose money is ready gets it without asking, at most once a day. People without a bank account or with too little are left alone. */
async function askForAll() {
  const { minWithdrawal } = await getSettings(), none = (col: string, id: string) => `NOT EXISTS (SELECT 1 FROM withdrawals w WHERE w.${col} = ${id} AND (w.status = 'requested' OR w.created_at >= date_trunc('day', now())))`;
  const quiet = (e: unknown) => { if (!(e instanceof AppError)) throw e; };
  for (const { id } of await rows(`SELECT p.id FROM providers p JOIN provider_payment_details d ON d.provider_id = p.id WHERE p.kind IS DISTINCT FROM 'goods' AND p.status IN ('approved','active','inactive') AND ${none('provider_id', 'p.id')} AND (SELECT coalesce(sum(amount), 0) FROM wallet_entries e WHERE e.provider_id = p.id) >= $1 LIMIT 200`, [minWithdrawal]))
    await tx(async (db) => { const { available } = await providerMoney(db, id); if (available >= minWithdrawal) await askWithdrawal(db, id, available, true); }).catch(quiet);
  for (const { id, owner_id } of await rows(`SELECT s.id, s.owner_id FROM stalls s JOIN owner_payment_details d ON d.owner_id = s.owner_id WHERE s.deleted_at IS NULL AND ${none('stall_id', 's.id')} AND stall_owed(s.id) >= $1 LIMIT 200`, [minWithdrawal]))
    await tx(async (db) => { const { available } = await stallMoney(db, id); if (available >= minWithdrawal) await askStallWithdrawal(db, id, owner_id, available, true); }).catch(quiet);
}
/** Runs every minute. */
export async function runPayouts() {
  if (!payoutsReady()) return;
  await look(); // also when it was switched off meanwhile
  const { autoPayouts, autoPayoutLimit } = await getSettings();
  if (autoPayouts) await askForAll();
  for (let n = 0; n < 20 && (await sendNext(autoPayoutLimit, autoPayouts)); n++);
}
/** Someone in the office sends one withdrawal online: one above the limit, or once more after it failed. */
export const approvePayout = (id: string) => tx(async (db) => {
  if (!payoutsReady()) throw conflict('Cashfree Payouts is not set up here');
  const w = await one('SELECT status, payout_state FROM withdrawals WHERE id = $1 FOR UPDATE', [id], db);
  if (!w) throw notFound('Withdrawal');
  if (w.status !== 'requested') throw conflict(`This withdrawal is already ${w.status}`);
  if (w.payout_state === 'sending') throw conflict('This money is already on its way to the bank');
  return one(`UPDATE withdrawals SET payout_state = NULL, payout_approved = true, payout_problem = '' WHERE id = $1 RETURNING *`, [id], db);
});
