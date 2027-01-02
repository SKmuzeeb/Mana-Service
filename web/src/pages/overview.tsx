import { ArrowRight, Bike, CalendarPlus, Check, CircleCheckBig, Flag, HardHat, LayoutGrid, MessageSquareWarning, PackageX, PhoneOff, Plus, Store, UserRoundX, type LucideIcon } from '@/components/pictures';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Delta, Empty, ErrorState, PageHead, Panel, PanelHead, Skeleton, Status } from '@/components/ui/display';
import { useAuth, useCan } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { clock, cn, date, inr, inrShort, num, shortDate } from '@/lib/utils';

interface Side { waiting: number; active: number; done: number; today: number }
/** One of the two businesses: what is going on now, and the two places to work in. */
function Business({ icon: I, title, hint, d, kind, links }: { icon: LucideIcon; title: string; hint: string; d: Side | null; kind: string; links: ReactNode }) {
  const t = useT();
  return <Panel className="flex flex-col overflow-hidden"><div className="flex items-center gap-3 px-5 pt-5"><span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand"><I className="size-5" /></span><div className="min-w-0"><h2 className="text-base font-semibold">{title}</h2><p className="truncate text-xs text-muted">{hint}</p></div></div>
    {d && <div className="mt-4 grid grid-cols-3 gap-px border-y bg-line">{([['Waiting', d.waiting, 'requested,pending_confirmation,confirmed'], ['Going on now', d.active, 'provider_assigned,in_progress'], ['Done today', d.done, 'completed']] as const).map(([l, n, s], i) => <Link key={l} to={`/bookings?kind=${kind}&status=${s}`} className="bg-white px-5 py-3.5 hover:bg-canvas"><span className={cn('tnum block text-[26px] font-semibold leading-8', !i && n > 0 && 'text-warn')}>{num(n)}</span><span className="block text-xs text-muted">{t(l)}</span></Link>)}</div>}
    <div className="mt-auto flex flex-wrap gap-2 p-4">{links}</div></Panel>;
}
export default function Overview() {
  const t = useT(), { user } = useAuth(), can = useCan(), { data: d, error, refetch } = useGet('/admin/dashboard', { refetchInterval: 30_000 });
  const h = Number(new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format());
  if (error) return <ErrorState error={error} retry={refetch} />;
  const s = d?.start, tasks = d ? [
    { n: d.bookings?.pending, text: 'bookings to confirm', to: '/bookings?status=requested,pending_confirmation', icon: CalendarPlus },
    { n: d.bookings?.unassigned, text: 'bookings and orders that nobody has taken yet', to: '/bookings?status=confirmed', icon: UserRoundX },
    { n: can('providers.view') && d.people.pendingProviders, text: 'service providers to approve', to: '/providers?status=pending', icon: HardHat },
    { n: can('providers.view') && d.people.pendingDelivery, text: 'delivery people to approve', to: '/delivery-team', icon: Bike },
    { n: can('tickets.view') && d.attention.openIssues, text: 'customer tickets to answer', to: '/tickets', icon: MessageSquareWarning },
    { n: can('reviews.view') && d.attention.flaggedReviews, text: 'reviews to check', to: '/tickets?view=reviews&status=flagged', icon: Flag },
    { n: s.outItems, text: 'items out of stock', to: '/stalls', icon: PackageX },
    { n: s.noPhone, text: 'stalls without a phone number', to: '/stalls', icon: PhoneOff },
  ].filter((x) => x.n) : [];
  const steps = d ? [
    { ok: s.contact, text: 'Write your office phone and email', hint: 'Customers and providers see them when they need help.', to: '/settings', perm: 'settings.manage' },
    { ok: s.services > 0, text: 'Add a service', hint: 'Such as cleaning or repair.', to: '/services/new', perm: 'services.manage' },
    { ok: s.stalls > 0, text: 'Add a stall', hint: 'Such as a kirana store or a chicken shop.', to: '/stalls?new=1', perm: 'services.publish' },
    { ok: s.items > 0, text: 'Add items to the stall', hint: 'A photo, a name and a price are enough.', to: '/stalls', perm: 'services.manage' },
    { ok: d.people.working > 0, text: 'Approve a service provider', hint: 'They sign up in the provider app.', to: '/providers', perm: 'providers.view' },
    { ok: d.people.delivering > 0, text: 'Approve a delivery person', hint: 'They choose Delivery in the provider app.', to: '/delivery-team', perm: 'providers.view' },
  ].filter((x) => can(x.perm)) : [], left = steps.filter((x) => !x.ok).length;
  return <>
    <PageHead title={`${t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening')}, ${user!.name.split(' ')[0]}`} description={date(new Date().toISOString())} actions={can('bookings.manage') && <Button asChild><Link to="/bookings/new"><CalendarPlus />{t('New booking')}</Link></Button>} />
    {!d ? <div className="space-y-5"><Skeleton className="h-28 rounded-panel" /><div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-52 rounded-panel" /><Skeleton className="h-52 rounded-panel" /></div><Skeleton className="h-72 rounded-panel" /></div> : <div className="space-y-5">
      <Panel><PanelHead title={t('To do now')} />{tasks.length ? <ul className="grid px-2 pb-3 sm:grid-cols-2">{tasks.map((x) => <li key={x.text}><Link to={x.to} className="group flex items-center gap-3 rounded-control px-3 py-2.5 hover:bg-canvas"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn-soft text-warn"><x.icon className="size-4" /></span><span className="min-w-0 flex-1"><b className="tnum font-semibold">{num(x.n)}</b> {t(x.text)}</span><ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" /></Link></li>)}</ul> : <p className="flex items-center gap-2.5 px-5 pb-5 text-sm text-muted"><CircleCheckBig className="size-5 text-ok" />{t('Nothing is waiting for you.')}</p>}</Panel>
      {left > 0 && <Panel><PanelHead title={t('Get ready to open')} hint={t('{n} of {m} done', { n: steps.length - left, m: steps.length })} /><ol className="grid gap-x-4 px-2 pb-3 sm:grid-cols-2 xl:grid-cols-3">{steps.map((x) => <li key={x.text}><Link to={x.to} className="flex items-start gap-3 rounded-control px-3 py-2.5 hover:bg-canvas"><span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', x.ok ? 'bg-ok text-white' : 'border-2 border-line-strong')}>{x.ok && <Check className="size-3.5" strokeWidth={3} />}</span><span className="min-w-0"><span className={cn('block text-sm font-medium', x.ok && 'text-muted line-through')}>{t(x.text)}</span>{!x.ok && <span className="block text-xs text-muted">{t(x.hint)}</span>}</span></Link></li>)}</ol></Panel>}
      <div className="grid gap-5 *:min-w-0 lg:grid-cols-2">
        <Business icon={HardHat} title={t('Services')} hint={t('A person comes to do the work. Paid by commission.')} d={d.work} kind="visit" links={<>{can('services.view') && <Button asChild variant="outline"><Link to="/services"><LayoutGrid />{t('All services')}</Link></Button>}{can('providers.view') && <Button asChild variant="outline"><Link to="/providers"><HardHat />{t('Service providers')}</Link></Button>}{can('services.manage') && <Button asChild variant="soft"><Link to="/services/new"><Plus />{t('Add service')}</Link></Button>}</>} />
        <Business icon={Bike} title={t('Deliveries')} hint={t('Items from your stalls, brought to the door.')} d={d.orders} kind="delivery" links={<>{can('services.view') && <Button asChild variant="outline"><Link to="/stalls"><Store />{t('Stalls & items')}</Link></Button>}{can('providers.view') && <Button asChild variant="outline"><Link to="/delivery-team"><Bike />{t('Delivery team')}</Link></Button>}{can('services.publish') && <Button asChild variant="soft"><Link to="/stalls?new=1"><Plus />{t('Add stall')}</Link></Button>}</>} /></div>
      {d.recentBookings && <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-3">
        <Panel className="overflow-hidden lg:col-span-2"><PanelHead title={t('Latest bookings and orders')} action={<Link to="/bookings" className="shrink-0 text-xs font-medium text-brand hover:underline">{t('View all')}</Link>} />{d.recentBookings.length ? <ul className="divide-y border-t">{d.recentBookings.map((b: any) => <li key={b.id}><Link to={`/bookings/${b.id}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-3 hover:bg-canvas sm:grid-cols-[1fr_130px_80px_140px]"><span className="min-w-0"><span className="block truncate font-medium">{b.serviceName}</span><span className="block truncate text-xs text-muted">{b.code} · {b.customerName}</span></span><span className="tnum hidden text-xs text-muted sm:block">{shortDate(b.scheduledDate)}, {clock(b.startTime)}</span><span className="tnum hidden text-right sm:block">{inr(b.total)}</span><span className="text-right"><Status value={b.status} /></span></Link></li>)}</ul> : <Empty compact title={t('No bookings yet')} />}</Panel>
        <Panel><PanelHead title={t('In numbers')} action={can('reports.view') && <Link to="/reports" className="shrink-0 text-xs font-medium text-brand hover:underline">{t('Reports')}</Link>} /><dl className="px-5 pb-3">{([[t('Bookings in 30 days'), <>{num(d.bookings.last30)} <Delta now={d.bookings.last30} before={d.bookings.previous30} /></>], ...(d.revenue ? [[t('Money in 30 days'), <>{inrShort(d.revenue.last30)} <Delta now={d.revenue.last30} before={d.revenue.previous30} /></>]] : []), [t('Customers'), num(d.people.customers)], [t('Service providers'), num(d.people.working)], [t('Delivery people'), num(d.people.delivering)], [t('Stalls'), num(s.stalls)]] as [string, ReactNode][]).map(([l, v]) => <div key={l} className="flex items-center justify-between gap-4 border-b border-line/70 py-2.5 last:border-0"><dt className="text-muted">{l}</dt><dd className="tnum flex items-center gap-2 font-semibold">{v}</dd></div>)}</dl></Panel></div>}
    </div>}
  </>;
}
