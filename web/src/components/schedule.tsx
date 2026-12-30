import { Copy, Plus, X } from '@/components/pictures';
import { useT } from '@/lib/i18n';
import type { Slot } from '@/lib/types';
import { cn, clock } from '@/lib/utils';
import { Button } from './ui/button';
import { Choice, Input, Switch } from './ui/fields';
import { Tip } from './ui/overlays';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const whole = (s?: Slot) => s?.startTime === '00:00' && s.endTime === '23:59';
export const workWeek: Slot[] = ORDER.slice(0, 6).map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' }));
const plus = (time: string, h: number) => `${String(Math.min(23, Number(time.slice(0, 2)) + h)).padStart(2, '0')}:${time.slice(3)}`;

export function ScheduleField({ value, onChange }: { value: Slot[]; onChange: (v: Slot[]) => void }) {
  const t = useT();
  const day = (d: number) => value.filter((s) => s.weekday === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const setDay = (d: number, list: Slot[]) => onChange([...value.filter((s) => s.weekday !== d), ...list]);
  return <div className="divide-y rounded-[10px] border">{ORDER.map((d) => { const list = day(d), last = list.at(-1);
    return <div key={d} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-2.5">
      <label className="flex h-8 w-32 items-center gap-3"><Switch checked={!!list.length} onChange={(on) => setDay(d, on ? [{ weekday: d, startTime: '09:00', endTime: '18:00' }] : [])} aria-label={t(DAYS[d]!)} /><span className={cn('text-sm', list.length ? 'font-medium' : 'text-muted')}>{t(DAYS[d]!)}</span></label>
      {list.length ? <div className="flex flex-1 flex-wrap items-center gap-2"><button type="button" aria-pressed={whole(list[0])} aria-label={`${t(DAYS[d]!)} ${t('24 hours')}`} onClick={() => setDay(d, [whole(list[0]) ? { weekday: d, startTime: '09:00', endTime: '18:00' } : { weekday: d, startTime: '00:00', endTime: '23:59' }])} className={cn('h-8 rounded-control border px-2.5 text-xs font-medium', whole(list[0]) ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white hover:border-brand')}>{t('24 hours')}</button>{!whole(list[0]) && list.map((s, i) => { const set = (p: Partial<Slot>) => setDay(d, list.map((x, j) => (j === i ? { ...x, ...p } : x))); const bad = s.endTime <= s.startTime || (i > 0 && s.startTime < list[i - 1]!.endTime);
        return <span key={i} className={cn('flex items-center gap-1 rounded-control border bg-white px-1', bad ? 'border-danger' : 'border-line-strong')}><Input type="time" aria-label={`${t(DAYS[d]!)} ${t('from')}`} value={s.startTime} onChange={(e) => e.target.value && set({ startTime: e.target.value })} className="h-7.5 w-[92px] border-0 px-1.5 text-xs focus:ring-0" />–<Input type="time" aria-label={`${t(DAYS[d]!)} ${t('to')}`} value={s.endTime} onChange={(e) => e.target.value && set({ endTime: e.target.value })} className="h-7.5 w-[92px] border-0 px-1.5 text-xs focus:ring-0" />{list.length > 1 && <button type="button" onClick={() => setDay(d, list.filter((_, j) => j !== i))} aria-label={t('Remove time slot')} className="p-1 text-muted hover:text-danger"><X className="size-3.5" /></button>}</span>; })}
        <Tip label={t('Add a time slot')}><Button variant="ghost" size="iconSm" aria-label={t('Add a time slot')} disabled={!last || last.endTime >= '22:00'} onClick={() => setDay(d, [...list, { weekday: d, startTime: last!.endTime, endTime: plus(last!.endTime, 2) }])}><Plus /></Button></Tip>
        <Tip label={t('Copy to all working days')}><Button variant="ghost" size="iconSm" aria-label={t('Copy to all working days')} onClick={() => onChange(ORDER.filter((x) => x === d || day(x).length).flatMap((x) => list.map((s) => ({ ...s, weekday: x }))))}><Copy /></Button></Tip>
      </div> : <span className="flex h-8 items-center text-sm text-muted">{t('Closed')}</span>}
    </div>; })}</div>;
}
/** When a provider works: always, or in the hours they gave. */
export interface Work { any: boolean; slots: Slot[] }
export function WorkField({ value: { any, slots }, onChange }: { value: Work; onChange: (v: Work) => void }) {
  const t = useT();
  return <div className="space-y-3"><Choice label={t('Working hours')} columns={2} value={any ? 'any' : 'own'} onChange={(x) => onChange({ any: x === 'any', slots: x === 'own' && !slots.length ? workWeek : slots })} options={[{ value: 'any', label: t('Any time'), hint: t('Jobs can come on any day, at any time.') }, { value: 'own', label: t('My own hours'), hint: t('Customers can book only in these hours. On a day that is off, no jobs come.') }]} />
    {!any && <ScheduleField value={slots} onChange={(x) => onChange({ any, slots: x })} />}{!any && !slots.length && <p role="status" className="text-sm text-danger">{t('Every day is off, so no jobs will come.')}</p>}</div>;
}
export const workBody = (w: Work) => ({ anyTime: w.any, availability: w.any ? [] : w.slots });
export function ScheduleView({ value, any }: { value: Slot[]; any?: boolean }) {
  const t = useT();
  if (any) return <p className="py-1.5">{t('Any day, any time')}</p>;
  return <dl>{ORDER.map((d) => { const list = value.filter((s) => s.weekday === d); return <div key={d} className="flex justify-between gap-4 py-1.5"><dt className="text-muted">{t(DAYS[d]!)}</dt><dd className={cn('tnum text-right', !list.length && 'text-muted')}>{list.length ? list.map((s) => (whole(s) ? t('24 hours') : `${clock(s.startTime)} – ${clock(s.endTime)}`)).join(', ') : t('Closed')}</dd></div>; })}</dl>;
}
