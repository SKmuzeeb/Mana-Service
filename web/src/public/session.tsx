import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, refresh, setAuthPath, setToken, whenSignedOut } from '@/lib/api';

export type Audience = 'customer' | 'provider';
const AUTH = { customer: '/auth/site', provider: '/auth/partner' };
/** Only says that a session may exist, so visitors who never signed in do not trigger a failing request. The session itself is an httpOnly cookie. */
const HINT = 'mana-signed-in';
export interface Person { id: string; fullName: string; phone: string }
export interface SignUp { fullName: string; phone: string; email: string; password: string; code: string; locationId?: string | null; language: string; experienceYears?: number }
interface Session<Me> { audience: Audience; user: Me | null; ready: boolean; signIn: (phone: string, password: string) => Promise<void>; signUp: (s: SignUp) => Promise<void>; signOut: () => Promise<void>; setUser: (u: Me) => void }
const Ctx = createContext<Session<any>>(null!);

export function SessionProvider({ audience, children }: { audience: Audience; children: ReactNode }) {
  const cache = useQueryClient(), path = AUTH[audience];
  const [user, setUser] = useState<Person | null>(null);
  const [ready, setReady] = useState(() => { setAuthPath(path); return !localStorage.getItem(HINT); });
  const clear = useCallback(() => { localStorage.removeItem(HINT); setToken(null); setUser(null); cache.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(`/${audience}`) }); }, [cache, audience]);
  const load = useCallback(async () => { const me = await api.get<Person>(`/${audience}/me`); localStorage.setItem(HINT, '1'); setUser(me); }, [audience]);
  const start = useCallback(async (accessToken: string) => { setToken(accessToken); await load(); }, [load]);
  useEffect(() => {
    whenSignedOut(clear);
    if (!localStorage.getItem(HINT)) return;
    refresh().then(async (ok) => { if (ok) await load(); else clear(); }).catch(() => {}).finally(() => setReady(true));
  }, [clear, load]);
  const value = useMemo<Session<Person>>(() => ({
    audience, user, ready, setUser,
    signIn: async (phone, password) => start((await api.post(`${path}/login`, { phone, password })).accessToken),
    signUp: async (s) => start((await api.post(`${path}/register`, s)).accessToken),
    signOut: async () => { await api.post(`${path}/logout`).catch(() => {}); clear(); },
  }), [audience, path, user, ready, start, clear]);
  return <Ctx value={value}>{children}</Ctx>;
}
export const useSession = <Me extends Person = Person>() => use(Ctx) as Session<Me>;
/** Only paths on this site are followed after sign-in. */
export const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : '/');
