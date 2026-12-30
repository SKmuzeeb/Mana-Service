import { Bike, CircleAlert, Package, Phone, Plus, Store, Utensils } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { ImageField, Picker } from '@/components/pickers';
import { DAYS } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { Badge, Empty, ErrorState, PageHead, Panel, Skeleton, Tabs } from '@/components/ui/display';
import { Input, NumberInput, SearchInput, Select, Switch, SwitchRow, Textarea } from '@/components/ui/fields';
import { Sheet } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { Category, Stall } from '@/lib/types';
import { clock, cn, inr, phoneText } from '@/lib/utils';

export const useOpenStall = () => useAction((x: { id: string; isOpen: boolean }) => api.patch(`/admin/stalls/${x.id}/open`, { isOpen: x.isOpen }), { success: (_, x) => (x.isOpen ? 'Open. Customers can order now.' : 'Closed. Customers see it as closed.') });
/** Every shop we deliver from: kirana, chicken, vegetables. Click one to see and add what it sells. */
export default function Stalls() {
  const t = useT(), can = useCan(), go = useNavigate(), { values: v, update, query } = useListState({ pageSize: '100' }), [term, setTerm] = useSearch(v, update);
  const list = useList<Stall>('/admin/stalls', query), groups = useGet<Category[]>('/admin/categories').data?.filter((c) => !c.parentId && c.kind === 'goods'), [adding, setAdding] = useState(v.new === '1'), open = useOpenStall();
  const close = () => { setAdding(false); if (v.new) update({ new: undefined }); }, manage = can('services.publish'), add = manage && <Button onClick={() => setAdding(true)}><Plus />{t('Add stall')}</Button>;
  return <>
    <PageHead title={t('Stalls & items')} description={t('The shops you deliver from. Click a stall to see and add what it sells.')} actions={add} />
    {!!groups?.length && <Tabs className="mb-4" value={v.categoryId ?? ''} onChange={(x) => update({ categoryId: x || undefined })} items={[{ value: '', label: t('All') }, ...groups.map((g) => ({ value: g.id, label: g.name }))]} />}
    <SearchInput value={term} onChange={setTerm} placeholder={t('Search by stall, owner or phone')} className="mb-5 w-full sm:w-80" />
    {list.error ? <Panel><ErrorState error={list.error} retry={list.refetch} /></Panel> : !list.data ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map((n) => <Panel key={n} className="p-4"><Skeleton className="h-28 w-full" /><Skeleton className="mt-4 w-40" /></Panel>)}</div>
      : !list.data.data.length ? <Panel>{v.search || v.categoryId ? <NoMatches clear={() => { setTerm(''); update({ search: undefined, categoryId: undefined }); }} /> : <Empty icon={<Store />} title={t('Add your first stall')} action={add}>{t('For example a kirana store or a chicken shop. Then add its items with photos and prices.')}</Empty>}</Panel>
      : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.data.data.map((x) => <Panel key={x.id} className="flex flex-col overflow-hidden transition-shadow hover:shadow-pop">
        <Link to={`/stalls/${x.id}`} className="block"><span className="relative block h-32 bg-brand-soft">{x.photoUrl ? <img src={x.photoUrl} alt="" className={cn('size-full object-cover', !x.isOpen && 'opacity-60 grayscale')} /> : <span className="grid size-full place-items-center text-brand"><Store className="size-9" strokeWidth={1.5} /></span>}{x.openOrders > 0 && <span className="absolute right-3 top-3"><Badge tone="amber"><Bike className="size-3.5" />{t('{n} open orders', { n: x.openOrders })}</Badge></span>}</span>
          <span className="block px-4 pb-3 pt-3.5"><span className="block truncate text-base font-semibold">{x.name}</span><span className="block truncate text-xs text-muted">{x.categoryName} · {clock(x.opensAt)} – {clock(x.closesAt)}</span>
            <span className="mt-3 flex flex-wrap gap-2">{x.state !== 'live' && <Badge tone={x.state === 'pending' ? 'amber' : 'red'}>{t(x.state === 'pending' ? 'Waiting for your approval' : 'Sent back to the owner')}</Badge>}{x.type === 'restaurant' && <Badge tone="blue"><Utensils className="size-3.5" />{t('Restaurant')}</Badge>}<Badge><Package className="size-3.5" />{t('{n} items', { n: x.itemCount })}</Badge>{x.outCount > 0 && <Badge tone="amber">{t('{n} out of stock', { n: x.outCount })}</Badge>}{!!x.owed && x.owed > 0 && <Badge tone="blue">{t('We owe {n}', { n: inr(x.owed) })}</Badge>}</span>
            {!x.itemCount ? <span className="mt-2.5 flex items-center gap-1.5 text-xs text-warn"><CircleAlert className="size-3.5 shrink-0" />{t('No items yet, so customers do not see it.')}</span> : x.phone ? <span className="tnum mt-2.5 flex items-center gap-1.5 text-xs text-muted"><Phone className="size-3.5" />{phoneText(x.phone)}</span> : x.commissionPercent < 100 && <span className="mt-2.5 flex items-center gap-1.5 text-xs text-warn"><CircleAlert className="size-3.5 shrink-0" />{t('Add its phone number, so orders can be sent to it.')}</span>}</span></Link>
        <label className="mt-auto flex items-center justify-between border-t px-4 py-3 text-sm">{t(x.isOpen ? 'Taking orders' : 'Closed for now')}<Switch checked={x.isOpen} disabled={!manage || open.isPending} onChange={(isOpen) => open.mutate({ id: x.id, isOpen })} aria-label={`${t('Taking orders')}: ${x.name}`} /></label></Panel>)}</div>}
    {adding && groups && <StallForm groups={groups} group={v.categoryId} close={close} done={(x) => go(`/stalls/${x.id}`)} />}
  </>;
}

/** Short on purpose: a name, a group and a phone number are enough to start. */
export function StallForm({ stall: x, groups, group, close, done }: { stall?: Stall; groups: Category[]; group?: string; close: () => void; done?: (x: Stall) => void }) {
  const t = useT(), { form, onSubmit, pending } = useApiForm<any>(null, { type: x?.type ?? 'stall', ownerEmail: x?.owner?.email ?? '', name: x?.name ?? '', categoryId: x?.categoryId ?? group ?? groups[0]?.id ?? '', description: x?.description ?? '', photoUrl: x?.photoUrl ?? null, ownerName: x?.ownerName ?? '', phone: x?.phone ?? '', address: x?.address ?? '', location: x?.locationId ? { id: x.locationId, name: x.place } : null, everywhere: x?.everywhere ?? true, areas: x?.areas.map((a) => ({ id: a.id, name: a.name, hint: a.place })) ?? [], opensAt: x?.opensAt ?? '07:00', closesAt: x?.closesAt ?? '21:00', daysOff: x?.daysOff ?? [], isOpen: x?.isOpen ?? true, commissionPercent: x?.commissionPercent ?? 10, minOrder: x?.minOrder ?? 0 },
    ({ location, areas, ...v }) => { const b = { ...v, locationId: location?.id ?? null, areaIds: areas.map((a: any) => a.id), minOrder: v.minOrder ?? 0 }; return x ? api.put(`/admin/stalls/${x.id}`, b) : api.post('/admin/stalls', b); }, { success: x ? 'Stall saved' : 'Stall added. Now add its items.', onSuccess: (r) => { close(); done?.(r); } });
  const v = form.watch(), put = (k: string, y: unknown) => { form.setValue(k, y, { shouldDirty: true }); form.clearErrors(k); };
  return <Sheet open onClose={close} title={t(x ? 'Edit stall' : 'Add stall')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}>{!groups.length ? <Empty compact icon={<Store />} title={t('First create a delivery tab')} action={<Button asChild><Link to="/groups">{t('Open home page tabs')}</Link></Button>}>{t('For example Veggies, or Milk & Meat.')}</Empty> : <FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5">
    <FormField name="type" label={t('What is it?')}>{(f) => <div className="grid grid-cols-2 gap-2">{([['stall', Store, 'Stall or shop'], ['restaurant', Utensils, 'Restaurant']] as const).map(([k, I, a]) => <button key={k} type="button" aria-pressed={f.value === k} onClick={() => f.onChange(k)} className={cn('flex h-11 items-center justify-center gap-2 rounded-control border text-sm font-medium transition-colors', f.value === k ? 'border-brand bg-brand text-white' : 'border-line-strong hover:border-brand')}><I className="size-4" />{t(a)}</button>)}</div>}</FormField>
    <FormField name="photoUrl" label={t('Photo of the stall')}>{(f) => <ImageField value={f.value} onChange={f.onChange} label={t('Add photo')} className="h-36 w-full" />}</FormField>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="name" label={t('Name of the stall')} required>{(f, a) => <Input {...a} {...f} maxLength={80} placeholder={t('Such as Sri Sai Kirana')} />}</FormField><FormField name="categoryId" label={t('Which tab is it in?')} required>{(f, a) => <Select {...a} value={f.value} onChange={f.onChange} options={groups.map((g) => ({ value: g.id, label: g.name }))} />}</FormField></div>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="ownerName" label={t('Owner’s name')}>{(f, a) => <Input {...a} {...f} />}</FormField><FormField name="phone" label={t('Phone with WhatsApp')} hint={t('Orders are sent to this number.')}>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" />}</FormField></div>
    <FormField name="ownerEmail" label={t('Owner’s email')} hint={t(x?.owner?.signedIn ? 'They sign in to the StallResto app with this.' : 'With this they can run it themselves in the StallResto app. We email them a link to choose a password. Leave it empty if your team runs it.')}>{(f, a) => <Input {...a} {...f} type="email" inputMode="email" />}</FormField>
    <FormField name="address" label={t('Address')} hint={t('The delivery person goes here to collect the order.')}>{(f, a) => <Input {...a} {...f} placeholder={t('Street and landmark')} />}</FormField>
    <FormField name="location" label={t('Village, town or city')}>{(f, a) => <Picker {...a} source="location" params={{ type: 'village,town,city,locality' }} value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="opensAt" label={t('Opens at')}>{(f, a) => <Input {...a} {...f} type="time" />}</FormField><FormField name="closesAt" label={t('Closes at')}>{(f, a) => <Input {...a} {...f} type="time" />}</FormField></div>
    <FormField name="daysOff" label={t('Weekly holiday')} hint={t('Leave empty if it is open every day.')}>{(f) => <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => { const on = f.value.includes(i); return <button key={d} type="button" aria-pressed={on} onClick={() => f.onChange(on ? f.value.filter((n: number) => n !== i) : [...f.value, i])} className={cn('rounded-full border px-3 py-1.5 text-sm transition-colors', on ? 'border-brand bg-brand text-white' : 'border-line-strong hover:border-brand')}>{t(d)}</button>; })}</div>}</FormField>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="commissionPercent" label={t('Homiwell keeps')} hint={v.commissionPercent != null && t('Of ₹100 sold, the stall gets {n}.', { n: inr(100 - v.commissionPercent) })}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix="%" />}</FormField><FormField name="minOrder" label={t('Smallest order')} hint={t('0 means any amount.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField></div>
    <div className="rounded-[10px] border px-4"><SwitchRow label={t('Delivers everywhere we work')} hint={t('Switch off to choose its villages and towns.')} checked={v.everywhere} onChange={(y) => put('everywhere', y)} /></div>
    {!v.everywhere && <FormField name="areaIds" label={t('Delivers to')} required>{() => <Picker source="location" params={{ type: 'district,mandal,city,town,village,locality' }} multiple value={v.areas} onChange={(y) => { put('areas', y); form.clearErrors('areaIds'); }} placeholder={t('Search locations')} />}</FormField>}
    <FormField name="description" label={t('A line about it')} hint={t('Customers see this under the name.')}>{(f, a) => <Textarea {...a} {...f} rows={2} maxLength={300} />}</FormField><button type="submit" className="hidden" />
  </form></FormProvider>}</Sheet>;
}
