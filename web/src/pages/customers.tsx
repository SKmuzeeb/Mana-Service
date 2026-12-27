import { Download, MessageSquareWarning, Plus, Smartphone, Users } from 'lucide-react';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data-table';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, Empty, PageHead, Panel, Status, Tabs } from '@/components/ui/display';
import { FilterSelect, Input, SearchInput, Textarea } from '@/components/ui/fields';
import { Sheet, Tip } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { CustomerRow } from '@/lib/types';
import { ago, date, label, num, phoneText } from '@/lib/utils';

export default function Customers() {
  const t = useT(); const can = useCan(); const go = useNavigate(); const { values: v, update, query } = useListState({ sort: '-createdAt' }); const [term, setTerm] = useSearch(v, update);
  const issues = v.view === 'issues'; const counts = useGet<Record<string, number>>('/admin/customers/counts').data; const [adding, setAdding] = useState(false);
  const list = useList<CustomerRow>('/admin/customers', query, !issues); const open = useList<any>('/admin/issues', `?pageSize=20&page=${v.page ?? 1}&search=${encodeURIComponent(v.search ?? '')}${v.status ? `&status=${v.status}` : ''}`, issues);
  const columns: Column<CustomerRow>[] = [
    { key: 'name', label: t('Customer'), sort: 'name', className: 'min-w-56', cell: (c) => <div className="flex items-center gap-3"><Avatar name={c.fullName} size={36} /><div className="min-w-0"><span className="flex items-center gap-1.5"><Link to={`/customers/${c.id}`} className="truncate font-medium hover:text-brand">{c.fullName}</Link>{c.hasApp && <Tip label={t('Uses the app')}><Smartphone className="size-3.5 text-muted" /></Tip>}{c.openIssues > 0 && <Badge tone="amber">{t('{n} open issues', { n: c.openIssues })}</Badge>}</span><div className="truncate text-xs text-muted">{c.email ?? t('No email')}</div></div></div> },
    { key: 'phone', label: t('Phone number'), cell: (c) => <span className="tnum whitespace-nowrap">{c.phone ? phoneText(c.phone) : <span className="text-muted">{c.email ?? '–'}</span>}</span> }, { key: 'place', label: t('Location'), className: 'max-w-60', cell: (c) => <span className="block truncate">{c.place ?? '–'}</span> },
    { key: 'bookings', label: t('Bookings'), sort: 'bookings', align: 'right', cell: (c) => <span className="tnum">{num(c.bookingCount)}</span> }, { key: 'status', label: t('Status'), cell: (c) => <Status value={c.status} /> }, { key: 'joined', label: t('Registered'), sort: 'createdAt', from: 'lg', cell: (c) => <span className="tnum whitespace-nowrap text-muted">{date(c.createdAt)}</span> },
  ];
  const issueColumns: Column<any>[] = [
    { key: 'subject', label: t('Issue'), className: 'min-w-60', cell: (i) => <div><Link to={`/customers/${i.customerId}?tab=issues`} className="font-medium hover:text-brand">{i.subject}</Link><div className="max-w-md truncate text-xs text-muted">{i.description}</div></div> }, { key: 'c', label: t('Customer'), cell: (i) => i.customerName }, { key: 'b', label: t('Booking'), from: 'lg', cell: (i) => i.bookingCode ?? '–' }, { key: 's', label: t('Status'), cell: (i) => <Status value={i.status} /> }, { key: 'd', label: t('Reported'), cell: (i) => <span className="text-muted">{ago(i.createdAt)}</span> }];
  const clear = () => { setTerm(''); update({ search: undefined, status: undefined }); };
  return <>
    <PageHead title={t('Customers')} description={t('Everyone who has booked or registered.')} actions={<>{!issues && <Button variant="outline" onClick={() => api.download(`/admin/customers/export${query}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button>}{can('customers.manage') && <Button onClick={() => setAdding(true)}><Plus />{t('Add customer')}</Button>}</>} />
    <Tabs className="mb-4" value={issues ? 'issues' : 'all'} onChange={(x) => { setTerm(''); update({ view: x === 'issues' ? x : undefined, status: undefined, search: undefined }); }} items={[{ value: 'all', label: t('All customers'), count: counts?.all }, { value: 'issues', label: t('Reported issues') }]} />
    <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t(issues ? 'Search issues' : 'Search by name, phone or email')} className="w-full sm:w-72" /><FilterSelect value={v.status} onChange={(status) => update({ status })} all={t('Any status')} options={(issues ? ['open', 'in_progress', 'resolved'] : ['active', 'inactive', 'suspended']).map((s) => ({ value: s, label: t(label(s)) }))} /></div>
      {issues ? <DataTable query={open} columns={issueColumns} onPage={(p) => update({ page: String(p) })} rowLink={(i) => `/customers/${i.customerId}?tab=issues`} empty={v.search || v.status ? <NoMatches clear={clear} /> : <Empty icon={<MessageSquareWarning />} title={t('No issues reported')}>{t('Problems reported from the app or logged by your team appear here.')}</Empty>} />
        : <DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} rowLink={(c) => `/customers/${c.id}`} empty={v.search || v.status ? <NoMatches clear={clear} /> : <Empty icon={<Users />} title={t('No customers yet')}>{t('Customers appear here when they register in the app or when you add them.')}</Empty>} />}</Panel>
    {adding && <CustomerForm close={() => setAdding(false)} done={(c) => go(`/customers/${c.id}`)} />}
  </>;
}
export function CustomerForm({ customer: c, close, done, initial }: { customer?: any; close: () => void; done: (c: any) => void; initial?: string }) {
  const t = useT(); const { form, onSubmit, pending } = useApiForm<any>(null, { fullName: c?.fullName ?? initial ?? '', phone: c?.phone ?? '', email: c?.email ?? '', address: c?.address ?? '', notes: c?.notes ?? '', location: c?.locationId ? { id: c.locationId, name: c.place } : null }, ({ location, ...v }) => { const b = { ...v, locationId: location?.id ?? null }; return c ? api.put(`/admin/customers/${c.id}`, b) : api.post('/admin/customers', b); }, { success: c ? 'Customer saved' : 'Customer added', onSuccess: (r) => { close(); done(r); } });
  return <Sheet open onClose={close} title={t(c ? 'Edit customer' : 'Add customer')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5"><FormField name="fullName" label={t('Full name')} required>{(f, a) => <Input {...a} {...f} autoFocus />}</FormField><div className="grid gap-5 sm:grid-cols-2"><FormField name="phone" label={t('Phone number')} hint={t('A phone number or an email is needed.')}>{(f, a) => <Input {...a} {...f} type="tel" />}</FormField><FormField name="email" label={t('Email')}>{(f, a) => <Input {...a} {...f} type="email" />}</FormField></div><FormField name="location" label={t('Village, town or city')}>{(f, a) => <Picker {...a} source="location" params={{ type: 'village,town,city,locality' }} value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField><FormField name="address" label={t('Address')}>{(f, a) => <Input {...a} {...f} />}</FormField><FormField name="notes" label={t('Team notes')} hint={t('Only your team can see this.')}>{(f, a) => <Textarea {...a} {...f} />}</FormField><button type="submit" className="hidden" /></form></FormProvider></Sheet>;
}
