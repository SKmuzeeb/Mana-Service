import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({ extend: { theme: { spacing: ['control'] }, classGroups: { 'font-size': [{ text: ['2xs', 'xs', 'sm', 'base'] }] } } });
export const cn = (...c: ClassValue[]) => merge(clsx(c));

const locale = () => ({ te: 'te-IN', hi: 'hi-IN' })[document.documentElement.lang] ?? 'en-IN';
const parse = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00+05:30` : d);
const fmt = (d: string | null | undefined, o: Intl.DateTimeFormatOptions) => (d ? new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Kolkata', ...o }).format(parse(d)) : '–');
export const date = (d?: string | null) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const shortDate = (d?: string | null) => fmt(d, { day: 'numeric', month: 'short' });
export const month = (d?: string | null) => fmt(d, { month: 'short', year: '2-digit' });
export const weekdayDate = (d?: string | null) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (d?: string | null) => fmt(d, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const clock = (t: string) => fmt(`2000-01-01T${t}:00+05:30`, { hour: 'numeric', minute: '2-digit' });
export function ago(d?: string | null) {
  if (!d) return '–';
  const s = (parse(d).getTime() - Date.now()) / 1000, r = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto', style: 'short' });
  const a = Math.abs(s);
  if (a < 60) return r.format(0, 'minute');
  if (a < 3600) return r.format(Math.round(s / 60), 'minute');
  if (a < 86400) return r.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 14) return r.format(Math.round(s / 86400), 'day');
  return date(d);
}
export const num = (n?: number | null) => (n ?? 0).toLocaleString('en-IN');
export const inr = (n?: number | null) => (n == null ? '–' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`);
/** ₹1.2L, ₹3.4Cr: the short forms Indian readers expect. */
export const inrShort = (n: number) => (Math.abs(n) >= 1e7 ? `₹${+(n / 1e7).toFixed(1)}Cr` : Math.abs(n) >= 1e5 ? `₹${+(n / 1e5).toFixed(1)}L` : `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`);
/** snake_case value → "Sentence case" label, which is also its translation key. */
export const label = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ') : '–');
export const slugify = (s: string) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const phoneText = (p?: string | null) => (p && p.length === 10 ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p ?? '–');
/** Today in India, as YYYY-MM-DD, plus an optional number of days. */
export const today = (plus = 0) => new Date(Date.now() + 5.5 * 36e5 + plus * 864e5).toISOString().slice(0, 10);
export function price(p: { model: string; amount: number | null; maxAmount: number | null; unit?: string | null } | null | undefined, t: (k: string) => string) {
  if (!p) return t('Not set');
  switch (p.model) {
    case 'free': return t('Free');
    case 'quote': return t('On quotation');
    case 'starting': return `${t('From')} ${inr(p.amount)}`;
    case 'range': return `${inr(p.amount)} – ${inr(p.maxAmount)}`;
    case 'hourly': return `${inr(p.amount)} / ${t('hr')}`;
    case 'unit': return `${inr(p.amount)} / ${t(p.unit ?? '')}`;
    default: return inr(p.amount);
  }
}
