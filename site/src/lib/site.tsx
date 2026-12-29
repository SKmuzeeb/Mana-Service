import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useGet } from '@/lib/hooks';
import { useI18n, useT, type T } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import type { Category } from './types';

const KEY = 'mana-place';
const read = (): Ref | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
/** Where someone is, when we do not work there yet. */
export interface Soon { name: string | null; latitude?: number; longitude?: number; nearest: { id: string; name: string; km: number } | null }
const PlaceCtx = createContext<{ place: Ref | null; setPlace: (p: Ref | null) => void; soon: Soon | null; setSoon: (s: Soon | null) => void }>(null!);
/** The village, town or city that the visitor is looking in. Kept on this device. */
export function PlaceProvider({ children }: { children: ReactNode }) {
  const [place, set] = useState(read), [soon, setSoonState] = useState<Soon | null>(null);
  const setPlace = useCallback((p: Ref | null) => { p ? localStorage.setItem(KEY, JSON.stringify(p)) : localStorage.removeItem(KEY); set(p); setSoonState(null); }, []);
  const setSoon = useCallback((s: Soon | null) => { if (s) { localStorage.removeItem(KEY); set(null); } setSoonState(s); }, []);
  return <PlaceCtx value={useMemo(() => ({ place, setPlace, soon, setSoon }), [place, setPlace, soon, setSoon])}>{children}</PlaceCtx>;
}
export const usePlace = () => use(PlaceCtx);

export { useConfig, useTitle } from '@/public/shell';
/** Catalogue text comes in the visitor's language, so the language is part of the address. */
export const useCategories = () => { const { lang } = useI18n(), { place } = usePlace(); return useGet<Category[]>(`/public/categories?lang=${lang}${place ? `&locationId=${place.id}` : ''}`, { staleTime: 5 * 60_000 }); };
export function duration(m: number | null, t: T) {
  if (!m) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return [h && t(h === 1 ? '{n} hour' : '{n} hours', { n: h }), r && t('{n} min', { n: r })].filter(Boolean).join(' ');
}
export const WHERE: Record<string, string> = { home: 'At your home', online: 'Online', at_location: 'At our location' };
export const useWhere = () => { const t = useT(); return (s: string) => t(WHERE[s] ?? s); };
