import { Clock, SearchX, Store, Zap } from '@/components/pictures';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Badge, DetailSkeleton, Empty, ErrorState, Skeleton } from '@/components/ui/display';
import { SearchInput } from '@/components/ui/fields';
import { ApiError, qs } from '@/lib/api';
import { useGet, useList } from '@/lib/hooks';
import { useI18n, useT, type T } from '@/lib/i18n';
import { clock, cn, inr, price } from '@/lib/utils';
import { BasketBar, Step } from '~/components/basket';
import { Photo } from '~/components/service-card';
import { inBasket } from '~/lib/basket';
import { usePlace, useTitle } from '~/lib/site';
import type { Card, Stall } from '~/lib/types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const stuck = (x: Stall) => (x.brings === 'area' ? 'Does not deliver here yet' : x.brings === 'nobody' ? 'No delivery at this hour' : null);
const hours = (x: Stall, t: T) => (!x.isOpen ? t('Closed for now') : x.openNow && stuck(x) ? t(stuck(x)!) : x.openNow ? t('Open until {time}', { time: clock(x.closesAt) }) : t('Opens at {time}', { time: clock(x.opensAt) }));
const State = ({ x }: { x: Stall }) => { const t = useT(); return <Badge tone={x.openNow && !stuck(x) ? 'green' : x.isOpen ? 'amber' : 'gray'} className="px-3 py-1 text-xs">{hours(x, t)}</Badge>; };
export const useStalls = (categoryId?: string) => { const { lang } = useI18n(), { place } = usePlace(); return useGet<Stall[]>(categoryId ? `/public/stalls${qs({ categoryId, locationId: place?.id, lang })}` : null, { staleTime: 30_000, refetchInterval: 60_000 }); };

/** The shops of a delivery group, each with its photo, a few of its things, and whether it is open. */
export function Stalls({ categoryId }: { categoryId: string }) {
  const t = useT(), q = useStalls(categoryId), box = 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3';
  if (q.error && !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <ul className={box}>{[1, 2, 3].map((n) => <li key={n}><Skeleton className="h-64 rounded-panel" /></li>)}</ul>;
  if (!q.data.length) return <div className="rounded-panel border"><Empty icon={<Store />} title={t('No shops here yet')} /></div>;
  return <ul className={box}>{q.data.map((x) => <li key={x.id}><Link to={`/stalls/${x.id}`} className="group flex h-full flex-col overflow-hidden rounded-panel bg-white shadow-card transition-shadow duration-200 hover:shadow-lift">
    <span className="relative block"><Photo src={x.photoUrl} icon={x.categoryIcon} className={cn('aspect-[16/9] w-full', !x.isOpen && 'opacity-60')} /><span className="absolute bottom-3 left-3"><State x={x} /></span></span>
    <span className="flex flex-1 flex-col gap-1 p-4"><b className="text-lg font-semibold leading-snug group-hover:text-brand">{x.name}</b><span className="truncate text-sm text-muted">{x.names.join(', ')}</span><span className="tnum mt-auto pt-1 text-sm font-medium text-bronze">{[t(x.itemCount === 1 ? '{n} item' : '{n} items', { n: x.itemCount }), x.minOrder > 0 && t('Orders from {amount}', { amount: inr(x.minOrder) })].filter(Boolean).join(' • ')}</span></span></Link></li>)}</ul>;
}
export default function StallPage() {
  const { id } = useParams(), { t, lang } = useI18n(), { place } = usePlace(), [term, setTerm] = useState(''), find = term.trim().toLowerCase(), [page, setPage] = useState(1);
  const { data: x, error, refetch } = useGet<Stall>(`/public/stalls/${id}${qs({ locationId: place?.id, lang })}`, { refetchInterval: 60_000 }), q = useList<Card>('/public/services', qs({ stallId: id, locationId: place?.id, lang, sort: 'name', search: find.length > 1 ? find : undefined, pageSize: 100, page: find.length > 1 ? 1 : page }));
  useTitle(x?.name);
  if (error && !x) return <div className="wrap py-10">{error instanceof ApiError && error.status === 404 ? <Empty icon={<Store />} title={t('This shop does not deliver to you now')} action={<Button asChild variant="outline"><Link to="/">{t('Home')}</Link></Button>} /> : <ErrorState error={error} retry={() => refetch()} />}</div>;
  if (!x) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const list = [...(q.data?.data ?? [])].sort((a, b) => Number(a.inStock === false) - Number(b.inStock === false)), total = q.data?.meta.total ?? 0, pages = find.length > 1 ? 1 : Math.ceil(total / 100);
  return <div className="wrap max-w-[960px] pb-16 pt-6"><nav aria-label={t('You are here')} className="text-xs text-muted"><Link to="/" className="hover:text-brand">{t('Home')}</Link> / <Link to={`/services?categoryId=${x.categoryId}`} className="hover:text-brand">{x.categoryName}</Link></nav>
    <header className="mt-4 overflow-hidden rounded-panel bg-white shadow-card sm:flex"><Photo src={x.photoUrl} icon={x.categoryIcon} className="aspect-[16/9] w-full shrink-0 sm:aspect-auto sm:w-72" /><div className="min-w-0 flex-1 space-y-2.5 p-5 sm:p-6"><h1 className="text-[26px] font-semibold leading-tight tracking-tight">{x.name}</h1>{x.description && <p className="text-sm text-muted">{x.description}</p>}<div className="flex flex-wrap items-center gap-2"><State x={x} />{x.openNow && !stuck(x) && <Badge tone="gray" className="gap-1 px-3 py-1 text-xs"><Zap className="size-3.5" />{t('Instant delivery')}</Badge>}</div><p className="tnum flex flex-wrap items-center gap-x-2 text-sm text-muted"><Clock className="size-4" />{clock(x.opensAt)} – {clock(x.closesAt)}{x.daysOff.length > 0 && <span>• {t('Closed on {days}', { days: x.daysOff.map((d) => t(DAYS[d]!)).join(', ') })}</span>}</p>{x.minOrder > 0 && <p className="tnum text-sm font-medium text-bronze">{t('Orders from {amount}', { amount: inr(x.minOrder) })}</p>}</div></header>
    {!x.isOpen ? <p role="status" className="mt-4 rounded-panel bg-danger-soft p-4 text-sm text-danger"><b className="block font-semibold">{t('This shop is closed for now')}</b>{t('You can look around. Please order when it opens again.')}</p> : !x.openNow && <p role="status" className="mt-4 rounded-panel border border-sand-line bg-sand p-4 text-sm text-gold-ink">{t('It is closed now. You can fill your basket and order when it opens.')}</p>}
    {x.openNow && stuck(x) && <p role="status" className="mt-4 rounded-panel border border-sand-line bg-sand p-4 text-sm text-gold-ink"><b className="block font-semibold">{t(stuck(x)!)}</b>{t('You can look around, but we cannot bring an order to you right now.')}</p>}
    {(total > 6 || !!term) && <div className="mt-6"><SearchInput value={term} onChange={setTerm} placeholder={t('Search in this shop')} /></div>}
    {q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !q.data ? <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-32 rounded-panel" />)}</div> : !list.length ? <Empty icon={<SearchX />} title={t('No matches')} />
      : <ul className={cn('mt-6 grid grid-cols-1 gap-3 md:grid-cols-2', q.isPlaceholderData && 'opacity-60')}>{list.map((s) => <li key={s.id} className="flex gap-4 rounded-panel border bg-white p-3.5"><Link to={`/services/${s.slug}`} className="group min-w-0 flex-1 space-y-1 pt-0.5"><b className="block font-semibold leading-snug group-hover:text-brand">{s.name}</b><span className="tnum block font-semibold text-brand">{price(s.pricing, t)}</span>{s.shortDescription && s.shortDescription !== s.name && <span className="line-clamp-2 text-sm text-muted">{s.shortDescription}</span>}</Link><div className="w-32 shrink-0 space-y-2"><Photo src={s.thumbnailUrl} icon={s.categoryIcon} className={cn('aspect-[4/3] w-full rounded-[10px]', s.inStock === false && 'opacity-50')} />{x.isOpen && inBasket(s) && <Step s={s} />}</div></li>)}</ul>}
    {pages > 1 && <nav aria-label={t('Pages')} className="mt-8 flex items-center justify-center gap-4"><Button variant="outline" disabled={page <= 1} onClick={() => { setPage(page - 1); scrollTo(0, 0); }}>{t('Previous')}</Button><span className="tnum text-sm text-muted">{t('Page {n} of {total}', { n: page, total: pages })}</span><Button variant="outline" disabled={page >= pages} onClick={() => { setPage(page + 1); scrollTo(0, 0); }}>{t('Next')}</Button></nav>}
    <BasketBar group={id} className="bottom-20 md:bottom-6" /></div>;
}
