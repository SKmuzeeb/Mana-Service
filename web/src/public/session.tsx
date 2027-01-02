import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, refresh, setAuthPath, setToken, whenSignedOut } from '@/lib/api';

export type Audience = 'customer' | 'provider' | 'owner';
const AUTH = { customer: '/auth/site', provider: '/auth/partner', owner: '/auth/stall' };
/** Only says that a session may exist, so visitors who never signed in do not trigger a failing request. The session itself is an httpOnly cookie. */
const hint = (a: Audience) => `mana-signed-in-${a}`;
export interface Person { id: string; fullName: string; phone: string | null; email: string | null; hasPassword?: boolean }
export interface SignUp { /** Providers only. */ kind?: 'visit' | 'goods' | null; fullName: string; phone: string; email: string; password: string; locationId?: string | null; language: string; experienceYears?: number; /** Of the friend who invited this customer. */ inviteCode?: string | null }
/** What Google gave us: its token, or the pass an Android app got back from the phone's browser. */
export type Proof = { credential: string } | { pass: string; secret: string };
export interface Newcomer { needsPhone: true; name: string; email: string }
interface Session<Me> { audience: Audience; user: Me | null; ready: boolean; /** With the email address or the mobile number. */ signIn: (login: string, password: string) => Promise<void>; signUp: (s: SignUp) => Promise<void>; google: (proof: Proof, language: string) => Promise<Newcomer | null>; joinWithGoogle: (proof: Proof, s: Omit<SignUp, 'password' | 'email'>) => Promise<void>; authPath: string; signOut: () => Promise<void>; setUser: (u: Me) => void }
const Ctx = createContext<Session<any>>(null!);

export function SessionProvider({ audience, children }: { audience: Audience; children: ReactNode }) {
  const cache = useQueryClient(), path = AUTH[audience], HINT = hint(audience);
  const [user, setUser] = useState<Person | null>(null);
  const [ready, setReady] = useState(() => { setAuthPath(path); return !localStorage.getItem(HINT); });
  const clear = useCallback(() => { localStorage.removeItem(HINT); setToken(null); setUser(null); cache.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(`/${audience}`) }); }, [cache, audience]);
  const load = useCallback(async () => { const me = await api.get<Person>(`/${audience}/me`); localStorage.setItem(HINT, '1'); setUser(me); }, [audience]);
  const start = useCallback(async (accessToken: string) => { setToken(accessToken); await load(); }, [load]);
  useEffect(() => {
    whenSignedOut(clear);
    if (!localStorage.getItem(HINT)) return;
    let gone = false;
    // Only our server can say that someone is signed out. Until it answers, keep asking.
    (async () => {
      while (!gone) {
        try { if (await refresh()) await load(); else clear(); break; } catch (e) {
          if (e instanceof ApiError && e.status >= 400 && e.status < 500) break;
          await new Promise((ok) => setTimeout(ok, 5000));
        }
      }
      if (!gone) setReady(true);
    })();
    return () => { gone = true; };
  }, [clear, load]);
  const value = useMemo<Session<Person>>(() => ({
    audience, user, ready, setUser,
    signIn: async (login, password) => start((await api.post(`${path}/login`, { login: login.trim(), password })).accessToken),
    signUp: async (s) => start((await api.post(`${path}/register`, s)).accessToken),
    authPath: path,
    google: async (proof, language) => { const r = await api.post<Newcomer | { accessToken: string }>(`${path}/google`, { proof, language }); if ('needsPhone' in r) return r; await start(r.accessToken); return null; },
    joinWithGoogle: async (proof, s) => start((await api.post(`${path}/google/join`, { proof, ...s })).accessToken),
    signOut: async () => { await api.post(`${path}/logout`).catch(() => {}); clear(); },
  }), [audience, path, user, ready, start, clear]);
  return <Ctx value={value}>{children}</Ctx>;
}
/** The few pages for shop owners on the customer website. Owners sign in only in their app, so a customer who is signed in here stays that. */
export const OwnerPages = ({ children }: { children: ReactNode }) => <Ctx value={useMemo(() => ({ audience: 'owner', user: null, ready: true, signIn: async () => {} }) as unknown as Session<Person>, [])}>{children}</Ctx>;
export const useSession = <Me extends Person = Person>() => use(Ctx) as Session<Me>;
/** Only paths on this site are followed after sign-in. */
export const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : '/');
