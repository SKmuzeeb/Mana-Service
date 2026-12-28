import { ArrowRight, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton } from '@/components/ui/display';
import { qs } from '@/lib/api';
import { useGet, useList } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { TwoLinks } from '@/public/two-links';
import { Banners } from '~/components/carousel';
import { ComingSoon, DetectButton, PlaceField } from '~/components/place';
import { Grid, Photo } from '~/components/service-card';
import { useCategories, usePlace, useTitle } from '~/lib/site';
import type { Card, Category, Promotion } from '~/lib/types';

const countIn = (all: Category[], c: Category): number => c.serviceCount + all.filter((x) => x.parentId === c.id).reduce((n, x) => n + countIn(all, x), 0);

export default function Home() {
  const { t, lang } = useI18n(), go = useNavigate(), { place, soon } = usePlace();
  const [term, setTerm] = useState('');
  const cats = useCategories();
  const home = useGet<{ promotions: Promotion[] }>(`/public/home?lang=${lang}`);
  const popular = useList<Card>('/public/services', qs({ popular: true, locationId: place?.id, lang, pageSize: 8 }));
  const here = useList<Card>('/public/services', qs({ locationId: place?.id, lang, pageSize: 1 }), !!place), none = !!place && here.data?.meta.total === 0;
  useTitle(t('Home services in Macherla and Manikonda'));
  const search = (e: FormEvent) => { e.preventDefault(); go(`/services${qs({ search: term.trim() })}`); };
  const roots = (cats.data ?? []).filter((c) => !c.parentId).map((c) => ({ ...c, n: countIn(cats.data!, c) })).filter((c) => c.n > 0);
  return <>
    <section className="rounded-b-[28px] bg-brand">
      <div className="wrap grid items-center gap-10 py-10 md:py-14 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14">
        <div><h1 className="max-w-xl text-[32px] font-semibold leading-[1.15] tracking-[-0.025em] text-white md:text-[46px]">{t('Help at home, from people near you')}</h1>
        <p className="mt-4 max-w-md text-base text-[#cfd3da]">{t('See the price, choose a time that suits you and book. We send someone from your area.')}</p>
        <form onSubmit={search} role="search" className="mt-8 grid max-w-3xl gap-2 rounded-panel bg-white p-2 shadow-card md:grid-cols-[1fr_220px_auto]">
          <label className="relative"><span className="sr-only">{t('What do you need?')}</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('What do you need?')} className="h-control w-full rounded-control bg-transparent pl-9 pr-3 text-sm outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-brand/30" /></label>
          <PlaceField />
          <Button type="submit" className={cn('px-6', goldButton)}>{t('Search')}</Button>
        </form><DetectButton light className="mt-3" />{place && !none && here.data && <span className="ml-4 text-sm text-white/80">{t('{n} services in {place}', { n: here.data.meta.total, place: place.name })}</span>}</div>
        <img src={`${import.meta.env.BASE_URL}welcome.webp`} alt="" width={800} height={800} fetchPriority="high" className="hidden aspect-square w-full rounded-[28px] object-cover shadow-lift lg:block" />
      </div>
    </section>

    {(soon || none) && <div className="wrap pt-8 md:pt-10"><ComingSoon key={place?.id ?? soon?.latitude} soon={soon ?? { name: place!.name, nearest: null }} /></div>}
    {!!home.data?.promotions.length && <Banners list={home.data.promotions} />}

    <section className="wrap pt-10 md:pt-12" aria-labelledby="cats"><h2 id="cats" className="text-[22px] font-semibold">{t('What do you need done?')}</h2>
      {cats.error ? <ErrorState error={cats.error} retry={() => cats.refetch()} /> : <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">{!cats.data ? [1, 2, 3, 4, 5].map((i) => <li key={i}><Skeleton className="aspect-[4/3] rounded-panel" /></li>)
        : roots.map((c, i) => <li key={c.id} className={cn(i === 0 && roots.length % 2 === 1 && 'max-md:col-span-2')}><Link to={`/services?categoryId=${c.id}`} className="group flex h-full flex-col overflow-hidden rounded-panel bg-white shadow-card transition-shadow duration-200 hover:shadow-lift"><Photo src={c.coverUrl} icon={c.icon} className={cn('w-full', i === 0 && roots.length % 2 === 1 ? 'aspect-[4/3] max-md:aspect-[2/1]' : 'aspect-[4/3]')} />
          <span className="p-3 sm:p-3.5"><span className="block text-sm font-semibold leading-snug group-hover:text-brand">{c.name}</span><span className="tnum mt-0.5 block text-xs text-muted">{t(c.n === 1 ? '{n} service' : '{n} services', { n: c.n })}</span></span></Link></li>)}</ul>}
    </section>

    {popular.data?.data.length !== 0 && <section className="wrap pt-14" aria-labelledby="popular"><div className="mb-5 flex items-end justify-between gap-4"><h2 id="popular" className="text-[22px] font-semibold">{place ? t('Often booked in {place}', { place: place.name }) : t('Often booked')}</h2><Link to="/services" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:text-brand-deep">{t('All services')}<ArrowRight className="size-4" /></Link></div>
      {popular.error ? <ErrorState error={popular.error} retry={() => popular.refetch()} /> : <Grid list={popular.data?.data} className="md:grid-cols-3 lg:grid-cols-4" />}
    </section>}

    <section className="wrap pt-16" aria-labelledby="how"><div className="grid gap-8 border-t pt-10 lg:grid-cols-[280px_1fr]"><h2 id="how" className="text-[22px] font-semibold">{t('What happens after you book')}</h2>
      <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">{[['We confirm it', 'You see on your booking page when we have confirmed the visit.'], ['You see who is coming', 'Their name, rating and phone number show up once someone is assigned.'], ['Your start code', 'When they are at your door, tell them the code on your booking. The work can start only with it.'], ['Pay when the work starts', 'The price is shown before you book. After you pay, you get a second code. Give it only when you are happy with the work.']].map(([a, b]) => <div key={a}><dt className="font-medium">{t(a!)}</dt><dd className="mt-1 text-sm text-muted">{t(b!)}</dd></div>)}</dl></div></section>
    <TwoLinks />
  </>;
}
