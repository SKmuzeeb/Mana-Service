const BASE = '/api/v1';
let token: string | null = null;
let authPath = '/auth';
/** The customer site signs in through its own endpoints and cookie. */
export const setAuthPath = (p: string) => { authPath = p; };
let onSignedOut = () => {};
/** Our Android app then writes the sign-in to the phone's storage, so that it survives a sudden power-off. */
const keep = () => (window as unknown as { sevaApp?: { postMessage: (m: string) => void } }).sevaApp?.postMessage('{"type":"keep"}');
export const setToken = (t: string | null) => { token = t; keep(); };
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

export class ApiError extends Error {
  status: number; code: string; fields: Record<string, string>;
  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) { super(message); this.status = status; this.code = code; this.fields = fields; }
}
export interface Paged<T> { data: T[]; meta: { page: number; pageSize: number; total: number } }

/** Our host now and then passes on an empty "200" in place of the answer. The same request goes out again under the same number, and the server repeats its answer instead of doing the work twice. */
async function ask(url: string, o: RequestInit): Promise<Response> {
  const headers = { ...(o.headers as Record<string, string>), 'X-Try': [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('') };
  for (let n = 0; ; n++) {
    const r = await fetch(url, { ...o, headers });
    if (r.status !== 200 || (await whole(r))) return r;
    if (n === 3) throw new TypeError('The answer was lost');
    await new Promise((ok) => setTimeout(ok, 300 * (n + 1)));
  }
}
/** Whether the answer arrived. The host does not always say that it is empty, so the text itself is looked at. Files are not. */
async function whole(r: Response) {
  if (r.headers.get('content-length') === '0') return false;
  if (r.headers.get('content-disposition') || (r.headers.get('content-type') && !r.headers.get('content-type')!.includes('json'))) return true;
  try { return JSON.parse(await r.clone().text()) != null; } catch { return false; }
}
let refreshing: Promise<boolean> | null = null;
/** The refresh token is an httpOnly cookie, so scripts never see it. The access token lives only in memory. */
export function refresh() {
  refreshing ??= renew().finally(() => { refreshing = null; });
  return refreshing;
}
/** False only when the server says the session is over. While it is restarting or out of reach we try again, so nobody is signed out by that. */
async function renew(): Promise<boolean> {
  for (let n = 0; ; n++) {
    const r = await ask(`${BASE}${authPath}/refresh`, { method: 'POST', credentials: 'same-origin' }).catch(() => null);
    if (r?.ok) { setToken((await r.json()).data.accessToken); return true; }
    if (r && r.status < 500 && r.status !== 429) { token = null; return false; }
    if (n === 4) throw new ApiError(r?.status ?? 0, 'offline', 'Cannot reach the server. Check your connection and try again.');
    await new Promise((ok) => setTimeout(ok, 1000 * (n + 1)));
  }
}
async function send(method: string, path: string, body?: unknown, retry = true): Promise<Response> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await ask(BASE + path, {
      method, credentials: 'same-origin', body: body === undefined ? undefined : form ? body : JSON.stringify(body),
      headers: { 'X-Language': document.documentElement.lang || 'en', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch { throw new ApiError(0, 'offline', 'Cannot reach the server. Check your connection and try again.'); }
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refresh()) return send(method, path, body, false);
    onSignedOut();
  }
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error;
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? 'The server is not responding. Please try again shortly.', e?.fields);
  }
  return res;
}
const data = async <T>(r: Response) => (r.status === 204 ? undefined : (await r.json()).data) as T;
export const api = {
  get: async <T = any>(p: string) => data<T>(await send('GET', p)),
  page: async <T = any>(p: string) => (await (await send('GET', p)).json()) as Paged<T>,
  post: async <T = any>(p: string, b?: unknown) => data<T>(await send('POST', p, b)),
  put: async <T = any>(p: string, b?: unknown) => data<T>(await send('PUT', p, b)),
  patch: async <T = any>(p: string, b?: unknown) => data<T>(await send('PATCH', p, b)),
  del: async <T = any>(p: string) => data<T>(await send('DELETE', p)),
  async download(p: string) {
    const r = await send('GET', p);
    const name = /filename="?([^"]+)"?/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'export.csv';
    const url = URL.createObjectURL(await r.blob());
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
};
export const qs = (o: Record<string, unknown>) => {
  const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString();
  return s ? `?${s}` : '';
};
