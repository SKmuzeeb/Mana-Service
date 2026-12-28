import { ArrowRight, CalendarPlus, ChartNoAxesColumn, Flag, HardHat, MessageSquareWarning, Plus, UserPlus, UserRoundX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { GOLD, Chart, NAVY, RankBars } from '@/components/charts';
import { Thumb } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Avatar, Delta, Empty, ErrorState, PageHead, Panel, PanelHead, Rating, Skeleton, Status } from '@/components/ui/display';
import { useAuth, useCan } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago, cn, clock, date, inr, inrShort, month, num, shortDate } from '@/lib/utils';

function Metric({ label, value, detail, to }: { label: string; value: ReactNode; detail?: ReactNode; to: string }) {
  return <Link to={to} className="group block bg-white px-5 py-4 transition-colors hover:bg-[#fbf9f6]"><div className="text-xs text-muted">{label}</div><div className="tnum mt-1 text-[24px] font-semibold leading-8 tracking-tight">{value}</div><div className="mt-0.5 flex min-h-5 items-center gap-1.5 text-xs text-muted">{detail}</div></Link>;
}
const More = ({ to }: { to: string }) => { const t = useT(); return <Link to={to} className="shrink-0 text-xs font-medium text-brand hover:underline">{t('View all')}</Link>; };
const Quick = ({ to, icon: I, label }: { to: string; icon: LucideIcon; label: string }) => <Button asChild variant="outline"><Link to={to}><I />{label}</Link></Button>;

export default function Overview() {
  const t = useT(); const { user } = useAuth(); const can = useCan();
  const { data: d, error, refetch } = useGet('/admin/dashboard');
  const h = Number(new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format());
  if (error) return <ErrorState error={error} retry={refetch} />;
  const tasks = d ? [
    { n: d.bookings?.pending, text: 'bookings waiting for confirmation', to: '/bookings?status=requested,pending_confirmation', icon: CalendarPlus },
    { n: d.bookings?.unassigned, text: 'confirmed bookings without a provider', to: '/bookings?status=confirmed', icon: UserRoundX },
    { n: can('providers.view') && d.people.pendingProviders, text: 'providers waiting for approval', to: '/providers?status=pending', icon: HardHat },
    { n: can('tickets.view') && d.attention.openIssues, text: 'customer tickets open', to: '/tickets', icon: MessageSquareWarning },
    { n: can('reviews.view') && d.attention.flaggedReviews, text: 'reviews flagged', to: '/tickets?view=reviews&status=flagged', icon: Flag },
  ].filter((x) => x.n) : [];
  const sum = d?.trend?.reduce((a: number, r: any) => a + r.bookings, 0) ?? 0;
  return <>
    <PageHead title={`${t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening')}, ${user!.name.split(' ')[0]}`} description={d?.bookings ? t('{n} visits are scheduled for today.', { n: d.bookings.today }) : date(new Date().toISOString())}
      actions={<>{can('reports.view') && <Quick to="/reports" icon={ChartNoAxesColumn} label={t('Reports')} />}{can('providers.manage') && <Quick to="/providers?new=1" icon={UserPlus} label={t('Add provider')} />}{can('bookings.manage') && <Quick to="/bookings/new" icon={CalendarPlus} label={t('New booking')} />}{can('services.manage') && <Button asChild><Link to="/services/new"><Plus />{t('Add service')}</Link></Button>}</>} />
    {!d ? <div className="space-y-5"><Skeleton className="h-28 rounded-panel" /><div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-80 rounded-panel lg:col-span-2" /><Skeleton className="h-80 rounded-panel" /></div><Skeleton className="h-72 rounded-panel" /></div> : <div className="space-y-5">
      <Panel className={cn('grid grid-cols-2 gap-px overflow-hidden bg-line', d.revenue ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
        {d.bookings && <Metric to="/bookings" label={t('Total bookings')} value={num(d.bookings.total)} detail={<><Delta now={d.bookings.last30} before={d.bookings.previous30} />{t('{n} in 30 days', { n: num(d.bookings.last30) })}</>} />}
        {d.bookings && <Metric to="/bookings?status=completed" label={t('Completed bookings')} value={num(d.bookings.completed)} detail={t('{n} pending', { n: num(d.bookings.pending) })} />}
        {d.revenue && <Metric to="/reports?report=revenue" label={t('Revenue')} value={inrShort(d.revenue.total)} detail={<><Delta now={d.revenue.last30} before={d.revenue.previous30} />{t('{n} in 30 days', { n: inrShort(d.revenue.last30) })}</>} />}
        {d.services && <Metric to="/services" label={t('Total services')} value={num(d.services.total)} detail={t('{a} published, {b} draft', { a: d.services.published, b: d.services.draft })} />}
        <div className={cn('grid grid-cols-2 gap-px bg-line', d.revenue && 'max-lg:col-span-2')}><Metric to="/providers" label={t('Providers')} value={num(d.people.providers)} detail={t('{n} pending', { n: d.people.pendingProviders })} /><Metric to="/customers" label={t('Customers')} value={num(d.people.customers)} detail={t('{n} new', { n: d.people.newCustomers })} /></div>
      </Panel>
      {!!tasks.length && <Panel><PanelHead title={t('Needs your attention')} /><ul className="grid px-2 pb-2 sm:grid-cols-2 xl:grid-cols-3">{tasks.map((x) => <li key={x.to}><Link to={x.to} className="group flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-canvas"><x.icon className="size-4 shrink-0 text-warn" /><span className="min-w-0 flex-1 truncate"><b className="tnum font-semibold">{num(x.n)}</b> {t(x.text)}</span><ArrowRight className="size-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" /></Link></li>)}</ul></Panel>}
      {d.trend && <div className="grid gap-5 *:min-w-0 lg:grid-cols-3">
        <Panel className="lg:col-span-2"><PanelHead title={t('Booking trend')} hint={t('{n} new bookings in the last 30 days', { n: num(sum) })} className="pb-0" /><div className="px-3 pb-4 pr-5"><Chart data={d.trend} series={[{ key: 'bookings', label: t('Bookings'), color: NAVY }]} x={shortDate} /></div></Panel>
        <Panel><PanelHead title={t('Services by category')} action={<More to="/categories" />} /><div className="px-5 pb-5 pt-1">{d.categories?.length ? <RankBars items={d.categories.map((c: any) => ({ id: c.id, label: <Link className="hover:text-brand" to={`/services?categoryId=${c.id}`}>{c.name}</Link>, value: c.services }))} /> : <p className="py-10 text-center text-muted">{t('No services yet')}</p>}</div></Panel>
      </div>}
      {d.recentBookings && <div className="grid gap-5 *:min-w-0 lg:grid-cols-3">
        <Panel className="overflow-hidden lg:col-span-2"><PanelHead title={t('Recent bookings')} action={<More to="/bookings" />} />{d.recentBookings.length ? <ul className="divide-y border-t">{d.recentBookings.map((b: any) => <li key={b.id}><Link to={`/bookings/${b.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-3 hover:bg-[#fbf9f6] sm:grid-cols-[1fr_150px_90px_150px]"><span className="min-w-0"><span className="block truncate font-medium">{b.serviceName}</span><span className="block truncate text-xs text-muted">{b.code} · {b.customerName}</span></span><span className="tnum hidden text-xs text-muted sm:block">{shortDate(b.scheduledDate)}, {clock(b.startTime)}</span><span className="tnum hidden text-right sm:block">{inr(b.total)}</span><span className="text-right"><Status value={b.status} /></span></Link></li>)}</ul> : <Empty compact title={t('No bookings yet')} />}</Panel>
        <Panel><PanelHead title={t('Monthly bookings')} hint={t('Completed and cancelled')} className="pb-0" /><div className="px-3 pb-4 pr-5"><Chart kind="bar" height={282} data={d.monthly} series={[{ key: 'completed', label: t('Completed'), color: NAVY }, { key: 'cancelled', label: t('Cancelled'), color: GOLD }]} x={month} /></div></Panel>
      </div>}
      <div className="grid gap-5 *:min-w-0 lg:grid-cols-2 xl:grid-cols-3">
        {d.popular && <Panel><PanelHead title={t('Top services')} hint={t('Last 90 days')} action={can('reports.view') && <More to="/reports?report=services" />} /><ul className="px-2 pb-2">{d.popular.map((s: any) => <li key={s.id}><Link to={`/services/${s.id}`} className="flex items-center gap-3 rounded-control px-3 py-2 hover:bg-canvas"><Thumb src={s.thumbnailUrl} icon={s.icon} className="size-9" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.name}</span><span className="block text-xs text-muted">{s.category}</span></span><span className="text-right"><span className="tnum block font-medium">{t('{n} bookings', { n: s.bookings })}</span><span className="text-xs"><Rating value={s.ratingAvg} count={s.ratingCount} /></span></span></Link></li>)}</ul></Panel>}
        {d.providers && <Panel><PanelHead title={t('Top providers')} hint={t('Last 90 days')} action={can('reports.view') && <More to="/reports?report=providers" />} /><ul className="px-2 pb-2">{d.providers.map((p: any) => <li key={p.id}><Link to={`/providers/${p.id}`} className="flex items-center gap-3 rounded-control px-3 py-2 hover:bg-canvas"><Avatar name={p.name} src={p.photoUrl} size={36} /><span className="min-w-0 flex-1 truncate font-medium">{p.name}</span><span className="text-right"><span className="tnum block font-medium">{t('{n} completed', { n: p.completed })}</span><span className="text-xs"><Rating value={p.ratingAvg} count={p.ratingCount} /></span></span></Link></li>)}</ul></Panel>}
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:max-xl:col-span-2 lg:max-xl:grid-cols-2">
          {!!d.pendingProviders?.length && <Panel><PanelHead title={t('Pending approvals')} action={<More to="/providers?status=pending" />} /><ul className="px-2 pb-2">{d.pendingProviders.slice(0, 3).map((p: any) => <li key={p.id}><Link to={`/providers/${p.id}`} className="flex items-center gap-3 rounded-control px-3 py-2 hover:bg-canvas"><Avatar name={p.fullName} src={p.photoUrl} size={32} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.fullName}</span><span className="block truncate text-xs text-muted">{p.place}</span></span><span className="text-xs text-muted">{ago(p.createdAt)}</span></Link></li>)}</ul></Panel>}
          {!!d.recentServices?.length && <Panel><PanelHead title={t('Recently added services')} action={<More to="/services" />} /><ul className="px-2 pb-2">{d.recentServices.slice(0, 3).map((s: any) => <li key={s.id}><Link to={`/services/${s.id}`} className="flex items-center gap-3 rounded-control px-3 py-2 hover:bg-canvas"><Thumb src={s.thumbnailUrl} icon={s.icon} className="size-8" /><span className="min-w-0 flex-1 truncate font-medium">{s.name}</span><Status value={s.status} /></Link></li>)}</ul></Panel>}
        </div>
      </div>
    </div>}
  </>;
}
