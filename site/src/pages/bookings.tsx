import { CalendarDays, ChevronRight } from '@/components/pictures';
import { Link } from 'react-router';
import { Thumb } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Skeleton, Stars, Status, Tabs } from '@/components/ui/display';
import { qs } from '@/lib/api';
import { useList, useListState } from '@/lib/hooks';
import { spoken, useI18n } from '@/lib/i18n';
import { clock, inr, weekdayDate } from '@/lib/utils';
import { useTitle } from '~/lib/site';
import type { Booking } from '~/lib/types';

const SETS: Record<string, string> = { upcoming: 'requested,pending_confirmation,confirmed,provider_assigned,in_progress', past: 'completed,cancelled,rejected' };
export default function Bookings() {
  const { t: say, lang } = useI18n(), t = say, { values: v, update } = useListState(), tab = v.tab === 'past' ? 'past' : 'upcoming', page = Number(v.page ?? 1);
  const list = useList<Booking>('/customer/bookings', qs({ status: SETS[tab], page, lang, pageSize: 10 }));
  useTitle(t('My bookings'));
  const pages = Math.ceil((list.data?.meta.total ?? 0) / 10);
  return <div className="wrap max-w-[840px] pt-8 md:pt-10"><h1 className="text-[28px] font-semibold tracking-tight">{t('My bookings')}</h1>
    <Tabs className="mt-5" value={tab} onChange={(x) => update({ tab: x === 'past' ? x : undefined })} items={[{ value: 'upcoming', label: t('Upcoming') }, { value: 'past', label: t('History') }]} />
    {list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : !list.data || list.isPlaceholderData ? <div className="mt-4 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-panel" />)}</div>
      : !list.data.data.length ? <Empty icon={<CalendarDays />} title={t(tab === 'past' ? 'No past bookings' : 'Nothing booked')} action={<Button asChild><Link to="/services">{t('Find a service')}</Link></Button>}>{t(tab === 'past' ? 'Finished and cancelled bookings will be listed here.' : 'When you book a service, you can follow it here.')}</Empty>
      : <ul className="mt-4 space-y-3">{list.data.data.map((b) => ({ b, t: spoken(say, 'customer', b.delivery) })).map(({ b, t }) => <li key={b.id}><Link to={`/bookings/${b.id}`} className="group flex items-center gap-4 rounded-panel border p-4 transition-colors hover:border-brand/50"><Thumb src={b.service.thumbnailUrl} icon={b.service.icon} className="size-12 max-sm:hidden" />
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="text-base font-semibold group-hover:text-brand">{b.serviceName}</h2><Status value={b.status} delivery={b.delivery && 'customer'} /></div><p className="mt-1 text-sm">{b.instant && `${t('Ordered at')}: `}{weekdayDate(b.scheduledDate)}, {clock(b.startTime)}</p><p className="tnum mt-0.5 text-xs text-muted">{b.code}{b.price != null && ` · ${inr(b.total)}`}</p>{tab === 'past' && b.providerName && <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">{t('Work done by')} <b className="font-medium">{b.providerName}</b>{b.rating ? <Stars value={b.rating} /> : b.status === 'completed' && <span className="text-bronze">{t('Rate the work')}</span>}</p>}</div><ChevronRight className="size-5 shrink-0 text-muted" /></Link></li>)}</ul>}
    {pages > 1 && <nav aria-label={t('Pages')} className="mt-6 flex items-center justify-center gap-4"><Button variant="outline" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>{t('Previous')}</Button><span className="tnum text-sm text-muted">{t('Page {n} of {total}', { n: page, total: pages })}</span><Button variant="outline" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>{t('Next')}</Button></nav>}
  </div>;
}
