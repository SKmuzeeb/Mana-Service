import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ErrorState, Skeleton } from '@/components/ui/display';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import type { Slot } from '@/lib/types';
import { clock, cn, shortDate, today, weekdayDate } from '@/lib/utils';
import type { Rules } from '~/lib/types';

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const text = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const PARTS = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1440]] as const;

/** Date strip, then start times on the hour inside the service's open windows. */
export function When({ slug, place, booking, availability, rules, date, time, onChange, dateError, timeError }: { slug: string; /** Where the visit is, so only times when someone nearby works are shown. */ place?: string; /** The booking that is being moved. */ booking?: string; availability: Slot[]; rules: Rules; date: string; time: string; onChange: (date: string, time: string) => void; dateError?: string; timeError?: string }) {
  const t = useT();
  const open = (d: string) => availability.some((a) => a.weekday === weekday(d));
  const strip = Array.from({ length: Math.min(14, rules.maxAdvanceDays + 1) }, (_, i) => today(i));
  const { data, error, refetch } = useQuery({ queryKey: ['slots', slug, date, place, booking], enabled: !!date, staleTime: 30_000, queryFn: () => api.get<{ startTime: string; endTime: string }[]>(`/public/services/${slug}/slots?date=${date}${place ? `&locationId=${place}` : ''}${booking ? `&bookingId=${booking}` : ''}`) });
  const soonest = Date.now() + rules.minAdvanceHours * 36e5;
  const times = [...new Set((data ?? []).flatMap((s) => { const out: string[] = []; for (let m = mins(s.startTime); m < mins(s.endTime); m += 60) out.push(text(m)); return out; }))].filter((x) => new Date(`${date}T${x}:00+05:30`).getTime() >= soonest).sort();
  const lost = !!time && !!data && !times.includes(time); // chosen before the address changed
  useEffect(() => { if (lost) onChange(date, ''); }, [lost]); // eslint-disable-line
  const later = !!date && !strip.includes(date);
  return <div>
    <div role="radiogroup" aria-label={t('Date')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 pt-1">{strip.map((d, i) => { const on = d === date, shut = !open(d); const [wd] = weekdayDate(d).split(/[, ]/); return <button key={d} type="button" role="radio" aria-checked={on} disabled={shut} aria-label={weekdayDate(d)} title={shut ? t('Closed') : undefined} onClick={() => onChange(d, '')}
      className={cn('flex w-[68px] shrink-0 flex-col items-center rounded-[10px] border py-2.5 transition-colors', on ? 'border-brand bg-brand text-white' : shut ? 'bg-canvas text-faint line-through' : 'border-line-strong hover:border-brand')}><span className="text-2xs">{i === 0 ? t('Today') : wd}</span><span className="tnum mt-0.5 text-sm font-semibold">{shortDate(d)}</span></button>; })}</div>
    {rules.maxAdvanceDays >= 14 && <label className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">{t('Or a later date')}<Input type="date" className={cn('w-44', later && 'border-brand')} min={today()} max={today(rules.maxAdvanceDays)} value={later ? date : ''} onChange={(e) => onChange(e.target.value, '')} /></label>}
    {dateError && <p role="alert" className="mt-2 text-xs text-danger">{t(dateError)}</p>}
    {date && <div className="mt-5">{error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-11" />)}</div>
      : !times.length ? <p className="rounded-lg bg-canvas px-4 py-3 text-sm text-muted">{t('No times are left on this day. Please choose another date.')}</p>
      : PARTS.map(([name, a, b]) => { const list = times.filter((x) => mins(x) >= a && mins(x) < b); return list.length > 0 && <fieldset key={name} className="mb-4 last:mb-0"><legend className="mb-2 text-xs text-muted">{t(name)}</legend><div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{list.map((x) => <button key={x} type="button" aria-pressed={x === time} onClick={() => onChange(date, x)} className={cn('tnum h-control rounded-control border text-sm font-medium transition-colors', x === time ? 'border-brand bg-brand text-white' : 'border-line-strong hover:border-brand')}>{clock(x)}</button>)}</div></fieldset>; })}</div>}
    {timeError && <p role="alert" className="mt-2 text-xs text-danger">{t(timeError)}</p>}
  </div>;
}
