import { Link } from 'react-router';
import { Thumb } from '@/components/icons';
import { CalendarDays } from '@/components/pictures';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState } from '@/components/ui/display';
import { useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useAction, useGet } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { clock, weekdayDate } from '@/lib/utils';
import { OFTEN, type Every } from '~/lib/repeats';
import { useTitle } from '~/lib/site';

interface Repeat { id: string; every: Every; startTime: string; nextDate: string; status: 'active' | 'paused'; address: string | null; serviceName: string; thumbnailUrl: string | null; booked: { id: string; scheduledDate: string; startTime: string } | null }
/** Visits that come again by themselves. */
export default function Repeats() {
  const { t, lang } = useI18n(), ask = useConfirm(), { data, error, refetch } = useGet<Repeat[]>(`/customer/repeats?lang=${lang}`);
  const change = useAction(({ id, what }: { id: string; what: 'pause' | 'resume' | 'skip' | 'stop' }) => api.post(`/customer/repeats/${id}/${what}`), { success: 'Changed' }), set = (id: string, what: 'pause' | 'resume' | 'skip') => change.mutate({ id, what });
  useTitle(t('Repeat visits'));
  return <div className="wrap max-w-[760px] pt-8"><Link to="/account" className="text-sm text-muted hover:text-brand">← {t('Account')}</Link><h1 className="mt-2 text-[28px] font-semibold tracking-tight">{t('Repeat visits')}</h1><p className="mt-1 text-muted">{t('Booked again by themselves')}</p>
    {error && !data ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <div className="mt-6"><DetailSkeleton /></div> : !data.length ? <Empty icon={<CalendarDays />} title={t('No repeat visits yet')} action={<Button asChild><Link to="/services">{t('Find a service')}</Link></Button>}>{t('When you book a visit, choose “Every week” or “Every month”. We then book the next ones for you.')}</Empty>
      : <><ul className="mt-6 space-y-4">{data.map((r) => <li key={r.id} className="rounded-panel border p-5"><div className="flex items-center gap-4"><Thumb src={r.thumbnailUrl} icon="calendar" className="size-16" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-brand">{t(r.status === 'paused' ? 'Paused' : OFTEN[r.every])}</p><p className="text-lg font-semibold">{r.serviceName}</p>{r.address && <p className="truncate text-sm text-muted">{r.address}</p>}</div></div>
        {r.booked && <Button asChild variant="soft" className="mt-4"><Link to={`/bookings/${r.booked.id}`}><CalendarDays />{t('Booked: {when}', { when: `${weekdayDate(r.booked.scheduledDate)}, ${clock(r.booked.startTime)}` })}</Link></Button>}{r.status === 'active' && <p className="mt-3 text-sm text-muted">{t('The one after that: {when}', { when: `${weekdayDate(r.nextDate)}, ${clock(r.startTime)}` })}</p>}
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">{r.status === 'active' ? <><Button variant="outline" disabled={change.isPending} onClick={() => set(r.id, 'skip')}>{t('Skip one')}</Button><Button variant="outline" disabled={change.isPending} onClick={() => set(r.id, 'pause')}>{t('Pause')}</Button></> : <Button disabled={change.isPending} onClick={() => set(r.id, 'resume')}>{t('Start again')}</Button>}<Button variant="dangerOutline" onClick={() => ask({ art: 'calendar', title: t('Stop these visits?'), body: t('No new visits are booked. One that is already booked stays.'), confirm: t('Stop'), keep: t('Keep them'), danger: true, run: () => change.mutateAsync({ id: r.id, what: 'stop' }) })}>{t('Stop')}</Button></div></li>)}</ul><p className="mt-4 text-sm text-muted">{t('A visit that is already booked stays. Open it to move or cancel it.')}</p></>}</div>;
}
