// When the app breaks, our office is told. Only the fault is sent, never what somebody typed.
import { ApiError } from './api';
import { about, isProvider, origin } from './phone';

const sent: string[] = [];
export function report(e: unknown, place = '') {
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'Unknown error');
  if (__DEV__ || e instanceof ApiError || sent.length >= 5 || sent.includes(err.message)) return;
  sent.push(err.message);
  fetch(`${origin}/api/v1/public/problems`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source: isProvider ? 'provider_app' : 'customer_app', message: err.message || err.name, detail: err.stack ?? '', place, version: `${about.version} (${about.build})` }) }).catch(() => {});
}
interface Handler { (e: unknown, fatal?: boolean): void }
/** Faults outside a page, for example in a timer. Android then closes the app, so the report gets a moment to leave first. */
export function watch() {
  const all = (globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => Handler; setGlobalHandler: (h: Handler) => void } }).ErrorUtils;
  if (!all || __DEV__) return;
  const before = all.getGlobalHandler();
  all.setGlobalHandler((e, fatal) => { report(e, fatal ? 'fatal' : ''); if (fatal) setTimeout(() => before(e, fatal), 1500); else before(e, fatal); });
}
