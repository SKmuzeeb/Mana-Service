import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from '../ui/toast';
import { api, ApiError, qs } from './api';
import { useI18n } from './i18n';
import type { Category, Config } from './types';

export const useConfig = () => useQuery({ queryKey: ['/public/config'], queryFn: () => api.get<Config>('/public/config'), staleTime: 10 * 60_000 }).data;
/** Text from the server comes in the chosen language, so the language is part of the key. */
export function useGet<X>(path: string, params: Record<string, unknown> = {}, o: { every?: number; on?: boolean; fresh?: number } = {}) {
  const { lang } = useI18n(), p = path + qs({ ...params, lang });
  return useQuery({ queryKey: [path, p], queryFn: () => api.get<X>(p), refetchInterval: o.every, enabled: o.on ?? true, staleTime: o.fresh });
}
/** Starts to fetch a page while the finger is still down, so that it opens with its content. */
export function usePrepare() {
  const { lang } = useI18n(), cache = useQueryClient();
  return (path: string) => { const p = path + qs({ lang }); void cache.prefetchQuery({ queryKey: [path, p], queryFn: () => api.get(p), staleTime: 10_000 }); };
}
/** A list that brings the next part when the end comes near. */
export function useEndless<X extends { id: string }>(path: string, params: Record<string, unknown> = {}, o: { every?: number; on?: boolean; size?: number } = {}) {
  const { lang } = useI18n(), size = o.size ?? 20, p = path + qs({ ...params, lang, pageSize: size });
  const q = useInfiniteQuery({ queryKey: [path, p], queryFn: ({ pageParam }) => api.page<X>(`${p}&page=${pageParam}`), initialPageParam: 1, getNextPageParam: (last) => (last.meta.page * last.meta.pageSize < last.meta.total ? last.meta.page + 1 : undefined), refetchInterval: o.every, enabled: o.on ?? true, placeholderData: keepPreviousData });
  // A record that moved between two parts must not be listed twice.
  const seen = new Set<string>(), list = q.data?.pages.flatMap((x) => x.data).filter((x) => !seen.has(x.id) && !!seen.add(x.id));
  return { ...q, list, total: q.data?.pages[0]?.meta.total ?? 0, more: () => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); } };
}
export const useCategories = (locationId?: string) => useGet<Category[]>('/public/categories', { locationId }, { fresh: 5 * 60_000 });
export function useDebounced<X>(v: X, ms = 300) { const [d, set] = useState(v); useEffect(() => { const h = setTimeout(() => set(v), ms); return () => clearTimeout(h); }, [v, ms]); return d; }
/** One change on the server. Its button is busy meanwhile, so a second tap does nothing. */
export function useAction<V = void, R = unknown>(run: (v: V) => Promise<R>, o: { success?: string | ((r: R, v: V) => string); done?: (r: R, v: V) => void; failed?: (e: ApiError) => boolean | void } = {}) {
  const cache = useQueryClient();
  return useMutation<R, ApiError, V>({ mutationFn: run, onSuccess: (r, v) => { if (o.success) toast(typeof o.success === 'function' ? o.success(r, v) : o.success); o.done?.(r, v); return cache.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('/public') }); }, onError: (e) => { if (!o.failed?.(e)) toast(Object.values(e.fields ?? {})[0] ?? e.message, 'bad'); } });
}

type Errors<V> = Partial<Record<keyof V, string>>;
/** Values, messages under the fields, and one send at a time. */
export function useForm<V extends object>(first: V, check: (v: V) => Errors<V>, send: (v: V) => Promise<unknown>) {
  const [v, set] = useState(first), [errors, setErrors] = useState<Errors<V>>({}), [error, setError] = useState(''), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  const put = <K extends keyof V>(k: K) => (x: V[K]) => { set((o) => ({ ...o, [k]: x })); setDirty(true); setError(''); setErrors((e) => ({ ...e, [k]: undefined })); };
  const submit = async () => {
    if (busy) return;
    const bad = Object.fromEntries(Object.entries(check(v)).filter(([, m]) => m)) as Errors<V>;
    setErrors(bad); setError('');
    if (Object.keys(bad).length) { setError('Please check the marked fields'); toast(Object.values(bad)[0] as string, 'bad'); return; }
    setBusy(true);
    try { await send(v); setDirty(false); } catch (e) {
      const f = (e as ApiError).fields ?? {}, known = Object.fromEntries(Object.entries(f).filter(([k]) => k in v)) as Errors<V>;
      setErrors(known); setError(Object.keys(known).length ? '' : Object.values(f)[0] ?? (e as Error).message);
    } finally { setBusy(false); }
  };
  return { v, put, errors, error, busy, dirty, submit };
}
export const need = (x: string, m: string) => (x.trim() ? undefined : m);
export const phoneError = (x: string) => (/^[6-9]\d{9}$/.test(cleanPhone(x)) ? undefined : 'Enter a valid 10-digit mobile number');
export const cleanPhone = (x: string) => x.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
/** What people sign in with: an email address, or the mobile number of an older account. */
export const loginError = (x: string) => (!x.trim() ? 'Enter your email address, or your 10-digit mobile number' : x.includes('@') ? emailError(x) : phoneError(x) && 'Enter your email address, or your 10-digit mobile number');
export const emailError = (x: string) => (!x.trim() || /^\S+@\S+\.\S{2,}$/.test(x.trim()) ? undefined : 'Enter a valid email address');
