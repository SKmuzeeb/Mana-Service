import { Archive, Copy, Download, EllipsisVertical, Eye, IndianRupee, LayoutGrid, Pencil, Percent, Plus, SearchX, Send, Trash2, Undo2, X } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data-table';
import { Thumb } from '@/components/icons';
import { categoryOptions } from '@/components/pickers';
import { SplitField, type Split } from '@/components/split';
import { Button } from '@/components/ui/button';
import { Empty, PageHead, Panel, Rating, Status, Tabs } from '@/components/ui/display';
import { Field, FilterSelect, NumberInput, SearchInput } from '@/components/ui/fields';
import { Dialog, Menu, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useDebounced, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { Category, ServiceRow } from '@/lib/types';
import { date, inr, price } from '@/lib/utils';

export const SERVICE_TYPES = { home: 'Home service', online: 'Online service', at_location: 'At-location service' } as Record<string, string>;
export const PRICING = { fixed: 'Fixed price', starting: 'Starting price', range: 'Price range', hourly: 'Hourly pricing', unit: 'By quantity', quote: 'Custom quotation', free: 'Free service' } as Record<string, string>;

/** Actions shared by the table and the details page. */
export function useServiceActions() {
  const t = useT(); const confirm = useConfirm(); const go = useNavigate();
  const status = useAction((v: { id: string; status: string }) => api.patch(`/admin/services/${v.id}/status`, { status: v.status }), { success: (_, v) => ({ published: 'Service published. It is now live for the apps.', draft: 'Service moved back to draft', archived: 'Service archived' })[v.status] });
  const copy = useAction((id: string) => api.post(`/admin/services/${id}/duplicate`), { success: 'Copy created as a draft', onSuccess: (r) => go(`/services/${r.id}/edit`) });
  const del = useAction((id: string) => api.del(`/admin/services/${id}`), { success: 'Service deleted' });
  return {
    status: (id: string, s: string) => status.mutate({ id, status: s }), copy: copy.mutate,
    unpublish: (s: { id: string; name: string }, to: 'draft' | 'archived') => confirm({ title: t(to === 'draft' ? 'Unpublish this service?' : 'Archive this service?'), body: t('Customers will no longer see “{name}”. Existing bookings continue as normal.', { name: s.name }), confirm: t(to === 'draft' ? 'Unpublish' : 'Archive'), run: () => status.mutateAsync({ id: s.id, status: to }) }),
    remove: (s: { id: string; name: string }, then?: () => void) => confirm({ title: t('Delete this service?'), body: t('“{name}” will be removed for customers and providers. Past bookings keep their records. This cannot be undone.', { name: s.name }), confirm: t('Delete'), danger: true, run: () => del.mutateAsync(s.id).then(then) }),
  };
}

export default function Services() {
  const t = useT(); const can = useCan(); const go = useNavigate(); const confirm = useConfirm(); const act = useServiceActions();
  const { values: v, update, query } = useListState({ sort: '-createdAt', kind: 'visit' });
  const [term, setTerm] = useState(v.search ?? ''); const search = useDebounced(term);
  useEffect(() => { if ((v.search ?? '') !== search) update({ search }); }, [search]); // eslint-disable-line
  const list = useList<ServiceRow>('/admin/services', query);
  const counts = useGet<Record<string, number>>('/admin/services/counts?kind=visit').data; const every = useGet<Category[]>('/admin/categories').data, tops = new Set(every?.filter((c) => c.kind === 'goods' && !c.parentId).map((c) => c.id)), topOf = (c: Category): string => { const up = every?.find((x) => x.id === c.parentId); return up ? topOf(up) : c.id; }, cats = every?.filter((c) => !tops.has(topOf(c)));
  const [sel, setSel] = useState(new Set<string>());
  useEffect(() => setSel(new Set()), [query]);
  const bulk = useAction((action: string) => api.post('/admin/services/bulk', { ids: [...sel], action }), { onSuccess: (r) => {
    if (r.succeeded) toast.success(t('{n} services updated', { n: r.succeeded }));
    if (r.failed.length) toast.warning(t('{n} services were not changed', { n: r.failed.length }), { description: r.failed.slice(0, 3).map((f: any) => [f.message, f.reasons[0]].filter(Boolean).join(': ')).join('\n'), duration: 9000, style: { whiteSpace: 'pre-line' } });
    setSel(new Set());
  } });
  const run = (action: string) => { const n = sel.size; const d = action === 'delete';
    if (action === 'publish') return bulk.mutate(action);
    confirm({ title: t(d ? 'Delete {n} services?' : 'Unpublish {n} services?', { n }), body: t(d ? 'They will be removed for customers and providers. Past bookings keep their records. This cannot be undone.' : 'Customers will no longer see them. Existing bookings continue as normal.'), confirm: t(d ? 'Delete' : 'Unpublish'), danger: d, run: () => bulk.mutateAsync(action) }); };
  const [advance, setAdvance] = useState<number | null | undefined>();
  const saveAdvance = useAction(() => api.post<{ succeeded: number }>('/admin/services/advance', { ids: [...sel], amount: advance ?? 0 }), { success: (r) => t('Advance changed for {n} services', { n: r.succeeded }), onSuccess: () => { setAdvance(undefined); setSel(new Set()); } });
  const [split, setSplit] = useState<Split | null>(null);
  const saveSplit = useAction(() => api.post<{ succeeded: number }>('/admin/services/commission', { ids: [...sel], ...split }), { success: (r) => t('Commission changed for {n} services', { n: r.succeeded }), onSuccess: () => { setSplit(null); setSel(new Set()); } });
  const filtered = !!(v.search || v.status || v.categoryId || v.serviceType || v.pricingModel);
  const columns: Column<ServiceRow>[] = [
    { key: 'name', label: t('Service'), sort: 'name', className: 'min-w-60 max-w-80', cell: (s) => <div className="flex items-center gap-3"><Thumb src={s.thumbnailUrl} icon={s.categoryIcon} /><div className="min-w-0"><Link to={`/services/${s.id}`} className="block truncate font-medium hover:text-brand">{s.name}</Link><div className="truncate text-xs text-muted">{[s.offeringType === 'package' && t('Package'), s.isFeatured && t('Featured'), s.isPopular && t('Popular')].filter(Boolean).join(' · ') || `/${s.slug}`}</div></div></div> },
    { key: 'cat', label: t('Category'), sort: 'category', cell: (s) => s.categoryName },
    { key: 'type', label: t('Type'), from: 'xl', cell: (s) => <span className="whitespace-nowrap">{t(SERVICE_TYPES[s.serviceType]!)}</span> },
    { key: 'price', label: t('Pricing'), sort: 'price', cell: (s) => <div className="tnum whitespace-nowrap"><div>{price(s.pricing, t)}</div><div className="text-xs text-muted">{t('Homiwell keeps {n}', { n: s.commissionType === 'percent' ? `${s.commissionValue}%` : inr(s.commissionValue) })}</div>{s.advanceAmount > 0 && <div className="text-xs text-muted">{t('{amount} advance', { amount: inr(s.advanceAmount) })}</div>}</div> },
    { key: 'avail', label: t('Availability'), from: 'lg', cell: (s) => <div className="whitespace-nowrap"><div>{s.availableDays ? s.availableDays === 7 ? t('Every day') : t('{n} days a week', { n: s.availableDays }) : t('Not set')}</div><div className="text-xs text-muted">{s.allLocations ? t(s.offCount ? 'All locations but {n}' : 'All locations', { n: s.offCount }) : t('{n} locations', { n: s.locationCount })}</div></div> },
    { key: 'rating', label: t('Rating'), sort: 'rating', from: '2xl', cell: (s) => <Rating value={s.ratingAvg} count={s.ratingCount} /> },
    { key: 'status', label: t('Status'), sort: 'status', cell: (s) => <Status value={s.status} /> },
    { key: 'created', label: t('Created'), sort: 'createdAt', from: 'xl', cell: (s) => <span className="tnum whitespace-nowrap text-muted">{date(s.createdAt)}</span> },
  ];
  return <>
    <PageHead title={t('All services')} description={t('Work that a person comes to do. Things you deliver are in Stalls & items.')} actions={<><Button variant="outline" onClick={() => api.download(`/admin/services/export${query}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button>{can('services.manage') && <Button asChild><Link to="/services/new"><Plus />{t('Add service')}</Link></Button>}</>} />
    <Tabs className="mb-4" value={v.status ?? ''} onChange={(s) => update({ status: s || undefined })} items={[['', 'All', 'all'], ['published', 'Published', 'published'], ['draft', 'Draft', 'draft'], ['archived', 'Archived', 'archived']].map(([value, l, k]) => ({ value: value!, label: t(l!), count: counts?.[k!] }))} />
    <Panel className="overflow-hidden">
      <div className="flex min-h-[61px] flex-wrap items-center gap-2 border-b px-4 py-3">{sel.size ? <><span className="tnum mr-2 text-sm font-medium">{t('{n} selected', { n: sel.size })}</span>
        {can('services.publish') && <><Button size="sm" variant="soft" loading={bulk.isPending} onClick={() => run('publish')}><Send />{t('Publish')}</Button><Button size="sm" variant="outline" onClick={() => run('unpublish')}><Undo2 />{t('Unpublish')}</Button><Button size="sm" variant="outline" onClick={() => setAdvance(20)}><IndianRupee />{t('Set advance')}</Button><Button size="sm" variant="outline" onClick={() => setSplit({ type: 'percent', value: 20 })}><Percent />{t('Set commission')}</Button></>}{can('services.delete') && <Button size="sm" variant="dangerOutline" onClick={() => run('delete')}><Trash2 />{t('Delete')}</Button>}<Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSel(new Set())}><X />{t('Clear selection')}</Button></>
        : <><SearchInput value={term} onChange={setTerm} placeholder={t('Search by name or keyword')} className="w-full sm:w-72" /><FilterSelect value={v.categoryId} onChange={(categoryId) => update({ categoryId })} all={t('All categories')} options={categoryOptions(cats)} /><FilterSelect value={v.serviceType} onChange={(serviceType) => update({ serviceType })} all={t('All types')} options={Object.entries(SERVICE_TYPES).map(([value, l]) => ({ value, label: t(l) }))} /><FilterSelect value={v.pricingModel} onChange={(pricingModel) => update({ pricingModel })} all={t('Any pricing')} options={Object.entries(PRICING).map(([value, l]) => ({ value, label: t(l) }))} /></>}</div>
      <DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} rowLink={(s) => `/services/${s.id}`} selected={can('services.publish', 'services.delete') ? sel : undefined} onSelect={can('services.publish', 'services.delete') ? setSel : undefined}
        actions={(s) => <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={`${t('Actions')}: ${s.name}`}><EllipsisVertical /></Button>} items={[
          { label: t('View details'), icon: <Eye />, onSelect: () => go(`/services/${s.id}`) }, { label: t('Edit'), icon: <Pencil />, hidden: !can('services.manage'), onSelect: () => go(`/services/${s.id}/edit`) }, { label: t('Make a copy'), icon: <Copy />, hidden: !can('services.manage'), onSelect: () => act.copy(s.id) },
          { label: t('Publish'), icon: <Send />, hidden: !can('services.publish') || s.status === 'published', separated: true, onSelect: () => act.status(s.id, 'published') }, { label: t('Unpublish'), icon: <Undo2 />, hidden: !can('services.publish') || s.status !== 'published', separated: true, onSelect: () => act.unpublish(s, 'draft') }, { label: t('Archive'), icon: <Archive />, hidden: !can('services.publish') || s.status === 'archived', onSelect: () => act.unpublish(s, 'archived') },
          { label: t('Delete'), icon: <Trash2 />, danger: true, hidden: !can('services.delete'), separated: true, onSelect: () => act.remove(s) }]} />}
        empty={filtered ? <Empty icon={<SearchX />} title={t('No services match')} action={<Button variant="outline" onClick={() => { setTerm(''); update({ search: undefined, status: undefined, categoryId: undefined, serviceType: undefined, pricingModel: undefined }); }}>{t('Clear filters')}</Button>}>{t('Try another word, or remove a filter.')}</Empty> : <Empty icon={<LayoutGrid />} title={t('Add your first service')} action={can('services.manage') && <Button asChild><Link to="/services/new"><Plus />{t('Add service')}</Link></Button>}>{t('Create a service once and it becomes available to the customer and provider apps.')}</Empty>} />
    </Panel>
    <Dialog open={!!split} onClose={() => setSplit(null)} title={t('Set the commission for {n} services', { n: sel.size })} description={t('Taken from what the customer pays after any discount. A change applies to new bookings only.')} footer={<><Button variant="outline" onClick={() => setSplit(null)}>{t('Cancel')}</Button><Button disabled={split?.value == null} loading={saveSplit.isPending} onClick={() => saveSplit.mutate()}>{t('Save')}</Button></>}>{split && <SplitField value={split} onChange={setSplit} />}</Dialog>
    <Dialog open={advance !== undefined} onClose={() => setAdvance(undefined)} title={t('Set the advance for {n} services', { n: sel.size })} description={t('Customers pay this online when they book. It is taken off their final bill.')} footer={<><Button variant="outline" onClick={() => setAdvance(undefined)}>{t('Cancel')}</Button><Button loading={saveAdvance.isPending} onClick={() => saveAdvance.mutate()}>{t('Save')}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); saveAdvance.mutate(); }}><Field label={t('Advance to book')} hint={t('Enter 0 to let customers book without paying first.')}>{(a) => <NumberInput {...a} autoFocus value={advance} onChange={setAdvance} prefix="₹" />}</Field></form></Dialog>
  </>;
}
