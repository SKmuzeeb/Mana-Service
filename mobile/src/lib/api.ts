import { isOwner, isProvider, origin, phone } from './phone';

const BASE = `${origin}/api/v1`, OFFLINE = 'Cannot reach the server. Check your connection and try again.';
export const audience = isOwner ? 'owner' : isProvider ? 'provider' : 'customer';
let token: string | null = null, refreshToken: string | null = null, lang = 'en', onSignedOut = () => {};
export const setApiLang = (l: string) => { lang = l; };
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };
export interface Tokens { accessToken: string; refreshToken: string }
export async function setTokens(t: Tokens | null) {
  token = t?.accessToken ?? null; refreshToken = t?.refreshToken ?? null;
  await phone.keepSecret('refresh', refreshToken);
}
/** True when somebody was signed in on this phone. */
export const loadTokens = async () => !!(refreshToken = await phone.readSecret('refresh'));

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}
export interface Paged<T> { data: T[]; meta: { page: number; pageSize: number; total: number } }

const letters = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
/** Our host now and then passes on an empty "200" in place of the answer. The same request goes out again under the same number, and the server repeats its answer instead of doing the work twice. */
async function ask(method: string, path: string, body?: unknown) {
  const id = letters() + letters() + letters();
  for (let n = 0; ; n++) {
    const r = await once(id, method, path, body);
    if (r.status !== 200 || (await whole(r))) return r;
    if (n === 3) throw new ApiError(0, OFFLINE);
    await new Promise<void>((ok) => setTimeout(() => ok(), 300 * (n + 1)));
  }
}
/** Whether the answer arrived. The host does not always say that it is empty, so the text itself is looked at. */
async function whole(r: Response) {
  if (r.headers.get('content-length') === '0') return false;
  try { return (JSON.parse(await r.clone().text()) as unknown) != null; } catch { return false; }
}
async function once(id: string, method: string, path: string, body?: unknown) {
  const file = body instanceof FormData, stop = new AbortController(), late = setTimeout(() => stop.abort(), file ? 90_000 : 25_000);
  try {
    return await fetch(BASE + path, { method, signal: stop.signal, body: body === undefined ? undefined : file ? body : JSON.stringify(body), headers: { Accept: 'application/json', 'X-Language': lang, 'X-Try': id, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined || file ? {} : { 'Content-Type': 'application/json' }) } });
  } catch { throw new ApiError(0, OFFLINE); } finally { clearTimeout(late); }
}
let renewing: Promise<boolean> | null = null;
export const refresh = () => renewing ??= renew().finally(() => { renewing = null; });
/** False only when the server says that the session is over, so a bad connection never signs anyone out. */
async function renew(): Promise<boolean> {
  for (let n = 0; ; n++) {
    const r = await ask('POST', '/auth/refresh', { refreshToken }).catch(() => null);
    if (r?.ok) { await setTokens((await r.json()).data); return true; }
    if (r && r.status < 500 && r.status !== 429 && r.status !== 408) { await setTokens(null); return false; }
    if (n === 3) throw new ApiError(r?.status ?? 0, OFFLINE);
    await new Promise<void>((ok) => setTimeout(() => ok(), 1000 * (n + 1)));
  }
}
async function send(method: string, path: string, body?: unknown, retry = true): Promise<any> {
  if (!token && refreshToken && !path.startsWith('/auth/') && !path.startsWith('/public/') && !(await refresh())) { onSignedOut(); throw new ApiError(401, 'Please sign in again'); }
  const r = await ask(method, path, body);
  if (r.status === 401 && retry && refreshToken && !path.startsWith('/auth/')) {
    if (await refresh()) return send(method, path, body, false);
    onSignedOut();
  }
  if (r.status === 204) return { data: undefined };
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(r.status, j?.error?.message ?? 'The server is not responding. Please try again shortly.', j?.error?.fields);
  if (!j) throw new ApiError(0, OFFLINE);
  return j;
}
export const api = {
  get: async <T = any>(p: string) => (await send('GET', p)).data as T,
  page: async <T = any>(p: string) => (await send('GET', p)) as Paged<T>,
  post: async <T = any>(p: string, b?: unknown) => (await send('POST', p, b ?? {})).data as T,
  put: async <T = any>(p: string, b?: unknown) => (await send('PUT', p, b ?? {})).data as T,
  del: async (p: string) => { await send('DELETE', p); },
  patch: async <T = any>(p: string, b?: unknown) => (await send('PATCH', p, b ?? {})).data as T,
};
/** Sends a photo of the phone and gives its address on our server. */
export const sendFile = (path: string, uri: string) => { const f = new FormData(); f.append('file', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob); return api.post<{ url: string }>(path, f); };
export const upload = (uri: string) => sendFile(`/${audience}/uploads`, uri);
export const qs = (o: Record<string, unknown>) => {
  const s = Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
  return s ? `?${s}` : '';
};
/** Pictures come with a path on our server. */
export const pic = (u?: string | null) => (!u ? null : u.startsWith('http') ? u : origin + u);
