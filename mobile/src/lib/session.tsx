import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking } from 'react-native';
import { report } from './report';
import { api, ApiError, audience, loadTokens, setTokens, whenSignedOut, type Tokens } from './api';
import { about, askNotifications, isProvider, kept, onPhone, phone } from './phone';
import type { Customer, Provider } from './types';

type Me = Customer & Partial<Omit<Provider, keyof Customer>>;
type Proof = { credential: string } | { pass: string; secret: string };
export interface Newcomer { proof: Proof; name: string; email: string }
interface Session {
  /** `undefined` until the phone has looked for a saved sign-in. */
  user: Me | null | undefined; setUser: (u: Me) => void;
  signIn: (login: string, password: string) => Promise<void>; signUp: (body: object) => Promise<void>; signOut: () => Promise<void>;
  newcomer: Newcomer | null; dropNewcomer: () => void; join: (body: object) => Promise<void>; googleError: string; googleBusy: boolean; google: (clientId: string) => Promise<void>;
}
const Ctx = createContext<Session>(null!);
export const useSession = () => use(Ctx);
const me = () => api.get<Me>(`/${audience}/me`);

export function SessionProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient(), [user, set] = useState<Me | null | undefined>(undefined), [newcomer, setNewcomer] = useState<Newcomer | null>(null), [googleError, setGoogleError] = useState(''), [googleBusy, setBusy] = useState(false);
  const setUser = useCallback((u: Me) => { set(u); void phone.keepSecret('me', JSON.stringify(u)); }, []);
  const clear = useCallback(() => { set(null); void phone.keepSecret('me', null); phone.stopRinging(null); cache.removeQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('/public') && q.queryKey[0] !== 'i18n' }); }, [cache]);
  const enter = useCallback(async (t: Tokens) => { await setTokens(t); setUser(await me()); setNewcomer(null); setGoogleError(''); }, [setUser]);

  useEffect(() => {
    whenSignedOut(clear);
    void (async () => {
      if (!(await loadTokens())) { set(null); return; }
      // The last known profile opens the app at once, also without internet.
      const last = await phone.readSecret('me');
      if (last) set(JSON.parse(last) as Me);
      for (let n = 0; ; n++) {
        try { setUser(await me()); return; } catch (e) {
          if (e instanceof ApiError && e.status === 401) { clear(); return; }
          if (!last && n >= 2) { set(null); return; }
          await new Promise<void>((ok) => setTimeout(() => ok(), 3000 * (n + 1)));
          if (last && n >= 5) return;
        }
      }
    })();
  }, [clear, setUser]);

  // Where the server can reach this phone, for as long as they are signed in.
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let sent = '';
    const tell = () => { phone.state().then((s) => { if (s.token && s.token !== sent) { const t = s.token; api.put(`/${audience}/me/device`, { token: t }).then(() => { sent = t; }, () => {}); } }, () => {}); };
    tell();
    if (!kept.asked) { kept.asked = '1'; phone.keep('asked', '1'); void askNotifications().then(tell); }
    return onPhone((w) => { if (w === 'phone') tell(); else void cache.invalidateQueries(); });
  }, [id, cache]);

  const withGoogle = useCallback(async (proof: Proof) => {
    setBusy(true); setGoogleError('');
    try {
      const r = await api.post<Tokens & { needsPhone?: boolean; name: string; email: string }>('/auth/mobile/google', { type: audience, proof, language: kept.lang ?? 'en' });
      if (r.needsPhone) setNewcomer({ proof, name: r.name, email: r.email }); else await enter(r);
    } catch (e) { setGoogleError((e as Error).message); } finally { setBusy(false); }
  }, [enter]);

  // Back from the browser after signing in with Google.
  useEffect(() => {
    let done = '';
    const take = async (url: string | null | undefined) => {
      const pass = url?.startsWith(`${about.applicationId}://signin`) ? /[?&]google=([\w.-]+)/.exec(url)?.[1] : undefined;
      if (!pass || pass === done) return;
      done = pass;
      const secret = await phone.googleSecret();
      if (!secret) return; // an old link, or not asked for by this app
      await withGoogle({ pass, secret });
    };
    void Linking.getInitialURL().then(take);
    const s = Linking.addEventListener('url', (e) => void take(e.url));
    return () => s.remove();
  }, [withGoogle]);

  const value = useMemo<Session>(() => ({
    user, setUser, newcomer, googleError, googleBusy, dropNewcomer: () => setNewcomer(null),
    signIn: async (login, password) => enter(await api.post<Tokens>('/auth/mobile/login', { type: audience, login: login.trim(), password })),
    signUp: async (body) => enter(await api.post<Tokens>(`/auth/register/${audience}`, body)),
    join: async (body) => enter(await api.post<Tokens>('/auth/mobile/google/join', { type: audience, proof: newcomer!.proof, ...body })),
    google: async (clientId) => {
      setGoogleError('');
      const got = await phone.googleSheet(clientId), credential = got?.startsWith('!') ? null : got;
      if (got && !credential) report(new Error(`Google's window did not open: ${got.slice(1, 200)}`), 'sign-in');
      if (credential === 'cancelled') return;
      if (credential) await withGoogle({ credential }); else if (!(await phone.googleSignIn())) setGoogleError('Google sign-in did not work. Please try again.');
    },
    signOut: async () => { const refreshToken = await phone.readSecret('refresh'); await api.post('/auth/logout', { refreshToken }).catch(() => {}); await setTokens(null); clear(); },
  }), [user, newcomer, googleError, googleBusy, enter, withGoogle, setUser, clear]);
  return <Ctx value={value}>{children}</Ctx>;
}
export const useMe = () => useSession().user as Customer;
export const providerApp = isProvider;
