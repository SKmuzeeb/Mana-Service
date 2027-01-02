import { ChevronRight, CalendarClock, Check, Clock, MapPin, Phone, RotateCcw, SearchX, ShieldCheck, Store, Zap } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Thumb } from '@/components/icons';
import { ReviewCard } from '@/components/review-card';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState, Rating } from '@/components/ui/display';
import { ApiError } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { goldButton } from '@/public/brand';
import { useI18n } from '@/lib/i18n';
import { clock, cn, price } from '@/lib/utils';
import { step } from '~/lib/steps';
import { duration, useConfig, useTitle, useWhere } from '~/lib/site';
import { VisitFirst } from '~/components/mix';
import { Step } from '~/components/basket';
import { inBasket, useBaskets } from '~/lib/basket';
import type { Service } from '~/lib/types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export default function ServicePage() {
  const { slug } = useParams(), { t, lang } = useI18n(), where = useWhere(), c = useConfig();
  const { data: s, error, refetch } = useGet<Service>(`/public/services/${slug}?lang=${lang}`);
  const [shot, setShot] = useState(0), [hold, setHold] = useState(false), filled = useBaskets(), go = useNavigate();
  useTitle(s?.seoTitle || s?.name);
  useEffect(() => { if (s) step('service', s.id); }, [s?.id]); // eslint-disable-line
  if (error) return <div className="wrap py-10">{error instanceof ApiError && error.status === 404 ? <Empty icon={<SearchX />} title={t('This service is not available')} action={<Button asChild variant="outline"><Link to="/services">{t('See all services')}</Link></Button>}>{t('It may have been removed or renamed.')}</Empty> : <ErrorState error={error} retry={() => refetch()} />}</div>;
  if (!s) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const r = s.rules, shots = [...new Set([s.thumbnailUrl, ...s.gallery].filter(Boolean))] as string[];
  const days = [1, 2, 3, 4, 5, 6, 0].map((d) => { const x = s.availability.filter((a) => a.weekday === d); return { d, text: x.length ? `${clock(x[0]!.startTime)} – ${clock(x.at(-1)!.endTime)}` : t('Closed') }; });
  const rules = s.kind === 'goods' ? [t('We bring it right away. There is no time to choose.'), !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 && r.cancellationWindowHours > 0 ? t('Cancel free until somebody takes your order. After that the fee is {p}% of the price.', { p: r.cancellationFeePercent }) : t('Cancel free until your order reaches you.')] : [
    r.rescheduleAllowed ? t('Change the time up to {h} hours before the visit.', { h: r.rescheduleWindowHours }) : t('The time cannot be changed online after booking.'),
    !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 ? t('Cancel free up to {h} hours before a confirmed visit. After that the fee is {p}% of the price.', { h: r.cancellationWindowHours, p: r.cancellationFeePercent }) : t('Cancel free at any time before work starts.'),
    s.confirmationType === 'instant' ? t('Confirmed as soon as you book.') : t('We confirm each booking ourselves, then assign someone.'),
  ];
  const book = inBasket(s) ? <Step s={s} wide /> : s.onlineBooking ? <Button size="lg" className={cn(goldButton, 'w-full')} onClick={() => (Object.keys(filled).length ? setHold(true) : go(`/book/${s.slug}`))}>{t(s.kind === 'goods' ? 'Order now' : 'Book this service')}</Button>
    : c?.supportPhone ? <Button asChild size="lg" className="w-full"><a href={`tel:${c.supportPhone}`}><Phone />{t('Call to book')}</a></Button> : <p className="text-sm text-muted">{t('This service cannot be booked online yet.')}</p>;
  return <div className="wrap pt-6">{hold && <VisitFirst onClose={() => setHold(false)} onBook={() => go(`/book/${s.slug}`)} />}
    <nav aria-label={t('You are here')} className="text-xs text-muted"><Link to="/services" className="hover:text-brand">{t('Services')}</Link> / <Link to={`/services?categoryId=${s.categoryId}`} className="hover:text-brand">{s.categoryName}</Link></nav>
    <div className="mt-5 grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="flex gap-4">{!shots.length && <Thumb src={s.thumbnailUrl} icon={s.categoryIcon} className="size-16 rounded-panel" />}<div className="min-w-0"><h1 className="text-[26px] font-semibold leading-tight tracking-tight md:text-[32px]">{s.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">{s.ratingCount > 0 ? <a href="#reviews"><Rating value={s.ratingAvg} count={s.ratingCount} /></a> : <span>{t('No reviews yet')}</span>}{s.durationMinutes && s.kind !== 'goods' && <span className="inline-flex items-center gap-1.5"><Clock className="size-4" />{t('About {time}', { time: duration(s.durationMinutes, t) })}</span>}<span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{s.kind === 'goods' && s.serviceType === 'home' ? t('Brought to your home') : where(s.serviceType)}</span></div></div></div>
        {shots.length > 0 && <div className="mt-6"><img src={shots[shot] ?? shots[0]} alt={s.name} className="aspect-[16/9] w-full rounded-panel border object-cover" />{shots.length > 1 && <div className="mt-2 flex gap-2 overflow-x-auto">{shots.map((u, i) => <button key={u} type="button" onClick={() => setShot(i)} aria-label={t('Show picture {n}', { n: i + 1 })} aria-pressed={i === shot} className="shrink-0 rounded-lg border-2 border-transparent aria-pressed:border-brand"><img src={u} alt="" className="h-14 w-20 rounded-md object-cover" /></button>)}</div>}</div>}
        {s.stallId && <Link to={`/stalls/${s.stallId}`} className="mt-6 flex items-center gap-3 rounded-panel border p-4 hover:border-brand/50"><Store className="size-6 text-bronze" /><span className="min-w-0 flex-1"><span className="block text-xs text-muted">{t('Sold by')}</span><b className="font-semibold">{s.stallName}</b></span><ChevronRight className="size-5 text-muted" /></Link>}
        <p className="mt-6 max-w-[65ch] whitespace-pre-line text-base leading-relaxed">{s.description || s.shortDescription}</p>
        {!!s.inclusions?.length && <section className="mt-9"><h2 className="text-lg font-semibold">{t("What's included")}</h2><ul className="mt-3 grid gap-2.5 sm:grid-cols-2">{s.inclusions.map((x) => <li key={x} className="flex gap-2.5 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-brand" />{x}</li>)}</ul></section>}
        {s.kind !== 'goods' && !!c?.redoDays && <section className="mt-9 flex items-center gap-4 rounded-panel bg-brand-soft p-5 text-brand-deep"><ShieldCheck className="size-8 shrink-0 text-brand" /><div><h2 className="text-base font-semibold">{t('Free redo for {n} days', { n: c.redoDays })}</h2><p className="mt-0.5 text-sm">{t('If the work is not good, tell us within {n} days. We come back and do it again for free.', { n: c.redoDays })}</p></div></section>}
        {s.bookingRequirements && <section className="mt-9"><h2 className="text-lg font-semibold">{t(s.kind === 'goods' ? 'Good to know' : 'Before the visit')}</h2><p className="mt-2 max-w-[65ch] text-sm">{s.bookingRequirements}</p></section>}
        <section className="mt-9"><h2 className="text-lg font-semibold">{t('Hours')}</h2><dl className="mt-3 max-w-sm text-sm">{days.map(({ d, text }) => <div key={d} className="flex justify-between border-b py-2 last:border-0"><dt>{t(DAYS[d]!)}</dt><dd className="tnum text-muted">{text}</dd></div>)}</dl></section>
        <section id="reviews" className="mt-9"><h2 className="text-lg font-semibold">{t('Reviews')}</h2>{!s.reviews.length ? <p className="mt-2 text-sm text-muted">{t('Nobody has reviewed this service yet.')}</p> : <div className="mt-3"><ReviewCard title={<Rating value={s.ratingAvg} count={s.ratingCount} />} list={s.reviews} count={s.ratingCount} path={`/public/services/${slug}/reviews?lang=${lang}`} by={c?.businessName} /></div>}</section>
      </div>
      <aside className="hidden lg:block"><div className="sticky top-24 rounded-panel border p-5"><p className="tnum text-[26px] font-semibold tracking-tight">{price(s.pricing, t)}</p><PriceNote s={s} /><div className="mt-5">{book}</div>
        <ul className="mt-5 space-y-3 border-t pt-5 text-sm text-muted">{rules.map((x, i) => <li key={x} className="flex gap-2.5">{i === 0 && s.kind === 'goods' ? <Zap className="mt-0.5 size-4 shrink-0" /> : i === 0 ? <RotateCcw className="mt-0.5 size-4 shrink-0" /> : i === 1 ? <CalendarClock className="mt-0.5 size-4 shrink-0" /> : <Check className="mt-0.5 size-4 shrink-0" />}{x}</li>)}</ul></div></aside>
      <ul className="space-y-2 rounded-panel border p-4 text-sm text-muted lg:hidden">{rules.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
    <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-4 border-t bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"><p className="tnum shrink-0 text-base font-semibold">{price(s.pricing, t)}</p><div className="flex-1">{book}</div></div>
  </div>;
}
export function PriceNote({ s }: { s: Service }) {
  const { t } = useI18n(); const m = s.pricing?.model;
  const text = m === 'quote' ? 'We send you a price after seeing the details.' : m === 'starting' ? 'The final price depends on the work.' : m === 'range' ? 'The final price depends on the size of the job.' : m === 'hourly' ? 'Minimum {n} hours.' : '';
  return text ? <p className="mt-1 text-sm text-muted">{t(text, { n: s.pricing.minimumHours ?? 1 })}</p> : null;
}
