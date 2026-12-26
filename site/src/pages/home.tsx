import { ArrowRight, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { CategoryIcon } from '@/components/icons';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { ErrorState, Muggu, Skeleton } from '@/components/ui/display';
import { qs } from '@/lib/api';
import { useGet, useList } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { cn, date, inr } from '@/lib/utils';
import { Grid } from '~/components/service-card';
import { useCategories, usePlace, useTitle } from '~/lib/site';
import type { Card, Category, Promotion } from '~/lib/types';

const countIn = (all: Category[], c: Category): number => c.serviceCount + all.filter((x) => x.parentId === c.id).reduce((n, x) => n + countIn(all, x), 0);

export default function Home() {
  const { t, lang } = useI18n(), go = useNavigate(), { place, setPlace } = usePlace();
  const [term, setTerm] = useState('');
  const cats = useCategories();
  const home = useGet<{ promotions: Promotion[] }>(`/public/home?lang=${lang}`);
  const popular = useList<Card>('/public/services', qs({ popular: true, locationId: place?.id, lang, pageSize: 6 }));
  useTitle();
  const search = (e: FormEvent) => { e.preventDefault(); go(`/services${qs({ search: term.trim() })}`); };
  const roots = (cats.data ?? []).filter((c) => !c.parentId).map((c) => ({ ...c, n: countIn(cats.data!, c) })).filter((c) => c.n > 0);
  return <>
    <section className="relative overflow-hidden bg-brand-soft">
      <div className="absolute inset-y-0 right-0 hidden w-1/2 text-brand/15 [mask-image:linear-gradient(to_right,transparent,black_60%)] md:block"><Muggu cell={56} /></div>
      <div className="wrap relative py-12 md:py-20">
        <h1 className="max-w-xl text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-brand-deep md:text-[46px]">{t('Get things fixed at home, by people near you')}</h1>
        <p className="mt-4 max-w-md text-base text-[#3f5546]">{t('See the price, choose a time that suits you and book. We send someone from your area.')}</p>
        <form onSubmit={search} role="search" className="mt-8 grid max-w-3xl gap-2 rounded-[14px] border bg-white p-2 md:grid-cols-[1fr_260px_auto]">
          <label className="relative"><span className="sr-only">{t('What do you need?')}</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('What do you need? Try tap or cleaning')} className="h-control w-full rounded-control bg-transparent pl-9 pr-3 text-sm outline-none placeholder:text-[#7b8a81] focus-visible:ring-2 focus-visible:ring-brand/30" /></label>
          <Picker source="place" value={place} onChange={setPlace} placeholder={t('Your village, town or city')} />
          <Button type="submit" className="px-6">{t('Search')}</Button>
        </form>
      </div>
    </section>

    <section className="wrap pt-14" aria-labelledby="cats"><h2 id="cats" className="text-[22px] font-semibold">{t('What do you need done?')}</h2>
      {cats.error ? <ErrorState error={cats.error} retry={() => cats.refetch()} /> : <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{!cats.data ? [1, 2, 3, 4, 5, 6, 7, 8].map((i) => <li key={i}><Skeleton className="h-20 rounded-panel" /></li>)
        : roots.map((c) => <li key={c.id}><Link to={`/services?categoryId=${c.id}`} className="group flex h-full items-center gap-3 rounded-panel border p-3.5 transition-colors hover:border-brand/50 sm:p-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><CategoryIcon name={c.icon} className="size-5" /></span>
          <span className="min-w-0"><span className="block text-sm font-medium leading-snug group-hover:text-brand">{c.name}</span><span className="tnum block text-xs text-muted">{t(c.n === 1 ? '{n} service' : '{n} services', { n: c.n })}</span></span></Link></li>)}</ul>}
    </section>

    {!!home.data?.promotions.length && <section className="wrap pt-14" aria-labelledby="offers"><h2 id="offers" className="text-[22px] font-semibold">{t('Offers right now')}</h2>
      <ul className={cn('mt-5 grid gap-4', home.data.promotions.length > 1 && 'md:grid-cols-2')}>{home.data.promotions.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-5 rounded-panel bg-brand-soft p-5 sm:flex-nowrap">
        {p.bannerUrl ? <img src={p.bannerUrl} alt="" className="size-20 rounded-lg object-cover" /> : p.discountValue != null && <p className="tnum shrink-0 text-[30px] font-semibold leading-none tracking-tight text-brand-deep">{p.discountType === 'percent' ? `${p.discountValue}%` : inr(p.discountValue)}<span className="mt-1 block text-sm font-medium tracking-normal">{t('off')}</span></p>}
        <div className="min-w-0 flex-1"><h3 className="text-base font-semibold">{p.name}</h3>{p.description && <p className="mt-0.5 text-sm text-[#3f5546]">{p.description}</p>}<p className="mt-1.5 text-xs text-[#4f6456]">{[p.minOrder > 0 && t('On bookings of {amount} or more', { amount: inr(p.minOrder) }), t('Until {date}', { date: date(p.endsAt) })].filter(Boolean).join(' · ')}</p></div>
        <Button asChild variant="outline"><Link to={`/services${p.allServices ? '' : `?ids=${p.serviceIds.join(',')}`}`}>{t('See services')}</Link></Button></li>)}</ul></section>}

    <section className="wrap pt-14" aria-labelledby="popular"><div className="mb-5 flex items-end justify-between gap-4"><h2 id="popular" className="text-[22px] font-semibold">{place ? t('Often booked in {place}', { place: place.name }) : t('Often booked')}</h2><Link to="/services" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:text-brand-deep">{t('All services')}<ArrowRight className="size-4" /></Link></div>
      {popular.error ? <ErrorState error={popular.error} retry={() => popular.refetch()} /> : popular.data?.data.length === 0 ? <p className="text-sm text-muted">{t('Nothing here yet for this place. See all services instead.')}</p> : <Grid list={popular.data?.data} />}
    </section>

    <section className="wrap pt-16" aria-labelledby="how"><div className="grid gap-8 border-t pt-10 lg:grid-cols-[280px_1fr]"><h2 id="how" className="text-[22px] font-semibold">{t('What happens after you book')}</h2>
      <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">{[['We confirm it', 'You see on your booking page when we have confirmed the visit.'], ['You see who is coming', 'Their name, rating and phone number show up once someone is assigned.'], ['Plans can change', 'Move or cancel a booking yourself, within the limits shown on each service.'], ['No online payment', 'Booking costs nothing online. The price is shown before you book.']].map(([a, b]) => <div key={a}><dt className="font-medium">{t(a!)}</dt><dd className="mt-1 text-sm text-muted">{t(b!)}</dd></div>)}</dl></div></section>
  </>;
}
