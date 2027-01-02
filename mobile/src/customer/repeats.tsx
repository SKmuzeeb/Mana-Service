import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { clock, weekdayDate } from '../lib/format';
import { useAction, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useGo } from '../shared/nav';
import { CalendarDays } from '../ui/icons';
import { Badge, Button, Card, Confirm, Empty, Failed, Head, Line, Loading, Notice, Photo, Screen, T } from '../ui/kit';
import { C, row } from '../ui/theme';

export type Every = 'week' | '2weeks' | 'month';
export const OFTEN: Record<Every, string> = { week: 'Every week', '2weeks': 'Every 2 weeks', month: 'Every month' };
interface Repeat { id: string; every: Every; startTime: string; nextDate: string; status: 'active' | 'paused'; address: string | null; serviceName: string; thumbnailUrl: string | null; booked: { id: string; scheduledDate: string; startTime: string } | null }

/** Visits that come again by themselves. */
export function Repeats() {
  const t = useT(), nav = useGo(), q = useGet<Repeat[]>('/customer/repeats', {}, { every: 60_000 }), [stop, setStop] = useState<Repeat | null>(null);
  const change = useAction(({ id, what }: { id: string; what: 'pause' | 'resume' | 'skip' | 'stop' }) => api.post(`/customer/repeats/${id}/${what}`), { success: 'Changed', done: () => setStop(null) });
  return <Screen head={<Head title={t('Repeat visits')} sub={t('Booked again by themselves')} />} refresh={q.refetch}>{q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading rows={2} height={170} /> : !q.data.length ? <Empty icon={CalendarDays} title={t('No repeat visits yet')} action={t('Find a service')} onPress={() => nav.navigate('Tabs', { screen: 'Explore' })}>{t('When you book a visit, choose “Every week” or “Every month”. We then book the next ones for you.')}</Empty>
    : <>{q.data.map((r) => <Card key={r.id} style={{ gap: 12 }}><View style={[row, { gap: 14 }]}><Photo src={r.thumbnailUrl} style={{ width: 72, height: 72 }} /><View style={{ flex: 1, gap: 3 }}><View style={[row, { gap: 8, flexWrap: 'wrap' }]}><Badge tone={r.status === 'paused' ? 'gray' : 'blue'}>{t(r.status === 'paused' ? 'Paused' : OFTEN[r.every])}</Badge></View><T s="lead">{r.serviceName}</T>{!!r.address && <T s="small" color={C.soft} numberOfLines={1}>{r.address}</T>}</View></View>
      {r.booked && <Button small kind="soft" icon={CalendarDays} onPress={() => nav.navigate('Booking', { id: r.booked!.id })}>{t('Booked: {when}', { when: `${weekdayDate(r.booked.scheduledDate)}, ${clock(r.booked.startTime)}` })}</Button>}
      {r.status === 'active' && <T color={C.soft}>{t('The one after that: {when}', { when: `${weekdayDate(r.nextDate)}, ${clock(r.startTime)}` })}</T>}<Line style={{ marginVertical: 0 }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>{r.status === 'active' ? <><Button small kind="line" style={{ flex: 1 }} disabled={change.isPending} onPress={() => change.mutate({ id: r.id, what: 'skip' })}>{t('Skip one')}</Button><Button small kind="line" style={{ flex: 1 }} disabled={change.isPending} onPress={() => change.mutate({ id: r.id, what: 'pause' })}>{t('Pause')}</Button></> : <Button small style={{ flex: 2 }} disabled={change.isPending} onPress={() => change.mutate({ id: r.id, what: 'resume' })}>{t('Start again')}</Button>}<Button small kind="bad" style={{ flex: 1 }} disabled={change.isPending} onPress={() => setStop(r)}>{t('Stop')}</Button></View></Card>)}<Notice tone="gray">{t('A visit that is already booked stays. Open it to move or cancel it.')}</Notice></>}
    <Confirm art={CalendarDays} open={!!stop} onClose={() => setStop(null)} title={t('Stop these visits?')} body={t('No new visits are booked. One that is already booked stays.')} yes={t('Stop')} no={t('Keep them')} danger busy={change.isPending} onYes={() => stop && change.mutate({ id: stop.id, what: 'stop' })} /></Screen>;
}
