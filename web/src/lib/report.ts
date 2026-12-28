// When a page breaks, our office is told. Only the fault and the page are sent, never what somebody typed.
import { ApiError } from './api';

export type Place = 'admin' | 'customer_site' | 'provider_site';
/** No connection, an old page after an update, and other people's browser extensions are not faults of ours. */
const NOT_OURS = /^Script error|ResizeObserver|Failed to fetch|Load failed|NetworkError|dynamically imported module|Importing a module script|-extension:\/\//i;
let source: Place = 'customer_site', sent: string[] = [];
export function report(e: unknown) {
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'Unknown error');
  if (e instanceof ApiError || err.name === 'AbortError' || NOT_OURS.test(`${err.message}\n${err.stack ?? ''}`) || sent.length >= 5 || sent.includes(err.message)) return;
  sent = [...sent, err.message];
  fetch('/api/v1/public/problems', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source, message: err.message || err.name, detail: err.stack ?? '', place: location.pathname }) }).catch(() => {});
}
export function watch(place: Place) {
  source = place;
  addEventListener('error', (e) => { if (e.error) report(e.error); });
  addEventListener('unhandledrejection', (e) => { if (e.reason instanceof Error) report(e.reason); });
}
