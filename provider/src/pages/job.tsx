import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MapPin, Phone, SearchX } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState, Info, Stars, Status } from '@/components/ui/display';
import { Field, Input } from '@/components/ui/fields';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api, ApiError } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { spoken, useI18n } from '@/lib/i18n';
import { clock, dateTime, inr, phoneText, today, weekdayDate } from '@/lib/utils';
import { Messages } from '@/public/messages';
import { useTitle } from '@/public/shell';
import { Items } from '@/components/items';
import { quantity } from '@/lib/units';
import { AccountNotice, JobStatus } from '~/components/job-bits';
import { Report } from '~/components/report';
import { useMe } from '~/lib/me';
import type { JobDetail } from '~/lib/types';

export default function JobPage() {
  const { id } = useParams(), { t: say, lang } = useI18n(), ask = useConfirm(), go = useNavigate(), me = useMe();
  const { data: j, error, refetch } = useQuery({ queryKey: ['/provider/bookings', id, lang], queryFn: () => api.get<JobDetail>(`/provider/bookings/${id}?lang=${lang}`), refetchInterval: 10_000 });
  const t = spoken(say, 'provider', j?.delivery);
  const [entry, setEntry] = useState<string | null>(null), start = useAction((c: string | undefined) => api.post(`/provider/bookings/${id}/start`, c ? { code: c } : {}), { success: 'Job started', onSuccess: () => setEntry(null), onError: (e) => { if (entry === null) return false; setWrong(e.fields.code ?? e.message); return true; } }), [code, setCode] = useState<string | null>(null), [wrong, setWrong] = useState('');
  const finish = useAction(() => api.post(`/provider/bookings/${id}/complete`, { code }), { success: 'Job done. Thank you.', onSuccess: () => setCode(null), onError: (e) => { if (code === null) return false; setWrong(e.fields.code ?? e.message); return true; } });
  const leave = useAction(() => api.post(`/provider/bookings/${id}/on-way`), { success: 'We told the customer that you are coming' });
  const decline = useAction((reason: string) => api.post(`/provider/bookings/${id}/decline`, { reason }), { success: 'Job given back to the office', onSuccess: () => go('/', { replace: true }) });
  useTitle(j?.serviceName);
  const lost = error instanceof ApiError && error.status === 404; // handed back, or given to someone else while this page was open
  if (lost) return <div className="wrap py-10"><Empty icon={<SearchX />} title={t('This job is not on your list')} action={<Button asChild variant="outline"><Link to="/">{t('Your jobs')}</Link></Button>}>{t('Our office may have given it to someone else.')}</Empty></div>;
  if (error && !j) return <div className="wrap py-10"><ErrorState error={error} retry={() => refetch()} /></div>;
  if (!j) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const todo = j.status === 'provider_assigned', busy = j.status === 'in_progress', open = todo || busy, can = ['approved', 'active', 'inactive'].includes(me.status), where = [j.address, j.place].filter(Boolean).join(', ');
  const at = (s: string) => j.history.findLast((h) => h.to === s && h.event === 'status_changed')?.at;
  const when = `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}`;
  const action = !open || !can ? null : todo ? <Button size="lg" className="w-full" loading={start.isPending} onClick={() => { const go = () => { if (j.startNeedsCode) { setWrong(''); setEntry(''); } else return start.mutateAsync(undefined).then(() => {}); return Promise.resolve(); }; if (j.scheduledDate === today()) void go().catch(() => {}); else ask({ title: t('Start this job now?'), body: t('This visit is planned for {when}.', { when }), confirm: t('Work started'), run: go }); }}>{t('Work started')}</Button>
    : j.finishReady ? <Button size="lg" className="w-full" onClick={() => { if (j.finishNeedsCode) { setWrong(''); setCode(''); } else ask({ title: t('Is all the work done?'), body: t('The customer has paid. This closes the job.'), confirm: t('Finish job'), run: () => finish.mutateAsync() }); }}>{t('Finish job')}</Button>
    : j.price == null ? null : <p role="status" className="rounded-panel border border-sand-line bg-sand p-4 text-sm"><b className="block font-semibold">{t('Customer pays')}: {inr(Math.max(0, (j.total ?? 0) - j.paid))}</b>{t('Waiting for the customer to pay in their app. This page updates by itself.')}</p>;
  const noPrice = open && j.price == null && <p className="text-sm text-warn">{t('Our office must set the final price before the customer can pay. Send them a message below.')}</p>;
  return <div className="wrap max-w-[1000px] pt-6"><Link to="/" className="text-sm text-muted hover:text-brand">← {t('Your jobs')}</Link><AccountNotice me={me} />
    <h1 className="mt-4 text-[26px] font-semibold leading-tight tracking-tight md:text-[30px]">{j.serviceName}</h1><p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted"><JobStatus value={j.status} delivery={j.delivery} /><span className="tnum">{j.code}</span></p>
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="min-w-0 space-y-6">
      <section className="rounded-panel border p-5 sm:p-6"><p className="tnum text-lg font-semibold">{weekdayDate(j.scheduledDate)}</p><p className="tnum text-base">{clock(j.startTime)} – {clock(j.endTime)}</p>
        {can && j.canLeave && <Button className="mt-4 w-full" variant="soft" loading={leave.isPending} onClick={() => leave.mutate()}><MapPin />{t('I am on the way')}</Button>}{todo && j.onWayAt && <p role="status" className="mt-4 rounded-panel bg-brand-soft p-3 text-sm text-brand-deep"><b className="font-semibold">{t('You are on the way')}.</b> {t('The customer knows that you are coming.')}</p>}
        <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('Customer')}</p><p className="text-base font-semibold">{j.customer.name}</p>{j.customer.bookedBy && <p className="text-sm text-muted">{t('Booked and paid by {name}', { name: j.customer.bookedBy })}</p>}{where && <p className="mt-1 text-sm">{where}</p>}
          {open && <div className="mt-4 flex flex-wrap gap-2">{j.customer.phone && <Button asChild variant="soft"><a href={`tel:+91${j.customer.phone}`}><Phone />{phoneText(j.customer.phone)}</a></Button>}{(j.address || j.latitude != null) && <Button asChild variant="outline"><a href={j.latitude != null && j.longitude != null ? `https://www.google.com/maps/dir/?api=1&destination=${j.latitude},${j.longitude}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer"><MapPin />{t('Open in Maps')}</a></Button>}</div>}</div>
        {!!j.items?.length && <div className="mt-5 border-t pt-5"><p className="mb-3 text-xs text-muted">{t('What to bring')}</p><Items list={j.items} /></div>}
        {!j.items?.length && (!!j.quantity || !!j.details?.length) && <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t(j.quantity ? 'What to bring' : 'What the customer chose')}</p><dl className="mt-1 space-y-1 text-sm">{!!j.quantity && <div className="flex justify-between gap-4 text-base font-semibold"><dt>{j.serviceName}</dt><dd className="tnum">{quantity(j.quantity, j.unit, t)}</dd></div>}{j.details?.map((d) => <div key={d.label} className="flex justify-between gap-4"><dt className="text-muted">{d.label}</dt><dd>{d.value}</dd></div>)}</dl></div>}
        {j.customerNotes && <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('What the customer told us')}</p><p className="mt-1 whitespace-pre-line text-sm [overflow-wrap:anywhere]">{j.customerNotes}</p></div>}
        {j.cancelReason && <div className="mt-5 border-t pt-5"><p className="text-xs text-muted">{t('Why it was cancelled')}</p><p className="mt-1 text-sm">{j.cancelReason}</p></div>}
        {!open && <p className="mt-5 border-t pt-5 text-sm text-muted">{t('The address and phone number are hidden once a job is over.')}</p>}</section>
      {j.review && <section className="rounded-panel border p-5"><h2 className="text-lg font-semibold">{t('The customer rated you')}</h2><div className="mt-2"><Stars value={j.review.rating} /></div>{j.review.comment && <p className="mt-2 text-sm">{j.review.comment}</p>}</section>}
      <Messages id={j.id} list={j.messages} />
    </div>
    <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">{action && <div className="hidden space-y-3 lg:block">{action}{noPrice}</div>}
      <section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Price')}</h2>{j.price == null ? <p className="mt-2 text-sm text-muted">{t('Not set yet')}</p> : <dl className="mt-2 text-sm">{j.discount > 0 && <><Info label={t('Price')}>{inr(j.price)}</Info><Info label={t('Discount')}>−{inr(j.discount)}</Info></>}<Info label={t(j.paid > 0 ? 'Total' : 'Customer pays')}>{inr(j.total)}</Info>{j.paid > 0 && <><Info label={t('Already paid online')}>−{inr(j.paid)}</Info><Info label={t('Customer still pays in the app')}><b className="font-semibold">{inr(Math.max(0, (j.total ?? 0) - j.paid))}</b></Info></>}{j.providerEarning != null && <><Info label={t('Homiwell fee')}>−{inr((j.total ?? 0) - j.providerEarning)}</Info><Info label={t('You earn')}><b className="text-base font-semibold text-brand">{inr(j.providerEarning)}</b></Info></>}<Info label={t('Payment')}><Status value={j.paymentStatus} /></Info></dl>}<div className="mt-2 lg:hidden">{noPrice}</div></section>
      {(at('in_progress') || at('completed')) && <section className="rounded-panel border p-5 text-sm"><dl>{at('in_progress') && <Info label={t('Started')}>{dateTime(at('in_progress'))}</Info>}{at('completed') && <Info label={t('Done')}>{dateTime(at('completed'))}</Info>}</dl></section>}
      <Report id={j.id} issues={j.issues ?? []} />
      {todo && can && <Button variant="dangerOutline" className="w-full" onClick={() => ask({ title: t('Give this job back?'), body: t('Our office will find someone else. You will no longer see this job.'), confirm: t('Give back'), keep: t('Keep job'), danger: true, reason: { label: t('Why can you not do it?'), required: true }, run: (r) => decline.mutateAsync(r) })}>{t('I cannot do this job')}</Button>}</aside></div>
    {action && <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white px-5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 lg:hidden">{action}</div>}
    <Dialog open={entry !== null} onClose={() => setEntry(null)} title={t('Start the work')} description={t('Ask {name} for the start code on their booking. It shows that you are at the right door.', { name: j.customer.name.split(' ')[0]! })} footer={<><Button variant="outline" onClick={() => setEntry(null)}>{t('Cancel')}</Button><Button disabled={entry?.length !== 4} loading={start.isPending} onClick={() => start.mutate(entry!)}>{t('Start work')}</Button></>}><Field label={t('Start code')} required error={wrong || undefined}>{(a) => <Input {...a} autoFocus inputMode="numeric" autoComplete="one-time-code" value={entry ?? ''} onChange={(e) => { setEntry(e.target.value.replace(/\D/g, '').slice(0, 4)); setWrong(''); }} className="tnum text-center text-2xl tracking-[0.5em]" />}</Field></Dialog>
    <Dialog open={code !== null} onClose={() => setCode(null)} title={t('Finish job')} description={t('Ask {name} for the 4-digit code in their Homiwell app. It is on their booking and in their notifications.', { name: j.customer.name.split(' ')[0]! })} footer={<><Button variant="outline" onClick={() => setCode(null)}>{t('Cancel')}</Button><Button disabled={code?.length !== 4} loading={finish.isPending} onClick={() => finish.mutate()}>{t('Finish job')}</Button></>}><Field label={t('Finish code')} required error={wrong || undefined}>{(a) => <Input {...a} autoFocus inputMode="numeric" autoComplete="one-time-code" value={code ?? ''} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 4)); setWrong(''); }} className="tnum text-center text-2xl tracking-[0.5em]" />}</Field></Dialog>
  </div>;
}
