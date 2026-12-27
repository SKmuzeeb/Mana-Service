import { useQueryClient } from '@tanstack/react-query';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, refresh, setToken, whenSignedOut } from './api';
import { useI18n } from './i18n';

export interface Me { id: string; name: string; email: string; phone: string | null; avatarUrl: string | null; language: string; role: string; roleKey: string; permissions: string[] }
interface Auth { user: Me | null; ready: boolean; signIn: (email: string, password: string) => Promise<void>; signInWithGoogle: (credential: string) => Promise<void>; signOut: () => Promise<void>; setUser: (u: Me) => void; can: (...p: string[]) => boolean }
const Ctx = createContext<Auth>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const cache = useQueryClient();
  const { setLang } = useI18n();
  useEffect(() => {
    whenSignedOut(() => { setUser(null); cache.clear(); });
    refresh().then(async (ok) => { if (ok) setUser(await api.get<Me>('/admin/me')); }).catch(() => {}).finally(() => setReady(true));
  }, [cache]);
  const start = useCallback(async (accessToken: string) => {
    setToken(accessToken);
    const me = await api.get<Me>('/admin/me');
    if (!localStorage.getItem('mana-lang')) setLang(me.language);
    setUser(me);
  }, [setLang]);
  const signIn = useCallback(async (email: string, password: string) => start((await api.post('/auth/login', { email, password })).accessToken), [start]);
  const signInWithGoogle = useCallback(async (credential: string) => start((await api.post('/auth/google', { credential })).accessToken), [start]);
  const signOut = useCallback(async () => { await api.post('/auth/logout').catch(() => {}); setToken(null); setUser(null); cache.clear(); }, [cache]);
  const value = useMemo(() => ({ user, ready, signIn, signInWithGoogle, signOut, setUser, can: (...p: string[]) => p.some((x) => user?.permissions.includes(x)) }), [user, ready, signIn, signInWithGoogle, signOut]);
  return <Ctx value={value}>{children}</Ctx>;
}
export const useAuth = () => use(Ctx);
/** The caller has any one of these permissions. */
export const useCan = () => use(Ctx).can;
