import type { Pricing } from './types';

let locale = 'en-IN';
export const setLocale = (l: string) => { locale = `${l}-IN`; };
const parse = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00+05:30` : d);
const fmt = (d: string | null | undefined, o: Intl.DateTimeFormatOptions) => (d ? new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', ...o }).format(parse(d)) : '–');
export const date = (d?: string | null) => fmt(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const dayNumber = (d: string) => String(Number(d.slice(8)));
export const monthShort = (d: string) => fmt(d, { month: 'short' });
export const monthYear = (d: string) => fmt(d, { month: 'long', year: 'numeric' });
export const weekdayShort = (d: string) => fmt(d, { weekday: 'short' });
export const weekdayDate = (d?: string | null) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
export const dateTime = (d?: string | null) => fmt(d, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** `14:30` as `2:30 PM`. */
export const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`; };
/** 1,00,000: groups of two after the first three digits. */
const group = (n: string) => n.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');
export const inr = (n?: number | null) => { if (n == null) return '–'; const [a, b] = Math.abs(n).toFixed(Number.isInteger(n) ? 0 : 2).split('.'); return `${n < 0 ? '−' : ''}₹${group(a!)}${b ? `.${b}` : ''}`; };
export const label = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ') : '–');
export const phoneText = (p?: string | null) => (p && p.length === 10 ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p ?? '–');
export const today = (plus = 0) => new Date(Date.now() + 5.5 * 36e5 + plus * 864e5).toISOString().slice(0, 10);
export const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
type T = (k: string, v?: Record<string, string | number>) => string;
export function price(p: Pricing | null | undefined, t: T) {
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
/** `250 gram` for a quarter of a kilo, `2 litre`. Empty when nothing is counted. */
export const qty = (n: number | null | undefined, unit: string | null | undefined, t: T) => { if (n == null || !unit) return ''; const small = n < 1 ? { kg: 'g', litre: 'ml' }[unit] : undefined; return small ? `${Math.round(n * 1000)} ${t(small)}` : `${n} ${t(unit)}`; };
export function duration(m: number | null, t: T) {
  if (!m) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return [h && t(h === 1 ? '{n} hour' : '{n} hours', { n: h }), r && t('{n} min', { n: r })].filter(Boolean).join(' ');
}
export const dayName = (d: string, t: T) => (d === today() ? t('Today') : d === today(1) ? t('Tomorrow') : weekdayDate(d));
/** `5 mins ago` for something recent, otherwise the date. */
export function ago(d: string, t: T) { const m = Math.floor((Date.now() - new Date(d).getTime()) / 60_000); return m < 1 ? t('Just now') : m < 60 ? t('{n} mins ago', { n: m }) : m < 120 ? t('1 hour ago') : m < 1440 ? t('{n} hours ago', { n: Math.floor(m / 60) }) : m < 2880 ? t('1 day ago') : m < 14 * 1440 ? t('{n} days ago', { n: Math.floor(m / 1440) }) : date(d); }
/** `60 min` or `2 hrs`, where there is little room. */
export const short = (m: number | null, t: T) => (!m ? '' : m <= 90 ? t('{n} min', { n: m }) : t('{n} hrs', { n: Math.round(m / 30) / 2 }));
