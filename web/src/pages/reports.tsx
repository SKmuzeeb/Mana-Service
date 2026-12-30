import { useQuery } from '@tanstack/react-query';
import { ChartNoAxesColumn, Download } from '@/components/pictures';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { GOLD, Chart, NAVY, RankBars, type Series } from '@/components/charts';
import { Button } from '@/components/ui/button';
import { Delta, Empty, ErrorState, PageHead, Panel, PanelHead, Skeleton, Tabs } from '@/components/ui/display';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn, date, inr, inrShort, label, month, num, shortDate, today } from '@/lib/utils';

const REPORTS: [string, string][] = [['bookings', 'Bookings'], ['revenue', 'Revenue'], ['services', 'Popular services'], ['providers', 'Provider performance'], ['customers', 'Customer growth'], ['locations', 'Locations'], ['cancellations', 'Cancellations']];
const SERIES: Record<string, { kind: 'area' | 'bar'; money?: boolean; items: [string, string][] }> = { bookings: { kind: 'bar', items: [['completed', 'Completed'], ['cancelled', 'Cancelled']] }, revenue: { kind: 'bar', money: true, items: [['net', 'Net revenue']] }, customers: { kind: 'bar', items: [['newCustomers', 'New customers'], ['activeCustomers', 'Customers who booked']] }, cancellations: { kind: 'bar', items: [['cancelled', 'Cancelled']] } };
const SUMMARY: Record<string, string> = { bookings: 'Bookings', completed: 'Completed', cancelled: 'Cancelled', customers: 'Customers', net: 'Net revenue', refunded: 'Refunded', outstanding: 'Outstanding', newCustomers: 'New customers', total: 'Total customers', repeatCustomers: 'Repeat customers', rate: 'Cancellation rate', byCustomer: 'By customers', byProvider: 'By providers' };
const MONEY = ['net', 'refunded', 'outstanding'];
export default function Reports() {
  const t = useT(); const can = useCan(); const { values: v, update } = useListState({ report: 'bookings', from: today(-89), to: today() }); const q = `?from=${v.from}&to=${v.to}`;
  const { data: d, error, refetch, isPlaceholderData } = useQuery({ queryKey: ['report', v.report, q], queryFn: () => api.get(`/admin/reports/${v.report}${q}`) });
  const ranges: [string, number][] = [['30 days', -29], ['90 days', -89], ['12 months', -364]]; const s = SERIES[v.report!]; const fmtP = d?.unit === 'month' ? month : shortDate;
  const items: Series[] = s?.items.map(([key, l], i) => ({ key, label: t(l), color: i ? GOLD : NAVY })) ?? [];
  const cell = (c: any, r: any) => { const x = r[c.key]; return x == null ? '–' : c.format === 'money' ? inr(x) : c.key === 'period' ? (d.unit === 'month' ? month(x) : date(x)) : c.key === 'rating' ? (x ? Number(x).toFixed(1) : '–') : c.key === 'cancelledBy' ? t(label(x === 'admin' ? 'team' : x)) : typeof x === 'number' ? num(x) : x; };
  const link = v.report === 'services' ? '/services/' : v.report === 'providers' ? '/providers/' : null; const rank = ['services', 'providers', 'locations'].includes(v.report!); const rankKey = v.report === 'providers' ? 'completed' : 'bookings'; const numeric = (c: any) => c.format === 'money' || !['period', 'name', 'category', 'place', 'state', 'reason', 'cancelledBy'].includes(c.key);
  const rows = d ? (d.series === undefined || v.report === 'cancellations' ? d.rows : [...d.rows].reverse()) : [];
  return <>
    <PageHead title={t('Reports & Analytics')} description={`${date(v.from)} – ${date(v.to)}`} actions={<Button variant="outline" onClick={() => api.download(`/admin/reports/${v.report}/export${q}`).catch((e) => toast.error(e.message))}><Download />{t('Export CSV')}</Button>} />
    <Tabs className="mb-4" value={v.report!} onChange={(report) => update({ report })} items={REPORTS.filter(([k]) => k !== 'revenue' || can('reports.financial')).map(([value, l]) => ({ value, label: t(l) }))} />
    <div className="mb-5 flex flex-wrap items-center gap-2"><div role="group" aria-label={t('Period')} className="flex rounded-control border border-line-strong bg-white p-0.5">{ranges.map(([l, n]) => { const on = v.from === today(n) && v.to === today(); return <button key={l} aria-pressed={on} onClick={() => update({ from: today(n), to: today() })} className={cn('rounded-md px-3 py-1.5 text-xs', on ? 'bg-brand-soft font-medium text-brand-deep' : 'text-muted hover:text-ink')}>{t(l)}</button>; })}</div><Input type="date" aria-label={t('From date')} value={v.from} max={v.to} onChange={(e) => e.target.value && update({ from: e.target.value })} className="w-36" /><span className="text-muted">–</span><Input type="date" aria-label={t('To date')} value={v.to} min={v.from} onChange={(e) => e.target.value && update({ to: e.target.value })} className="w-36" /></div>
    {error ? <ErrorState error={error} retry={refetch} /> : !d ? <Skeleton className="h-96 rounded-panel" /> : !d.rows.length ? <Panel><Empty icon={<ChartNoAxesColumn />} title={t('No activity in this period')}>{t('Choose a longer range.')}</Empty></Panel> : <div className={cn('space-y-5', isPlaceholderData && 'opacity-60')}>
      {d.summary && <Panel className="flex flex-wrap gap-px overflow-hidden bg-line">{Object.entries(d.summary).filter(([k]) => k !== 'previous').map(([k, x]: any, i) => <div key={k} className="min-w-36 flex-1 bg-white px-5 py-4"><div className="text-xs text-muted">{t(SUMMARY[k] ?? label(k))}</div><div className="tnum mt-1 text-[22px] font-semibold leading-8">{MONEY.includes(k) ? inrShort(x) : k === 'rate' ? `${x}%` : num(x)}</div><div className="flex min-h-5 items-center gap-1.5 text-xs text-muted">{i === 0 && d.summary.previous !== undefined && <><Delta now={x} before={d.summary.previous} />{d.summary.previous > 0 && t('vs previous period')}</>}</div></div>)}</Panel>}
      {s && d.series && <Panel className="p-5"><Chart data={d.series} series={items} kind={s.kind} x={fmtP} y={s.money ? inr : num} axisY={s.money ? inrShort : num} height={290} /></Panel>}
      {rank && <Panel><PanelHead title={t(v.report === 'providers' ? 'Most completed bookings' : 'Most bookings')} /><div className="px-5 pb-6 pt-1"><RankBars items={d.rows.slice(0, 8).map((r: any) => ({ id: r.id, label: r.name, value: r[rankKey] }))} /></div></Panel>}
      <Panel className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b text-xs text-muted">{d.columns.map((c: any) => <th key={c.key} className={cn('h-10 whitespace-nowrap px-3 font-medium first:pl-5 last:pr-5', numeric(c) && 'text-right')}>{t(c.label)}</th>)}</tr></thead><tbody>{rows.map((r: any, i: number) => <tr key={r.id ?? i} className="border-b last:border-0">{d.columns.map((c: any, j: number) => <td key={c.key} className={cn('tnum h-11 whitespace-nowrap px-3 first:pl-5 last:pr-5', numeric(c) && 'text-right')}>{j === 0 && link ? <Link to={link + r.id} className="font-medium hover:text-brand">{cell(c, r)}</Link> : cell(c, r)}</td>)}</tr>)}</tbody></table></Panel></div>}
  </>;
}
