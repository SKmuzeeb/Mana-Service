import { useQuery } from '@tanstack/react-query';
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import words from '../../../shared/delivery.json';
import hi from '../../../shared/i18n/hi.json';
import te from '../../../shared/i18n/te.json';
import { api } from './api';

export const LANGUAGES = [{ code: 'en', name: 'English', native: 'English' }, { code: 'te', name: 'Telugu', native: 'తెలుగు' }, { code: 'hi', name: 'Hindi', native: 'हिन्दी' }];
const bundled: Record<string, Record<string, string>> = { te, hi };
export type T = (key: string, vars?: Record<string, string | number>) => string;
/** Says it for a delivery when this is one: "Your delivery" in place of "Your visit". */
export const spoken = (t: T, audience: 'customer' | 'provider', delivery?: boolean): T => (delivery ? (key, vars) => t((words[audience] as Record<string, string>)[key] ?? key, vars) : t);
const Ctx = createContext<{ lang: string; setLang: (l: string) => void; t: T }>(null!);

/**
 * Interface text is keyed by its English source, so a missing translation always falls back to readable English.
 * Edits made on the Translations page come from the database and win over the bundled copy.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState(() => (document.documentElement.lang = localStorage.getItem('mana-lang') ?? 'en'));
  const { data: saved } = useQuery({ queryKey: ['i18n', lang], queryFn: () => api.get<Record<string, string>>(`/public/i18n/${lang}`), enabled: lang !== 'en', staleTime: 5 * 60_000 });
  const setLang = useCallback((l: string) => { localStorage.setItem('mana-lang', l); document.documentElement.lang = l; set(l); }, []);
  const t = useCallback<T>((key, vars) => {
    const s = (lang !== 'en' && (saved?.[key] || bundled[lang]?.[key])) || key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
  }, [lang, saved]);
  return <Ctx value={useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])}>{children}</Ctx>;
}
export const useI18n = () => use(Ctx);
export const useT = () => use(Ctx).t;
