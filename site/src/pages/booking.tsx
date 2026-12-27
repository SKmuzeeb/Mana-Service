import { useQuery } from '@tanstack/react-query';
import { BellRing, Check, CircleCheck, PartyPopper, Phone, SearchX, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Avatar, DetailSkeleton, Empty, ErrorState, Info, Rating, Stars, Status } from '@/components/ui/display';
import { Field, Input, Textarea } from '@/components/ui/fields';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api, ApiError } from '@/lib/api';
import { useAction, useGet } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import { clock, cn, dateTime, inr, label, phoneText, weekdayDate } from '@/lib/utils';
import { Messages } from '@/public/messages';
import { PayNow } from '~/components/pay';
import { When } from '~/components/when';
import { useConfig, useTitle } from '~/lib/site';
import type { BookingDetail, Service } from '~/lib/types';

const SAYS: Record<string, string> = {
  requested: 'We have your request and will confirm it soon.', pending_confirmation: 'We are checking the details and will confirm soon.', confirmed: 'Your visit is confirmed. We are choosing the right person for it.',
  provider_assigned: '{name} will do this job.', in_progress: 'The work is under way.', completed: 'This job is finished.', cancelled: 'This booking was cancelled.', rejected: 'We could not take this booking.',
};
const STEPS = ['requested', 'confirmed', 'provider_assigned', 'in_progress', 'completed'];

export default function BookingPage() {
  const { id } = useParams(), { t, lang } = useI18n(), ask = useConfirm(), c = useConfig(), [params, setParams] = useSearchParams();
  const { data: b, error, refetch } = useQuery({ queryKey: ['/customer/bookings', id, lang], queryFn: () => api.get<BookingDetail>(`/customer/bookings/${id}?lang=${lang}`), refetchInterval: (q) => (['requested', 'pending_confirmation', 'confirmed'].includes(q.state.data?.status ?? '') ? 5000 : 30_000) });
  const [moving, setMoving] = useState(false), [problem, setProblem] = useState(false);
  const cancel = useAction((reason: string) => api.post(`/customer/bookings/${id}/cancel`, { reason }), { success: 'Booking cancelled' });
  useTitle(b?.code);
  if (error && !b) return <div className="wrap py-10">{error instanceof ApiError && error.status < 500 && error.status > 0 ? <Empty icon={<SearchX />} title={t('We could not find this booking')} action={<Button asChild variant="outline"><Link to="/bookings">{t('My bookings')}</Link></Button>}>{t('It may belong to a different account.')}</Empty> : <ErrorState error={error} retry={() => refetch()} />}</div>;
  if (!b) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const ended = ['cancelled', 'rejected'].includes(b.status), at = STEPS.indexOf(b.status === 'pending_confirmation' ? 'requested' : b.status);
  const when = (s: string) => b.history.findLast((h) => h.to === s && h.event !== 'rescheduled')?.at;
  return <div className="wrap max-w-[1000px] pt-6">
    <Link to="/bookings" className="text-sm text-muted hover:text-brand">← {t('My bookings')}</Link>
    {b.advanceWaiting ? <section className="mt-4 rounded-panel border-2 border-brand p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Pay {amount} to book', { amount: inr(b.payNow || b.advance) })}</h2><p className="mt-1.5 text-sm">{t('Then we call the people near you at once.')} {t('It is part of your final bill, not extra.')}{(b.total ?? 0) > b.advance && ` ${t('After the work you pay {amount}.', { amount: inr(b.total! - b.advance) })}`}</p><div className="max-w-sm">{b.payNow > 0 && <PayNow b={b} start={!!params.get('pay')} />}</div><p className="mt-3 text-xs text-muted">{t('If it is not paid within 30 minutes, this booking is removed.')}</p></section>
      : b.status === 'provider_assigned' && b.provider ? <div role="status" className="mt-4 flex items-start gap-3 rounded-panel bg-brand-soft p-5 text-brand-deep"><PartyPopper className="mt-0.5 size-6 shrink-0 text-brand" /><div><p className="text-lg font-semibold">{t('Hurray! {name} accepted your booking', { name: b.provider.name })}</p><p className="mt-0.5 text-sm">{t('We are coming on {when}.', { when: `${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}` })}</p></div></div>
      : b.calling && <div role="status" className="mt-4 flex items-center gap-4 rounded-panel border border-brand/40 p-5"><span className="relative grid size-11 shrink-0 place-items-center"><span className="absolute inset-0 rounded-full bg-brand/20 motion-safe:animate-ping" /><span className="relative grid size-11 place-items-center rounded-full bg-brand text-white"><BellRing className="size-5" /></span></span><div><p className="text-lg font-semibold">{t('Calling people near you')}</p><p className="mt-0.5 text-sm text-muted">{t('We tell you as soon as someone accepts. You can close this page.')}</p></div></div>}
    {!b.advanceWaiting && params.get('new') && !b.calling && ['requested', 'confirmed'].includes(b.status) && <div role="status" className="mt-4 flex items-start gap-3 rounded-panel bg-brand-soft p-4 text-sm text-brand-deep"><CircleCheck className="mt-0.5 size-5 shrink-0 text-brand" /><p className="flex-1"><span className="font-semibold">{t(b.status === 'requested' ? 'Your request is in.' : 'You are booked.')}</span> {t('Your booking number is {code}. You can follow it on this page.', { code: b.code })}</p><button type="button" className="font-medium hover:underline" onClick={() => setParams({}, { replace: true })}>{t('Close')}</button></div>}
    <div className="mt-4 flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[26px] font-semibold leading-tight tracking-tight md:text-[30px]">{b.serviceName}</h1><p className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted"><Status value={b.status} /><span className="tnum">{b.code}</span></p></div>
      <div className="flex flex-wrap gap-2">{b.canReschedule && b.service.published && <Button variant="outline" onClick={() => setMoving(true)}>{t('Change time')}</Button>}
        {b.canCancel && <Button variant="dangerOutline" onClick={() => ask({ title: t('Cancel this booking?'), body: b.cancelFee > 0 ? t('It is close to the visit, so a late cancellation fee of {fee} applies.', { fee: inr(b.cancelFee) }) : t('There is no fee for cancelling now.'), confirm: t('Cancel booking'), keep: t('Keep booking'), danger: true, reason: { label: t('Why are you cancelling?'), required: true }, run: (r) => cancel.mutateAsync(r) })}>{t('Cancel booking')}</Button>}
        {b.service.published && ['completed', 'cancelled', 'rejected'].includes(b.status) && <Button asChild variant="outline"><Link to={`/book/${b.service.slug}`}>{t('Book again')}</Link></Button>}</div></div>
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="min-w-0 space-y-6">
      <section className="rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t(b.advanceWaiting ? 'Waiting for your payment.' : SAYS[b.status] ?? label(b.status), { name: b.provider?.name ?? t('Our professional') })}</h2>{b.cancelReason && <p className="mt-1.5 text-sm text-muted">{b.cancelReason}</p>}{ended && b.cancellationFee > 0 && <p className="mt-1.5 text-sm">{t('Late cancellation fee: {fee}', { fee: inr(b.cancellationFee) })}</p>}
        {!ended && <ol className="mt-6">{STEPS.map((s, i) => { const done = i <= at; return <li key={s} aria-current={i === at ? 'step' : undefined} className="relative flex gap-4 pb-6 last:pb-0">{i < STEPS.length - 1 && <span className={cn('absolute left-[11px] top-6 h-[calc(100%-24px)] w-0.5', i < at ? 'bg-brand' : 'bg-line')} />}
          <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2', done ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white')}>{done && <Check className="size-3.5" strokeWidth={3} />}</span><div className="min-w-0"><p className={cn('text-sm', done ? 'font-medium' : 'text-muted')}>{t(label(s))}</p>{done && when(s) && <p className="text-xs text-muted">{dateTime(when(s))}</p>}</div></li>; })}</ol>}</section>
      {b.provider && !ended && <section className="flex flex-wrap items-center gap-4 rounded-panel border p-5"><Avatar name={b.provider.name} src={b.provider.photoUrl} size={52} /><div className="min-w-0 flex-1"><p className="text-xs text-muted">{t(b.status === 'completed' ? 'Work done by' : 'Coming to you')}</p><p className="text-base font-semibold">{b.provider.name}</p>{b.provider.ratingAvg > 0 && <Rating value={b.provider.ratingAvg} />}</div>{b.provider.phone && <Button asChild variant="soft"><a href={`tel:+91${b.provider.phone}`}><Phone />{phoneText(b.provider.phone)}</a></Button>}</section>}
      {b.status === 'completed' && <Review b={b} />}
      <Messages id={b.id} list={b.messages} />
    </div>
    <aside className="space-y-6"><section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Details')}</h2><dl className="mt-2 text-sm"><Info label={t('Date')}>{weekdayDate(b.scheduledDate)}</Info><Info label={t('Time')}>{clock(b.startTime)}</Info>{(b.address || b.place) && <Info label={t('Address')}>{[b.address, b.place].filter(Boolean).join(', ')}</Info>}{b.customerNotes && <Info label={t('Your notes')}><span className="whitespace-pre-line font-normal">{b.customerNotes}</span></Info>}</dl></section>
      <section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Price')}</h2>{b.price == null ? <p className="mt-2 text-sm text-muted">{t('We send you a price after seeing the details.')}</p> : <dl className="mt-2 text-sm"><Info label={t('Price')}>{inr(b.price)}</Info>{b.discount > 0 && <Info label={t('Discount')}>−{inr(b.discount)}</Info>}<Info label={t('Total')}>{inr(b.total)}</Info>{b.paid > 0 && b.paid < (b.total ?? 0) && !ended && <><Info label={t('Advance paid')}>−{inr(b.paid)}</Info><Info label={t('Left to pay')}><b className="font-semibold">{inr(b.total! - b.paid)}</b></Info></>}{(b.status === 'completed' || b.paymentStatus !== 'unpaid') && <Info label={t('Payment')}><Status value={b.paymentStatus} /></Info>}</dl>}{b.payNow > 0 && !b.advanceWaiting && <PayNow b={b} />}</section>
      <section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Something wrong?')}</h2>{b.issues.length > 0 && <ul className="mt-3 space-y-3">{b.issues.map((i) => <li key={i.id} className="text-sm"><div className="flex items-start justify-between gap-3"><span className="font-medium">{i.subject}</span><Status value={i.status} /></div>{i.resolution && <p className="mt-1 text-muted">{i.resolution}</p>}</li>)}</ul>}<Button variant="outline" className="mt-3 w-full" onClick={() => setProblem(true)}>{t('Report a problem')}</Button>{c?.supportPhone && <a href={`tel:${c.supportPhone}`} className="mt-3 flex items-center justify-center gap-2 text-sm text-muted hover:text-brand"><Phone className="size-4" />{c.supportPhone}</a>}</section></aside></div>
    {moving && <Move b={b} close={() => setMoving(false)} />}{problem && <Problem id={b.id} close={() => setProblem(false)} />}
  </div>;
}
function Move({ b, close }: { b: BookingDetail; close: () => void }) {
  const { t, lang } = useI18n(), [date, setDate] = useState(''), [time, setTime] = useState(''), [err, setErr] = useState('');
  const { data: s, error, refetch } = useGet<Service>(`/public/services/${b.service.slug}?lang=${lang}`);
  const save = useAction(() => api.post(`/customer/bookings/${b.id}/reschedule`, { scheduledDate: date, startTime: time }), { success: 'Visit moved', onSuccess: close, onError: (e) => { const m = Object.values(e.fields)[0]; if (m) setErr(m); return !!m; } });
  return <Dialog open onClose={close} title={t('Change time')} description={t('Now: {when}', { when: `${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}` })} className="max-w-2xl" footer={<><Button variant="outline" onClick={close}>{t('Keep current time')}</Button><Button disabled={!time} loading={save.isPending} onClick={() => save.mutate()}>{t('Move visit')}</Button></>}>
    {error ? <ErrorState error={error} retry={() => refetch()} /> : !s ? <DetailSkeleton /> : <When slug={s.slug} availability={s.availability} rules={s.rules} date={date} time={time} timeError={err} onChange={(d, x) => { setDate(d); setTime(x); setErr(''); }} />}</Dialog>;
}
function Problem({ id, close }: { id: string; close: () => void }) {
  const t = useT(), [subject, setSubject] = useState(''), [description, setDescription] = useState(''), [tried, setTried] = useState(false);
  const save = useAction(() => api.post('/customer/issues', { subject: subject.trim(), description: description.trim(), bookingId: id }), { success: 'Sent. We will get back to you.', onSuccess: close });
  return <Dialog open onClose={close} title={t('Report a problem')} description={t('Our support team reads every report.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={save.isPending} onClick={() => { setTried(true); if (subject.trim()) save.mutate(); }}>{t('Send report')}</Button></>}>
    <div className="space-y-4"><Field label={t('What went wrong?')} required error={tried && !subject.trim() ? 'This is required' : undefined}>{(a) => <Input {...a} value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} />}</Field><Field label={t('More details')}>{(a) => <Textarea {...a} rows={5} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} />}</Field></div></Dialog>;
}
function Review({ b }: { b: BookingDetail }) {
  const t = useT(), [rating, setRating] = useState(0), [comment, setComment] = useState('');
  const save = useAction(() => api.post(`/customer/bookings/${b.id}/review`, { rating, comment: comment.trim() }), { success: 'Thank you for your review' });
  if (b.review) return <section className="rounded-panel border p-5"><h2 className="text-lg font-semibold">{t('Your review')}</h2><div className="mt-2"><Stars value={b.review.rating} /></div>{b.review.comment && <p className="mt-2 text-sm">{b.review.comment}</p>}{b.review.adminResponse && <p className="mt-3 rounded-lg bg-canvas px-3 py-2 text-sm text-muted">{b.review.adminResponse}</p>}</section>;
  return <section className="rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('How did it go?')}</h2>
    <div role="radiogroup" aria-label={t('Rating')} className="mt-3 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={t('{n} out of 5', { n })} onClick={() => setRating(n)} className="rounded p-1"><Star className={cn('size-8 transition-colors', n <= rating ? 'fill-[#d69a2d] text-[#d69a2d]' : 'text-line-strong hover:text-[#d69a2d]')} /></button>)}</div>
    <Field label={t('Anything to add? (optional)')} className="mt-4">{(a) => <Textarea {...a} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />}</Field><Button className="mt-4" disabled={!rating} loading={save.isPending} onClick={() => save.mutate()}>{t('Send review')}</Button></section>;
}
