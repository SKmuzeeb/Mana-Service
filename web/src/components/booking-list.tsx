import { Link } from 'react-router';
import { useList } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { BookingRow } from '@/lib/types';
import { useState } from 'react';
import { quantity } from '@/lib/units';
import { clock, inr, shortDate } from '@/lib/utils';
import { DataTable, type Column } from './data-table';
import { Empty, Status } from './ui/display';

export function useBookingColumns(): Column<BookingRow>[] {
  const t = useT();
  return [
    { key: 'code', label: t('Booking'), sort: 'code', className: 'min-w-52 max-w-72', cell: (b) => <div className="min-w-0"><Link to={`/bookings/${b.id}`} className="block truncate font-medium hover:text-brand">{b.serviceName}</Link><div className="tnum truncate text-xs text-muted" title={b.itemsText ?? undefined}>{[b.code, b.delivery && t('Delivery'), quantity(b.quantity, b.unit), b.itemsText?.includes(',') && b.itemsText].filter(Boolean).join(' · ')}</div></div> },
    { key: 'customer', label: t('Customer'), sort: 'customer', cell: (b) => <span className="whitespace-nowrap">{b.customerName}</span> },
    { key: 'provider', label: t('Provider'), from: 'lg', cell: (b) => b.providerName ? <span className="whitespace-nowrap">{b.providerName}</span> : <span className="text-muted">{t('Not assigned')}</span> },
    { key: 'when', label: t('Scheduled'), sort: 'scheduled', cell: (b) => <span className="tnum whitespace-nowrap">{shortDate(b.scheduledDate)}, {clock(b.startTime)}</span> },
    { key: 'place', label: t('Location'), from: '2xl', className: 'max-w-48', cell: (b) => <span className="block truncate">{b.place ?? '–'}</span> },
    { key: 'total', label: t('Price'), sort: 'price', align: 'right', cell: (b) => <span className="tnum">{b.price == null ? t('To quote') : inr(b.total)}</span> },
    { key: 'payment', label: t('Payment'), from: 'xl', cell: (b) => <Status value={b.paymentStatus} /> },
    { key: 'status', label: t('Status'), sort: 'status', cell: (b) => <Status value={b.status} /> },
  ];
}
/** Booking history inside a provider or customer profile. */
export function BookingHistory({ filter }: { filter: string }) {
  const t = useT(); const [page, setPage] = useState(1); const list = useList<BookingRow>('/admin/bookings', `?${filter}&pageSize=10&sort=-scheduled&page=${page}`);
  const own = filter.startsWith('customerId') ? 'customer' : filter.startsWith('providerId') ? 'provider' : '';
  return <DataTable query={list} columns={useBookingColumns().filter((c) => c.key !== own)} onPage={setPage} rowLink={(b) => `/bookings/${b.id}`} empty={<Empty compact title={t('No bookings yet')} />} />;
}
