import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, MapPin, Store } from '@/components/pictures';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Skeleton, Stars, Tabs } from '@/components/ui/display';
import { api, qs } from '@/lib/api';
import { useListState } from '@/lib/hooks';
import { useI18n, useT, type T } from '@/lib/i18n';
import { clock, cn, inr, today, weekdayDate } from '@/lib/utils';
import { useTitle } from '@/public/shell';
import { AlertSetup } from '~/components/calls';
import { quantity } from '@/lib/units';
import { AccountNotice, JobStatus } from '~/components/job-bits';
import { useMe } from '~/lib/me';
import type { Job } from '~/lib/types';

const SIZE = 20;
const dayName = (d: string, t: T) => (d === today() ? t('Today') : d === today(1) ? t('Tomorrow') : weekdayDate(d));
/** Started jobs first, then missed ones, then one group per day. */
function groups(list: Job[], t: T) {
  const out = new Map<string, Job[]>();
  const put = (k: string, j: Job) => out.set(k, [...(out.get(k) ?? []), j]);
  for (const j of list) if (j.status === 'in_progress') put(t('Working on now'), j);
  for (const j of list) if (j.status !== 'in_progress') put(j.scheduledDate < today() ? t('Not started yet') : dayName(j.scheduledDate, t), j);
  return [...out];
}
export default function Jobs() {
  const { t, lang } = useI18n(), me = useMe(), { values: v, update } = useListState(), done = v.tab === 'done', page = Number(v.page ?? 1);
  const query = qs({ status: done ? 'completed,cancelled' : 'provider_assigned,in_progress', sort: done ? undefined : 'soonest', page, lang, pageSize: SIZE });
  const list = useQuery({ queryKey: ['/provider/bookings', query], queryFn: () => api.page<Job>('/provider/bookings' + query), refetchInterval: 60_000 });
  useTitle(t('Jobs'));
  const total = list.data?.meta.total ?? 0, pages = Math.ceil(total / SIZE);
  return <div className="wrap max-w-[840px] pt-8 md:pt-10"><h1 className="text-[28px] font-semibold tracking-tight">{t(me.kind === 'goods' ? 'Your deliveries' : 'Your jobs')}</h1>
    <AccountNotice me={me} /><AlertSetup me={me} />
    <Tabs className="mt-5" value={done ? 'done' : 'todo'} onChange={(x) => update({ tab: x === 'done' ? x : undefined })} items={[{ value: 'todo', label: t('To do'), count: me.stats.upcoming }, { value: 'done', label: t('History') }]} />
    {list.error && !list.data ? <ErrorState error={list.error} retry={() => list.refetch()} /> : !list.data ? <div className="mt-6 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-panel" />)}</div>
      : !total ? <Empty icon={<ClipboardList />} title={t(done ? 'No finished jobs yet' : 'No jobs right now')}>{t(done ? 'Jobs you finish will be listed here.' : 'Jobs you accept, and jobs our office gives you, appear here.')}</Empty>
      : done ? <ul className="mt-4 space-y-3">{list.data.data.map((j) => <Row key={j.id} j={j} when={`${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}`} />)}</ul>
      : groups(list.data.data, t).map(([name, jobs]) => <section key={name} className="mt-7 first-of-type:mt-6"><h2 className="text-base font-semibold">{name}</h2><ul className="mt-3 space-y-3">{jobs.map((j) => <Row key={j.id} j={j} when={j.instant ? `${t('Ordered at')} ${j.scheduledDate === today() ? '' : `${weekdayDate(j.scheduledDate)}, `}${clock(j.startTime)}` : j.scheduledDate === today() || (j.status !== 'in_progress' && j.scheduledDate > today()) ? `${clock(j.startTime)} – ${clock(j.endTime)}` : `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}`} />)}</ul></section>)}
    {pages > 1 && <nav aria-label={t('Pages')} className="mt-6 flex items-center justify-center gap-4"><Button variant="outline" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>{t('Previous')}</Button><span className="tnum text-sm text-muted">{t('Page {n} of {total}', { n: page, total: pages })}</span><Button variant="outline" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>{t('Next')}</Button></nav>}
  </div>;
}
function Row({ j, when }: { j: Job; when: string }) {
  const t = useT();
  const where = [j.address, j.place].filter(Boolean).join(', ');
  return <li><Link to={`/jobs/${j.id}`} className={cn('group flex items-center gap-4 rounded-panel border p-4 transition-colors hover:border-brand/50', j.status === 'in_progress' && 'border-brand')}><div className="min-w-0 flex-1"><p className="tnum text-base font-semibold">{when}</p>
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><span className="font-medium group-hover:text-brand">{[j.serviceName, quantity(j.quantity, j.unit, t)].filter(Boolean).join(' • ')}</span><JobStatus value={j.status} delivery={j.delivery} /></p><p className="mt-1 text-sm text-muted">{j.customerName}{j.price != null && <b className="tnum font-semibold text-ink"> · {j.providerEarning != null ? t('You earn {amount}', { amount: inr(j.providerEarning) }) : j.salaried && j.paymentStatus === 'paid' ? t('Paid') : inr(j.total)}</b>}</p>{j.stallName && <p className="mt-1 flex items-start gap-1.5 text-sm text-muted"><Store className="mt-0.5 size-4 shrink-0" />{j.stallName}</p>}{j.rating != null && <div className="mt-1"><Stars value={j.rating} /></div>}{where && <p className="mt-1 flex items-start gap-1.5 text-sm text-muted"><MapPin className="mt-0.5 size-4 shrink-0" /><span className="min-w-0">{where}</span></p>}</div><ChevronRight className="size-5 shrink-0 text-muted" /></Link></li>;
}
