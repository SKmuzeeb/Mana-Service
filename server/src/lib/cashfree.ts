// Cashfree Payments over its REST API. The secret key goes only into the request header and the webhook check; it is never logged or returned.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

export const cashfreeOn = () => !!(config.CASHFREE_APP_ID && config.CASHFREE_SECRET_KEY);
const base = () => (config.CASHFREE_ENV === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg');
export interface CashfreeOrder { order_id: string; order_amount: number; order_currency: string; order_status: 'ACTIVE' | 'PAID' | 'EXPIRED' | 'TERMINATED' | 'TERMINATION_REQUESTED'; payment_session_id: string }
export interface CashfreePayment { cf_payment_id: string | number; payment_amount: number; payment_currency: string; payment_status: string }

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const down = () => new AppError(502, 'payment_unavailable', 'Online payment is not working right now. Please try again in a few minutes.');
  const r = await fetch(base() + path, {
    method, signal: AbortSignal.timeout(15_000), body: body ? JSON.stringify(body) : undefined,
    headers: { 'x-client-id': config.CASHFREE_APP_ID, 'x-client-secret': config.CASHFREE_SECRET_KEY, 'x-api-version': '2025-01-01', 'Content-Type': 'application/json' },
  }).catch((e) => { logger.error({ reason: (e as Error).name }, 'Cashfree did not answer'); throw down(); });
  if (!r.ok) {
    const why = await r.json().catch(() => ({})) as { code?: string; message?: string };
    logger.error({ status: r.status, code: why.code, reason: why.message?.slice(0, 200) }, 'Cashfree refused a request');
    throw down();
  }
  return await r.json() as T;
}
export const createOrder = (o: { id: string; amount: number; note: string; customer: { id: string; name: string; phone: string }; returnUrl?: string; notifyUrl?: string }) => call<CashfreeOrder>('POST', '/orders', {
  order_id: o.id, order_amount: o.amount, order_currency: 'INR', order_note: o.note,
  customer_details: { customer_id: o.customer.id, customer_name: o.customer.name.replace(/[^\p{L}\p{M} .]/gu, ' ').trim().slice(0, 100) || 'Customer', customer_phone: o.customer.phone },
  order_expiry_time: new Date(Date.now() + 25 * 60_000).toISOString(),
  order_meta: { return_url: o.returnUrl, notify_url: o.notifyUrl },
});
export const getOrder = (id: string) => call<CashfreeOrder>('GET', `/orders/${encodeURIComponent(id)}`);
export const getPayments = (id: string) => call<CashfreePayment[]>('GET', `/orders/${encodeURIComponent(id)}/payments`);

/** x-webhook-signature is base64(HMAC-SHA256(timestamp + raw body, secret key)). */
export function signatureValid(timestamp: string, raw: string, signature: string) {
  const a = Buffer.from(createHmac('sha256', config.CASHFREE_SECRET_KEY).update(timestamp + raw).digest('base64')), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
