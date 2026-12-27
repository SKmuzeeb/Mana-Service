import { useQuery } from '@tanstack/react-query';
import { MapPin, Phone, SearchX } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState, Info, Status } from '@/components/ui/display';
import { useConfirm } from '@/components/ui/overlays';
import { api, ApiError } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { clock, dateTime, inr, phoneText, today, weekdayDate } from '@/lib/utils';
import { Messages } from '@/public/messages';
import { useTitle } from '@/public/shell';
import { AccountNotice, JobStatus } from '~/components/job-bits';
import { useMe } from '~/lib/me';
import type { JobDetail } from '~/lib/types';

export default function JobPage() {
  const { id } = useParams(), { t, lang } = useI18n(), ask = useConfirm(), go = useNavigate(), me = useMe();
  const { data: j, error, refetch } = useQuery({ queryKey: ['/provider/bookings', id, lang], queryFn: () => api.get<JobDetail>(`/provider/bookings/${id}?lang=${lang}`), refetchInterval: 30_000 });
  const start = useAction(() => api.post(`/provider/bookings/${id}/start`), { success: 'Job started' }), finish = useAction(() => api.post(`/provider/bookings/${id}/complete`), { success: 'Job done. Thank you.' });
  const decline = useAction((reason: string) => api.post(`/provider/bookings/${id}/decline`, { reason }), { success: 'Job given back to the office', onSuccess: () => go('/', { replace: true }) });
  useTitle(j?.serviceName);
  const lost = error instanceof ApiError && error.status === 404; // handed back, or given to someone else while this page was open
  if (lost) return <div className="wrap py-10"><Empty icon={<SearchX />} title={t('This job is not on your list')} action={<Button asChild variant="outline"><Link to="/">{t('Your jobs')}</Link></Button>}>{t('Our office may have given it to someone else.')}</Empty></div>;
  if (error && !j) return <div className="wrap py-10"><ErrorState error={error} retry={() => refetch()} /></div>;
  if (!j) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const todo = j.status === 'provider_assigned', busy = j.status === 'in_progress', open = todo || busy, can = ['approved', 'active', 'inactive'].includes(me.status), where = [j.address, j.place].filter(Boolean).join(', ');
  const at = (s: string) => j.history.findLast((h) => h.to === s && h.event === 'status_changed')?.at;
  const when = `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}`;
  const action = !open || !can ? null : todo ? <Button size="lg" className="w-full" loading={start.isPending} onClick={() => (j.scheduledDate === today() ? start.mutate() : ask({ title: t('Start this job now?'), body: t('This visit is planned for {when}.', { when }), confirm: t('Start job'), run: () => start.mutateAsync() }))}>{t('Start job')}</Button>
    : <Button size="lg" className="w-full" disabled={j.price == null} loading={finish.isPending} onClick={() => ask({ title: t('Is this job finished?'), body: t('The customer will be told that the work is done. You cannot undo this.'), confirm: t('Yes, it is done'), run: () => finish.mutateAsync() })}>{t('Mark as done')}</Button>;
  const noPrice = open && j.price == null && <p className="text-sm text-warn">{t('Our office must set the final price before you can mark this job as done. Send them a message below.')}</p>;
  return <div className="wrap max-w-[1000px] pt-6"><Link to="/" className="text-sm text-muted hover:text-brand">← {t('Your jobs')}</Link><AccountNotice me={me} />
    <h1 className="mt-4 text-[26px] font-semibold leading-tight tracking-tight md:text-[30px]">{j.serviceName}</h1><p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted"><JobStatus value={j.status} /><span className="tnum">{j.code}</span></p>
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="min-w-0 space-y-6">
      <section className="rounded-panel border p-5 sm:p-6"><p className="tnum text-lg font-semibold">{weekdayDate(j.scheduledDate)}</p><p className="tnum text-base">{clock(j.startTime)} – {clock(j.endTime)}</p>
        <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('Customer')}</p><p className="text-base font-semibold">{j.customer.name}</p>{where && <p className="mt-1 text-sm">{where}</p>}
          {open && <div className="mt-4 flex flex-wrap gap-2">{j.customer.phone && <Button asChild variant="soft"><a href={`tel:+91${j.customer.phone}`}><Phone />{phoneText(j.customer.phone)}</a></Button>}{j.address && <Button asChild variant="outline"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer"><MapPin />{t('Open in Maps')}</a></Button>}</div>}</div>
        {j.customerNotes && <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('What the customer told us')}</p><p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{j.customerNotes}</p></div>}
        {j.cancelReason && <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('Why it was cancelled')}</p><p className="mt-1 text-sm">{j.cancelReason}</p></div>}
        {!open && <p className="mt-5 border-t pt-5 text-sm text-muted">{t('The address and phone number are hidden once a job is over.')}</p>}</section>
      <Messages id={j.id} list={j.messages} />
    </div>
    <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">{action && <div className="hidden space-y-3 lg:block">{action}{noPrice}</div>}
      <section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Price')}</h2>{j.price == null ? <p className="mt-2 text-sm text-muted">{t('Not set yet')}</p> : <dl className="mt-2 text-sm">{j.discount > 0 && <><Info label={t('Price')}>{inr(j.price)}</Info><Info label={t('Discount')}>−{inr(j.discount)}</Info></>}<Info label={t(j.paid > 0 ? 'Total' : 'Customer pays')}>{inr(j.total)}</Info>{j.paid > 0 && <><Info label={t('Already paid online')}>−{inr(j.paid)}</Info><Info label={t('Collect from the customer')}><b className="font-semibold">{inr(Math.max(0, (j.total ?? 0) - j.paid))}</b></Info></>}<Info label={t('Payment')}><Status value={j.paymentStatus} /></Info></dl>}<div className="mt-2 lg:hidden">{noPrice}</div></section>
      {(at('in_progress') || at('completed')) && <section className="rounded-panel border p-5 text-sm"><dl>{at('in_progress') && <Info label={t('Started')}>{dateTime(at('in_progress'))}</Info>}{at('completed') && <Info label={t('Done')}>{dateTime(at('completed'))}</Info>}</dl></section>}
      {todo && can && <Button variant="dangerOutline" className="w-full" onClick={() => ask({ title: t('Give this job back?'), body: t('Our office will find someone else. You will no longer see this job.'), confirm: t('Give back'), keep: t('Keep job'), danger: true, reason: { label: t('Why can you not do it?'), required: true }, run: (r) => decline.mutateAsync(r) })}>{t('I cannot do this job')}</Button>}</aside></div>
    {action && <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white px-5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">{action}</div>}
  </div>;
}
