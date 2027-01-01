import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { clock, dayNumber, today, weekday, weekdayDate, weekdayShort } from '../lib/format';
import { useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Service } from '../lib/types';
import { Failed, Notice, Skeleton, Slot, T } from '../ui/kit';
import { C, R } from '../ui/theme';
import { Tap } from '../ui/motion';

const mins = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)), text = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const PARTS = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1440]] as const;
/** The coming days in a row, then the start times that are still open. */
export function When({ s, place, booking, day, time, onChange, error }: { /** Where the visit is, so only times when someone nearby works are shown. */ place?: string; /** The booking that is being moved. */ booking?: string; s: Pick<Service, 'slug' | 'rules' | 'availability'>; day: string; time: string; onChange: (day: string, time: string) => void; error?: string }) {
  const t = useT(), days = Array.from({ length: Math.min(30, s.rules.maxAdvanceDays + 1) }, (_, i) => today(i)), soonest = Date.now() + s.rules.minAdvanceHours * 36e5;
  const q = useGet<{ startTime: string; endTime: string }[]>(`/public/services/${s.slug}/slots`, { date: day, locationId: place, bookingId: booking }, { on: !!day, fresh: 30_000 });
  const times = [...new Set((q.data ?? []).flatMap((x) => { const out: string[] = []; for (let m = mins(x.startTime); m < mins(x.endTime); m += 60) out.push(text(m)); return out; }))].filter((x) => new Date(`${day}T${x}:00+05:30`).getTime() >= soonest).sort();
  const lost = !!time && !!q.data && !times.includes(time); // chosen before the address changed
  useEffect(() => { if (lost) onChange(day, ''); }, [lost]);
  return <View style={{ gap: 16 }}><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>{days.map((d, n) => { const on = d === day, shut = !s.availability.some((a) => a.weekday === weekday(d)); return <Tap key={d} accessibilityRole="radio" accessibilityLabel={weekdayDate(d)} accessibilityState={{ checked: on, disabled: shut }} disabled={shut} onPress={() => onChange(d, '')} style={{ minWidth: 72, paddingVertical: 8, paddingHorizontal: 8, borderRadius: R.s, alignItems: 'center', borderWidth: 1, borderColor: on ? C.sage : C.line, backgroundColor: on ? C.sage : C.low, opacity: shut ? 0.4 : 1 }}><T s="tiny" w="semi" color={on ? C.white : C.ink}>{n === 0 ? t('Today') : weekdayShort(d)}</T><T s="title" w="bold" color={on ? C.white : C.ink}>{dayNumber(d)}</T></Tap>; })}</ScrollView>
    {!!day && (q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <View style={{ flexDirection: 'row', gap: 8 }}>{[1, 2, 3].map((n) => <Skeleton key={n} style={{ width: 92, height: 42 }} />)}</View> : !times.length ? <Notice tone="amber">{t('No times are left on this day. Please choose another date.')}</Notice>
      : PARTS.map(([name, a, b]) => { const list = times.filter((x) => mins(x) >= a && mins(x) < b); return list.length > 0 && <View key={name} style={{ gap: 8 }}><T s="small" w="semi" color={C.soft}>{t(name)}</T>{Array.from({ length: Math.ceil(list.length / 3) }, (_, r) => <View key={r} style={{ flexDirection: 'row', gap: 6 }}>{[0, 1, 2].map((c) => { const x = list[r * 3 + c]; return <View key={c} style={{ flex: 1, flexDirection: 'row' }}>{x && <Slot on={x === time} onPress={() => onChange(day, x)}>{clock(x)}</Slot>}</View>; })}</View>)}</View>; }))}
    {!!error && <T s="small" color={C.bad}>{t(error)}</T>}</View>;
}
