import { CalendarCheck, Download, MailWarning, Plus, Send, Smartphone, UserPlus, Users } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data-table';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, Empty, PageHead, Panel, Status } from '@/components/ui/display';
import { FilterSelect, Input, SearchInput, Textarea } from '@/components/ui/fields';
import { Sheet, Tip } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { CustomerRow } from '@/lib/types';
import { cn, date, inr, label, num, phoneText } from '@/lib/utils';

const SHOW = [['', 'all', 'All customers', Users], ['new', 'new', 'New this month', UserPlus], ['booked', 'booked', 'Booked at least once', CalendarCheck], ['waiting', 'waiting', 'Not signed in yet', MailWarning]] as const;
export default function Customers() {
  const t = useT(); const can = useCan(); const go = useNavigate(); const { values: v, update, query } = useListState({ sort: '-createdAt' }); const [term, setTerm] = useSearch(v, update);
  const [adding, setAdding] = useState(false);
  const list = useList<CustomerRow>('/admin/customers', query);
  const counts = useGet<Record<string, number>>('/admin/customers/counts').data;
  const columns: Column<CustomerRow>[] = [
    { key: 'name', label: t('Customer'), sort: 'name', className: 'min-w-56', cell: (c) => <div className="flex items-center gap-3"><Avatar name={c.fullName} size={36} /><div className="min-w-0"><span className="flex items-center gap-1.5"><Link to={`/customers/${c.id}`} className="truncate font-medium hover:text-brand">{c.fullName}</Link>{c.hasApp ? <Tip label={t('Uses the app')}><Smartphone className="size-3.5 text-muted" /></Tip> : <Badge>{t('Not signed in yet')}</Badge>}{c.openIssues > 0 && <Badge tone="amber">{t('{n} open issues', { n: c.openIssues })}</Badge>}</span><div className="truncate text-xs text-muted">{c.email ?? t('No email')}</div></div></div> },
    { key: 'phone', label: t('Phone and place'), className: 'max-w-52', cell: (c) => <div className="min-w-0"><span className="tnum whitespace-nowrap">{c.phone ? phoneText(c.phone) : <span className="text-muted">–</span>}</span>{c.place && <div className="truncate text-xs text-muted" title={c.place}>{c.place}</div>}</div> },
    { key: 'bookings', label: t('Bookings'), sort: 'bookings', align: 'right', cell: (c) => <div className="tnum"><span className="font-medium">{num(c.bookingCount)}</span>{c.bookingCount > 0 && <div className="whitespace-nowrap text-xs text-muted">{[c.bookingCount > c.orderCount && t('{n} services', { n: c.bookingCount - c.orderCount }), c.orderCount > 0 && t('{n} deliveries', { n: c.orderCount })].filter(Boolean).join(' · ')}</div>}</div> },
    { key: 'paid', label: t('Paid'), sort: 'paid', align: 'right', cell: (c) => <span className="tnum font-medium">{c.paid ? inr(c.paid) : '–'}</span> },
    { key: 'last', label: t('Last booking'), sort: 'last', from: 'xl', cell: (c) => c.lastBookingAt ? <div className="tnum whitespace-nowrap">{date(c.lastBookingAt)}{c.running > 0 && <div className="text-xs font-medium text-brand">{t('{n} running now', { n: c.running })}</div>}</div> : <span className="text-muted">–</span> }, { key: 'status', label: t('Status'), cell: (c) => <Status value={c.status} /> }, { key: 'joined', label: t('Registered'), sort: 'createdAt', from: '2xl', cell: (c) => <span className="tnum whitespace-nowrap text-muted">{date(c.createdAt)}</span> },
  ];
  const clear = () => { setTerm(''); update({ search: undefined, status: undefined, show: undefined }); };
  return <>
    <PageHead title={t('Customers')} description={t('Everyone who booked, registered or was added by you. Open one to see everything about them.')} actions={<><Button variant="outline" onClick={() => api.download(`/admin/customers/export${query}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button>{can('customers.manage') && <Button onClick={() => setAdding(true)}><Plus />{t('Add customer')}</Button>}</>} />
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{SHOW.map(([key, count, name, I]) => <button key={key} type="button" aria-pressed={(v.show ?? '') === key} onClick={() => update({ show: key || undefined })} className={cn('flex items-center gap-3 rounded-panel border bg-white p-4 text-left transition-colors hover:border-brand/50', (v.show ?? '') === key && 'border-brand ring-1 ring-brand')}><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand max-sm:hidden"><I className="size-5" /></span><span className="min-w-0"><b className="tnum block text-xl font-semibold leading-tight">{counts ? num(counts[count]) : '…'}</b><span className="block text-sm text-muted">{t(name)}</span></span></button>)}</div>
    <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search by name, phone or email')} className="w-full sm:w-72" /><FilterSelect value={v.status} onChange={(status) => update({ status })} all={t('Any status')} options={['active', 'inactive', 'suspended'].map((s) => ({ value: s, label: t(label(s)) }))} /></div>
      <DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} rowLink={(c) => `/customers/${c.id}`} empty={v.search || v.status || v.show ? <NoMatches clear={clear} /> : <Empty icon={<Users />} title={t('No customers yet')}>{t('Customers appear here when they register in the app or when you add them.')}</Empty>} /></Panel>
    {adding && <CustomerForm close={() => setAdding(false)} done={(c) => go(`/customers/${c.id}`)} />}
  </>;
}
export function CustomerForm({ customer: c, close, done, initial }: { customer?: any; close: () => void; done: (c: any) => void; initial?: string }) {
  const t = useT(); const { form, onSubmit, pending } = useApiForm<any>(null, { fullName: c?.fullName ?? initial ?? '', phone: c?.phone ?? '', email: c?.email ?? '', address: c?.address ?? '', notes: c?.notes ?? '', location: c?.locationId ? { id: c.locationId, name: c.place } : null }, ({ location, ...v }) => { const b = { ...v, locationId: location?.id ?? null }; return c ? api.put(`/admin/customers/${c.id}`, b) : api.post('/admin/customers', b); }, { success: c ? 'Customer saved' : 'Customer added. We are emailing them the invitation.', onSuccess: (r) => { close(); done(r); } });
  return <Sheet open onClose={close} title={t(c ? 'Edit customer' : 'Add customer')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t(c ? 'Save' : 'Add and send invitation')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5">{!c && <p className="flex gap-3 rounded-panel bg-brand-soft p-4 text-sm text-brand-deep"><Send className="mt-0.5 size-4 shrink-0" />{t('We email them an invitation with a link. They choose their own password there, and can then sign in to the app and the website.')}</p>}<FormField name="fullName" label={t('Full name')} required>{(f, a) => <Input {...a} {...f} autoFocus />}</FormField><div className="grid gap-5 sm:grid-cols-2"><FormField name="phone" label={t('Phone number')}>{(f, a) => <Input {...a} {...f} type="tel" />}</FormField><FormField name="email" label={t('Email')} required>{(f, a) => <Input {...a} {...f} type="email" />}</FormField></div><FormField name="location" label={t('Village, town or city')}>{(f, a) => <Picker {...a} source="location" params={{ type: 'village,town,city,locality' }} value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField><FormField name="address" label={t('Address')}>{(f, a) => <Input {...a} {...f} />}</FormField><FormField name="notes" label={t('Team notes')} hint={t('Only your team can see this.')}>{(f, a) => <Textarea {...a} {...f} />}</FormField><button type="submit" className="hidden" /></form></FormProvider></Sheet>;
}
