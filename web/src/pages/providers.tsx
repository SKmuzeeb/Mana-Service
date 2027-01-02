import { BadgeCheck, Bike, Download, HardHat, Plus } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data-table';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { ImageField, Picker } from '@/components/pickers';
import { workBody, WorkField, workWeek, type Work } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { Avatar, Empty, PageHead, Panel, Rating, Status, Tabs } from '@/components/ui/display';
import { Choice, FilterSelect, Input, NumberInput, SearchInput, Textarea } from '@/components/ui/fields';
import { Sheet, Tip } from '@/components/ui/overlays';
import { api, ApiError } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { ProviderRow } from '@/lib/types';
import { date, label, num, phoneText } from '@/lib/utils';

export default function Providers() {
  const t = useT(); const can = useCan(); const go = useNavigate();
  const { values: v, update, query } = useListState({ sort: '-createdAt', kind: 'visit' }); const [term, setTerm] = useSearch(v, update);
  const list = useList<ProviderRow>('/admin/providers', query); const counts = useGet<Record<string, number>>('/admin/providers/counts?kind=visit').data;
  const [adding, setAdding] = useState(v.new === '1');
  const close = () => { setAdding(false); if (v.new) update({ new: undefined }); };
  const columns: Column<ProviderRow>[] = [
    { key: 'name', label: t('Provider'), sort: 'name', className: 'min-w-56', cell: (p) => <div className="flex items-center gap-3"><Avatar name={p.fullName} src={p.photoUrl} size={36} /><div className="min-w-0"><span className="flex items-center gap-1"><Link to={`/providers/${p.id}`} className="truncate font-medium hover:text-brand">{p.fullName}</Link>{p.identityStatus === 'verified' && <Tip label={t('Identity verified')}><BadgeCheck className="size-4 shrink-0 text-brand" /></Tip>}</span><div className="tnum text-xs text-muted">{phoneText(p.phone)}</div></div></div> },
    { key: 'services', label: t('Services'), from: 'lg', className: 'max-w-56', cell: (p) => p.services.length ? <span className="block truncate" title={p.services.join(', ')}>{p.services[0]}{p.services.length > 1 && <span className="text-muted"> +{p.services.length - 1}</span>}</span> : <span className="text-muted">{t('None yet')}</span> },
    { key: 'place', label: t('Location'), className: 'max-w-52', cell: (p) => <span className="block truncate" title={p.place ?? ''}>{p.place ?? '–'}</span> },
    { key: 'exp', label: t('Experience'), sort: 'experience', from: 'xl', cell: (p) => <span className="tnum whitespace-nowrap">{t('{n} years', { n: p.experienceYears })}</span> },
    { key: 'rating', label: t('Rating'), sort: 'rating', cell: (p) => <Rating value={p.ratingAvg} count={p.ratingCount} /> },
    { key: 'jobs', label: t('Completed'), sort: 'bookings', align: 'right', from: 'lg', cell: (p) => <span className="tnum">{num(p.completedBookings)}</span> },
    { key: 'status', label: t('Status'), sort: 'status', cell: (p) => <Status value={p.status} /> },
    { key: 'joined', label: t('Registered'), sort: 'createdAt', from: 'xl', cell: (p) => <span className="tnum whitespace-nowrap text-muted">{date(p.createdAt)}</span> },
  ];
  return <>
    <PageHead title={t('Service providers')} description={t('They work on commission. Approve new ones and see how they are doing.')} actions={<><Button variant="outline" onClick={() => api.download(`/admin/providers/export${query}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button>{can('providers.manage') && <Button onClick={() => setAdding(true)}><Plus />{t('Add provider')}</Button>}</>} />
    <Tabs className="mb-4" value={v.status ?? ''} onChange={(s) => update({ status: s || undefined })} items={['', 'pending', 'approved', 'active', 'inactive', 'suspended', 'rejected'].map((s) => ({ value: s, label: t(s ? label(s) : 'All'), count: counts?.[s || 'all'] }))} />
    <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search by name, phone or email')} className="w-full sm:w-72" /><FilterSelect value={v.identity} onChange={(identity) => update({ identity })} all={t('Any identity status')} options={['verified', 'pending', 'rejected', 'not_submitted'].map((x) => ({ value: x, label: t(label(x)) }))} /></div>
      <DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} rowLink={(p) => `/providers/${p.id}`} empty={v.search || v.status || v.identity ? <NoMatches clear={() => { setTerm(''); update({ search: undefined, status: undefined, identity: undefined }); }} /> : <Empty icon={<HardHat />} title={t('No providers yet')} action={can('providers.manage') && <Button onClick={() => setAdding(true)}><Plus />{t('Add provider')}</Button>}>{t('Add someone yourself, or wait for applications from the provider app.')}</Empty>} /></Panel>
    {adding && <ProviderForm close={close} done={(p) => go(`/providers/${p.id}`)} />}
  </>;
}
/** Delivery people bring any order and are paid by the month, so nobody asks for their services or experience. */
export function ProviderForm({ provider: p, kind, close, done }: { provider?: any; kind?: 'goods'; close: () => void; done: (p: any) => void }) {
  const t = useT(), money = useCan()('wallet.manage');
  const { form, onSubmit, pending } = useApiForm<any>(null, { kind: p?.kind ?? kind ?? 'visit', monthlySalary: p?.monthlySalary ?? null, fullName: p?.fullName ?? '', phone: p?.phone ?? '', email: p?.email ?? '', photoUrl: p?.photoUrl ?? null, address: p?.address ?? '', bio: p?.bio ?? '', experienceYears: p?.experienceYears ?? 0, travelKm: p?.travelKm ?? 25, location: p?.locationId ? { id: p.locationId, name: p.place } : null, services: p?.services ?? [], areas: p?.areas.map((a: any) => ({ id: a.id, name: a.name, hint: a.place })) ?? [], availability: { any: p?.anyTime ?? false, slots: p?.availability ?? workWeek } as Work },
    ({ location, services, areas, availability, monthlySalary, ...v }) => { const goods = v.kind === 'goods'; if (goods && !areas.length) throw new ApiError(422, 'invalid', 'Choose where they deliver', { areas: 'Choose where they deliver. Orders ring only for people who cover the place.' }); const b = { ...v, ...(money && { monthlySalary: goods ? monthlySalary : null }), ...workBody(availability), experienceYears: v.experienceYears ?? 0, locationId: location?.id ?? null, serviceIds: goods ? [] : services.map((x: any) => x.id), areaIds: areas.map((x: any) => x.id) }; return p ? api.put(`/admin/providers/${p.id}`, b) : api.post('/admin/providers', b); }, { success: p ? 'Saved' : 'Added. Approve them to start giving them work.', onSuccess: (r) => { close(); done(r); } });
  const goods = form.watch('kind') === 'goods';
  return <Sheet open onClose={close} title={t(p ? 'Edit details' : kind ? 'Add delivery person' : 'Add provider')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5">
    {p && <FormField name="kind" label={t('Kind of work')} hint={t('Only you can change this once they are approved.')}>{(f) => <Choice columns={2} label={t('Kind of work')} value={f.value} onChange={f.onChange} options={[{ value: 'visit', label: t('Service work'), hint: t('Paid for each job, minus commission'), icon: <HardHat /> }, { value: 'goods', label: t('Delivery'), hint: t('Monthly salary, no commission'), icon: <Bike /> }]} />}</FormField>}
    <div className="flex items-start gap-5"><FormField name="photoUrl" label={t('Photo')}>{(f) => <ImageField round value={f.value} onChange={f.onChange} label={t('Add photo')} className="size-20" />}</FormField><FormField name="fullName" label={t('Full name')} required className="flex-1">{(f, a) => <Input {...a} {...f} />}</FormField></div>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="phone" label={t('Phone number')} required>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" />}</FormField><FormField name="email" label={t('Email')} required hint={p ? undefined : t('We email them a link to choose their password.')}>{(f, a) => <Input {...a} {...f} type="email" />}</FormField></div>
    <FormField name="location" label={t('Village, town or city')} hint={t('District and state are filled in from this.')}>{(f, a) => <Picker {...a} source="location" params={{ type: 'village,town,city,locality' }} value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField>
    <FormField name="address" label={t('Address')}>{(f, a) => <Input {...a} {...f} />}</FormField>
    {goods && money && <FormField name="monthlySalary" label={t('Salary for a month')} hint={t('They see it in their app.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField>}
    {!goods && <FormField name="experienceYears" label={t('Experience')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={t('years')} step={1} />}</FormField>}
    <FormField name="travelKm" label={t('Travels up to')} hint={t('Jobs farther than this never ring.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix="km" step={5} />}</FormField>
    {!goods && <FormField name="services" label={t('Services offered')}>{(f, a) => <Picker {...a} source="service" params={{ kind: 'visit' }} multiple value={f.value} onChange={f.onChange} placeholder={t('Search services')} />}</FormField>}
    <FormField name="areas" label={t('Service areas')} hint={t('Choosing a district covers every mandal, town and village inside it.')}>{(f, a) => <Picker {...a} source="location" params={{ type: 'district,mandal,city,town,village,locality' }} multiple value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField>
    <FormField name="availability" label={t('Working hours')}>{(f) => <WorkField value={f.value} onChange={f.onChange} />}</FormField>
    <FormField name="bio" label={t('About')}>{(f, a) => <Textarea {...a} {...f} />}</FormField><button type="submit" className="hidden" />
  </form></FormProvider></Sheet>;
}
