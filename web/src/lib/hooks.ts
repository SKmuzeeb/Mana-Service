import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { ZodType } from 'zod';
import { api, ApiError, qs } from './api';
import { useT } from './i18n';

export function useDebounced<T>(value: T, ms = 250) {
  const [v, set] = useState(value);
  useEffect(() => { const h = setTimeout(() => set(value), ms); return () => clearTimeout(h); }, [value, ms]);
  return v;
}
/** List state kept in the address bar, so filters survive reloads, back and sharing. */
export function useListState(defaults: Record<string, string> = {}) {
  const [params, set] = useSearchParams();
  const values = useMemo(() => ({ ...defaults, ...Object.fromEntries(params) }) as Record<string, string>, [params]); // eslint-disable-line
  const update = useCallback((next: Record<string, string | undefined>) => set((prev) => {
    const p = new URLSearchParams(prev);
    if (!('page' in next)) p.delete('page');
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    return p;
  }, { replace: true }), [set]);
  return { values, update, query: qs(values) };
}
export function useList<Row>(path: string, query: string, enabled = true) {
  return useQuery({ queryKey: [path, query], queryFn: () => api.page<Row>(path + query), placeholderData: keepPreviousData, enabled });
}
export function useGet<T = any>(path: string | null, options: { staleTime?: number; refetchInterval?: number } = {}) {
  return useQuery({ queryKey: [path], queryFn: () => api.get<T>(path!), enabled: !!path, ...options });
}
/** Runs a change, shows the outcome, and refreshes everything on screen. */
export function useAction<V = void, R = any>(fn: (v: V) => Promise<R>, opts: { success?: string | ((r: R, v: V) => string | undefined); onSuccess?: (r: R, v: V) => void; onError?: (e: ApiError) => boolean | void } = {}) {
  const cache = useQueryClient();
  const t = useT();
  return useMutation<R, ApiError, V>({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      const m = typeof opts.success === 'function' ? opts.success(r, v) : opts.success;
      if (m) toast.success(t(m));
      opts.onSuccess?.(r, v);
      await cache.invalidateQueries();
    },
    onError: (e) => { if (!opts.onError?.(e)) toast.error(t(e.message), { description: Object.values(e.fields ?? {}).filter((x) => x !== e.message).slice(0, 3).join(' · ') || undefined }); },
  });
}
/** A problem higher up the page would otherwise go unseen, and the button would seem to do nothing. */
const showProblem = () => requestAnimationFrame(() => document.querySelector('form [aria-invalid="true"], form [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
/** React Hook Form + Zod, with server-side field errors shown beside the right inputs. */
export function useApiForm<V extends FieldValues>(schema: ZodType<any, any> | null, defaultValues: DefaultValues<V>, submit: (v: V) => Promise<any>, opts: { success?: string; onSuccess?: (r: any) => void } = {}) {
  const form = useForm<V>({ defaultValues, resolver: schema ? (zodResolver(schema as any) as any) : undefined, mode: 'onTouched' });
  const action = useAction(submit, { ...opts, onError: (e) => {
    const names = Object.keys(e.fields);
    for (const k of names) form.setError(k as Path<V>, { type: 'server', message: e.fields[k] }, { shouldFocus: k === names[0] });
    if (names.length && e.code === 'validation_failed') { toast.error(e.message); return true; }
  } });
  return { form, onSubmit: form.handleSubmit((v) => action.mutate(v as V), showProblem), pending: action.isPending };
}
