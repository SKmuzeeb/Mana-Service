import { CalendarCheck, Download, Plus } from '@/components/pictures';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useBookingColumns } from '@/components/booking-list';
import { DataTable } from '@/components/data-table';
import { NoMatches, useSearch } from '@/components/list-page';
import { Button } from '@/components/ui/button';
import { Empty, PageHead, Panel, Tabs } from '@/components/ui/display';
import { Checkbox, FilterSelect, Input, SearchInput } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { BookingRow } from '@/lib/types';
import { cn, label } from '@/lib/utils';

const TABS: [string, string, string[]][] = [['', 'All', ['all']], ['requested,pending_confirmation', 'To confirm', ['requested', 'pending_confirmation']], ['confirmed', 'Confirmed', ['confirmed']], ['provider_assigned', 'Provider assigned', ['provider_assigned']], ['in_progress', 'In progress', ['in_progress']], ['completed', 'Completed', ['completed']], ['cancelled,rejected', 'Cancelled or rejected', ['cancelled', 'rejected']]];
export default function Bookings() {
  const t = useT(); const can = useCan(); const { values: v, update, query } = useListState({ sort: '-createdAt' }); const [term, setTerm] = useSearch(v, update);
  const list = useList<BookingRow>('/admin/bookings', query); const counts = useGet<Record<string, number>>(`/admin/bookings/counts${v.kind ? `?kind=${v.kind}` : ''}`).data; const columns = useBookingColumns();
  const filtered = v.search || v.status || v.paymentStatus || v.from || v.to || v.unassigned || v.kind;
  return <>
    <PageHead title={t('Bookings & orders')} description={t('Services and deliveries in one list. Choose one kind to see only that.')} actions={<><Button variant="outline" onClick={() => api.download(`/admin/bookings/export${query}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button>{can('bookings.manage') && <Button asChild><Link to="/bookings/new"><Plus />{t('New booking')}</Link></Button>}</>} />
    <div className="mb-5 inline-flex rounded-[10px] border bg-white p-1" role="radiogroup" aria-label={t('Kind')}>{[['', 'Everything'], ['visit', 'Services'], ['delivery', 'Deliveries']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={(v.kind ?? '') === k} onClick={() => update({ kind: k || undefined })} className={cn('rounded-[7px] px-4 py-1.5 text-sm transition-colors', (v.kind ?? '') === k ? 'bg-brand font-medium text-white' : 'text-muted hover:text-ink')}>{t(l!)}</button>)}</div>
    <Tabs className="mb-4" value={v.status ?? ''} onChange={(s) => update({ status: s || undefined })} items={TABS.map(([value, l, keys]) => ({ value, label: t(l), count: counts && keys.reduce((a, k) => a + (counts[k] ?? 0), 0) }))} />
    <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search by number, customer, provider or service')} className="w-full sm:w-80" /><FilterSelect value={v.paymentStatus} onChange={(paymentStatus) => update({ paymentStatus })} all={t('Any payment')} options={['unpaid', 'partially_paid', 'paid', 'refunded'].map((s) => ({ value: s, label: t(label(s)) }))} />
      <div className="flex items-center gap-1.5 text-muted"><Input type="date" aria-label={t('From date')} value={v.from ?? ''} max={v.to} onChange={(e) => update({ from: e.target.value })} className="w-36" />–<Input type="date" aria-label={t('To date')} value={v.to ?? ''} min={v.from} onChange={(e) => update({ to: e.target.value })} className="w-36" /></div>
      <label htmlFor="unassigned" className="ml-1 flex h-9 items-center gap-2"><Checkbox id="unassigned" checked={v.unassigned === 'true'} onChange={(on) => update({ unassigned: on ? 'true' : undefined })} />{t('Without a provider')}</label></div>
      <DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} rowLink={(b) => `/bookings/${b.id}`} empty={filtered ? <NoMatches clear={() => { setTerm(''); update({ search: undefined, status: undefined, paymentStatus: undefined, from: undefined, to: undefined, unassigned: undefined, kind: undefined }); }} /> : <Empty icon={<CalendarCheck />} title={t('No bookings yet')} action={can('bookings.manage') && <Button asChild><Link to="/bookings/new"><Plus />{t('New booking')}</Link></Button>}>{t('Requests from the customer app appear here. You can also book for someone who calls.')}</Empty>} /></Panel>
  </>;
}
