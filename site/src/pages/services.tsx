import { ArrowRight, SearchX } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { CategoryIcon } from '@/components/icons';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, Skeleton } from '@/components/ui/display';
import { FilterSelect, SearchInput, Select } from '@/components/ui/fields';
import { qs } from '@/lib/api';
import { useDebounced, useGet, useList, useListState } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Banners } from '~/components/carousel';
import { ComingSoon, DetectButton } from '~/components/place';
import { Grid } from '~/components/service-card';
import { Stalls } from './stall';
import { useCategories, usePlace, useTitle, WHERE } from '~/lib/site';
import type { Card, Category, Promotion } from '~/lib/types';

const SIZE = 12, ALL = 100, FEW = 6;
/** Services under the heading of their group: main groups on "All services", smaller groups inside a main group. */
function groups(cats: Category[], list: Card[], root?: string) {
  const top = (id: string): string => { const c = cats.find((x) => x.id === id); return c?.parentId ? top(c.parentId) : id; };
  const under = (id: string): string => { const c = cats.find((x) => x.id === id); return !c?.parentId || c.parentId === root ? id : under(c.parentId); };
  return cats.map((c) => ({ c, list: list.filter((s) => (root ? under(s.categoryId) : top(s.categoryId)) === c.id) })).filter((g) => g.list.length);
}
export default function Services() {
  const { t, lang } = useI18n(), { place, setPlace, soon } = usePlace(), cats = useCategories();
  const { values: v, update } = useListState(), offers = useGet<{ promotions: Promotion[] }>(`/public/home?lang=${lang}`);
  const [term, setTerm] = useState(v.search ?? ''); const search = useDebounced(term);
  useEffect(() => { if (search !== (v.search ?? '')) update({ search: search || undefined }); }, [search]); // eslint-disable-line
  // The home page names a group by its address words, because its id is not the same everywhere.
  useEffect(() => { if (!v.group || !cats.data) return; const c = v.group.split(',').map((g) => cats.data.find((x) => x.slug === g)).find(Boolean); update({ group: undefined, categoryId: v.categoryId ?? c?.id }); }, [v.group, cats.data]); // eslint-disable-line
  const all = cats.data ?? [], current = all.find((c) => c.id === v.categoryId), root = current?.parentId ?? current?.id;
  const [flat, setFlat] = useState(false); // too many services to show in groups on one page
  const grouped = !flat && !v.search && !v.sort && !v.ids && (!v.categoryId || all.some((c) => c.parentId === v.categoryId));
  // A delivery group shows its shops. Without a search, "All" shows the work we do: things from shops are found inside their shop.
  const shops = !v.search && !v.ids && current?.kind === 'goods' ? root : undefined, visits = all.some((c) => c.kind !== 'goods' && c.serviceCount > 0);
  const list = useList<Card>('/public/services', qs({ kind: !v.search && !v.ids && !v.categoryId && visits ? 'visit' : undefined, search: v.search, categoryId: v.categoryId, serviceType: v.serviceType, sort: v.sort, ids: v.ids, page: grouped ? undefined : v.page, locationId: place?.id, lang, pageSize: grouped ? ALL : SIZE }));
  useEffect(() => { if (grouped && (list.data?.meta.total ?? 0) > ALL) setFlat(true); }, [grouped, list.data]);
  useTitle(current?.name ?? t('Services'));
  const total = list.data?.meta.total ?? 0, page = Number(v.page ?? 1), pages = grouped ? 1 : Math.ceil(total / SIZE);
  // Nothing at all in their place, rather than nothing for this search.
  const nowhere = soon ?? (place && list.data && !total && !v.search && !v.categoryId && !v.serviceType && !v.ids ? { name: place.name, nearest: null } : null);
  const clear = () => { setTerm(''); setPlace(null); update({ search: undefined, categoryId: undefined, serviceType: undefined, ids: undefined }); };
  const link = (id: string | undefined, name: string, icon?: string, child = false) => <button key={id ?? 'all'} type="button" aria-pressed={v.categoryId === id} onClick={() => update({ categoryId: id, ids: undefined })}
    className={cn('flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-control border px-3 py-2 text-left text-sm transition-colors lg:w-full lg:whitespace-normal lg:border-transparent', child && 'lg:pl-10', v.categoryId === id ? 'border-brand/40 bg-brand-soft font-medium text-brand-deep' : 'hover:bg-canvas')}>{icon && <CategoryIcon name={icon} className="size-4 shrink-0 text-brand" />}{name}</button>;
  return <>{offers.data && !Object.keys(v).length && !nowhere && <Banners list={offers.data.promotions} />}<div className="wrap pt-8 md:pt-10">
    <h1 className="text-[28px] font-semibold tracking-tight">{current?.name ?? (v.ids ? t('Services in this offer') : t('All services'))}</h1>
    <div className="mt-6 grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-10">
      <nav aria-label={t('Categories')} className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible lg:px-0">
        {!cats.data ? [1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-10 w-32 shrink-0 lg:w-full" />) : <>{link(undefined, t('All services'))}
          {all.filter((c) => !c.parentId).map((c) => [link(c.id, c.name, c.icon), ...(root === c.id ? all.filter((x) => x.parentId === c.id).map((x) => link(x.id, x.name, undefined, true)) : [])])}</>}
      </nav>
      <div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_1fr_auto_auto]">
          <div className="col-span-2 md:col-span-1"><SearchInput value={term} onChange={setTerm} placeholder={t('Search services')} /></div>
          <div className="col-span-2 md:col-span-1"><Picker source="place" value={place} onChange={(p) => { setPlace(p); update({}); }} placeholder={t('Your village, town or city')} /><DetectButton /></div>
          {!shops && <><FilterSelect value={v.serviceType} onChange={(x) => update({ serviceType: x })} all={t('Anywhere')} options={Object.entries(WHERE).map(([value, l]) => ({ value, label: t(l) }))} />
          <Select value={v.sort ?? 'top'} onChange={(x) => update({ sort: x === 'top' ? undefined : x })} aria-label={t('Sort by')} className="min-w-36" options={[{ value: 'top', label: t('Most booked') }, { value: 'price', label: t('Lowest price') }, { value: '-rating', label: t('Best rated') }, { value: 'name', label: t('Name') }]} /></>}
        </div>
        {shops ? <div className="mt-6"><Stalls categoryId={shops} /></div> : <>
        <p className="tnum mb-3 mt-5 h-5 text-sm text-muted" aria-live="polite">{list.data && t(total === 1 ? '{n} service' : '{n} services', { n: total })}{list.data && place && ` ${t('in {place}', { place: place.name })}`}</p>
        {nowhere && <ComingSoon key={nowhere.name} soon={nowhere} className="mb-8" />}
        {list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : nowhere && !total ? null : list.data && !total ? <div className="rounded-panel border"><Empty icon={<SearchX />} title={t('No services match')} action={<Button variant="outline" onClick={clear}>{t('Clear filters')}</Button>}>{t('Try a different word, or remove a filter.')}</Empty></div>
          : <div className={cn('transition-opacity', list.isPlaceholderData && 'opacity-60')}>{grouped && list.data && cats.data ? <div className="space-y-10">{groups(all, list.data.data, v.categoryId).map(({ c, list: some }) => <section key={c.id} aria-labelledby={`g-${c.id}`}>
              <div className="mb-4 flex items-end justify-between gap-4"><h2 id={`g-${c.id}`} className="text-lg font-semibold">{c.name}</h2>{!v.categoryId && some.length > FEW && <button type="button" onClick={() => { update({ categoryId: c.id }); scrollTo(0, 0); }} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:text-brand-deep">{t('See all {n}', { n: some.length })}<ArrowRight className="size-4" /></button>}</div>
              <Grid list={v.categoryId ? some : some.slice(0, FEW)} /></section>)}</div> : <Grid list={list.data?.data} />}</div>}
        {pages > 1 && <nav aria-label={t('Pages')} className="mt-8 flex items-center justify-center gap-4"><Button variant="outline" disabled={page <= 1} onClick={() => { update({ page: String(page - 1) }); scrollTo(0, 0); }}>{t('Previous')}</Button><span className="tnum text-sm text-muted">{t('Page {n} of {total}', { n: page, total: pages })}</span><Button variant="outline" disabled={page >= pages} onClick={() => { update({ page: String(page + 1) }); scrollTo(0, 0); }}>{t('Next')}</Button></nav>}</>}
      </div>
    </div>
  </div></>;
}
