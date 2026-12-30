import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { BadgePercent, Bell, Bike, CalendarCheck, ChartNoAxesColumn, ChevronDown, ChevronRight, CircleUser, HardHat, House, Languages, Layers, LayoutGrid, LogOut, MapPin, MessageSquareWarning, Menu as MenuIcon, PanelLeft, Search, Settings, Smartphone, Store, Tags, Users, WalletCards, X, type LucideIcon } from '@/components/pictures';
import { Dialog as D } from 'radix-ui';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { usePopups, type News } from '@/lib/popups';
import { api, qs } from '@/lib/api';
import { useAuth, useCan } from '@/lib/auth';
import { useAction, useDebounced } from '@/lib/hooks';
import { LANGUAGES, useI18n, useT } from '@/lib/i18n';
import { ago, cn } from '@/lib/utils';
import { BrandLoader, LogoMark } from './logo';
import { Button } from './ui/button';
import { Avatar, Empty, Skeleton } from './ui/display';
import { Menu, Popover, Tip } from './ui/overlays';

interface Item { to: string; label: string; icon: LucideIcon; perm?: string[] }
/** Two businesses, kept apart: services with their providers, and deliveries with their stalls. What is set up once stays folded. */
const NAV: { title?: string; folded?: boolean; items: Item[] }[] = [
  { items: [{ to: '/', label: 'Home', icon: House }, { to: '/bookings', label: 'Bookings & orders', icon: CalendarCheck, perm: ['bookings.view'] }] },
  { title: 'Services', items: [{ to: '/services', label: 'All services', icon: LayoutGrid, perm: ['services.view'] }, { to: '/providers', label: 'Service providers', icon: HardHat, perm: ['providers.view'] }, { to: '/wallet', label: 'Wallets & withdrawals', icon: WalletCards, perm: ['wallet.view', 'wallet.manage'] }] },
  { title: 'Deliveries', items: [{ to: '/stalls', label: 'Stalls & items', icon: Store, perm: ['services.view'] }, { to: '/delivery-team', label: 'Delivery team', icon: Bike, perm: ['providers.view'] }] },
  { title: 'Customers', items: [{ to: '/customers', label: 'Customers', icon: Users, perm: ['customers.view'] }, { to: '/tickets', label: 'Tickets & Reviews', icon: MessageSquareWarning, perm: ['tickets.view', 'reviews.view'] }, { to: '/promotions', label: 'Offers & banners', icon: BadgePercent, perm: ['promotions.view'] }] },
  { title: 'Setup', folded: true, items: [{ to: '/groups', label: 'Home page tabs', icon: Layers, perm: ['categories.view'] }, { to: '/categories', label: 'Categories', icon: Tags, perm: ['categories.view'] }, { to: '/locations', label: 'Locations', icon: MapPin, perm: ['locations.view'] }, { to: '/reports', label: 'Reports', icon: ChartNoAxesColumn, perm: ['reports.view'] }, { to: '/translations', label: 'Languages', icon: Languages, perm: ['translations.view'] }, { to: '/apps', label: 'Mobile apps', icon: Smartphone, perm: ['settings.manage'] }] },
];
const SETTINGS: Item = { to: '/settings', label: 'Settings', icon: Settings, perm: ['settings.manage', 'team.manage', 'roles.manage', 'audit.view', 'problems.view'] };
const EXTRA: Record<string, string> = { '/account': 'Your account' };

function NavItem({ item, mini, onGo }: { item: Item; mini: boolean; onGo?: () => void }) {
  const t = useT();
  return <Tip label={t(item.label)} side="right" disabled={!mini}><NavLink to={item.to} end={item.to === '/'} onClick={onGo} aria-label={mini ? t(item.label) : undefined}
    className={({ isActive }) => cn('group relative flex h-9 items-center gap-3 rounded-control text-sm transition-colors', mini ? 'justify-center' : 'px-3', isActive ? 'bg-hover font-medium text-white before:absolute before:-left-3 before:top-2 before:h-5 before:w-[3px] before:rounded-r-full before:bg-gold-bright' : 'text-muted hover:bg-hover hover:text-white')}>
    {({ isActive }) => <><item.icon className={cn('size-[18px] shrink-0', isActive ? 'text-gold-bright' : 'text-muted group-hover:text-white')} strokeWidth={1.75} />{!mini && <span className="truncate">{t(item.label)}</span>}</>}</NavLink></Tip>;
}
function Nav({ mini, onGo }: { mini: boolean; onGo?: () => void }) {
  const t = useT(); const can = useCan(); const ok = (i: Item) => !i.perm || can(...i.perm); const { pathname } = useLocation(), [setup, setSetup] = useState(() => localStorage.getItem('mana-setup') === 'open');
  const fold = () => { localStorage.setItem('mana-setup', setup ? '' : 'open'); setSetup(!setup); };
  return <><nav aria-label={t('Main')} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 [scrollbar-width:thin]">{NAV.map((g, i) => { const items = g.items.filter(ok), shut = !!g.folded && !mini && !setup && !items.some((x) => pathname.startsWith(x.to)); return items.length ? <div key={i} className={cn(i && (mini ? 'mt-3 border-t pt-3' : 'mt-5'))}>{g.title && !mini && (g.folded ? <button type="button" onClick={fold} aria-expanded={!shut} className="mb-1 flex w-full items-center justify-between rounded-control px-3 py-1 text-2xs font-semibold uppercase tracking-wide text-muted hover:text-white">{t(g.title)}<ChevronDown className={cn('size-3.5 transition-transform', shut && '-rotate-90')} /></button> : <div className="mb-1 px-3 text-2xs font-semibold uppercase tracking-wide text-muted">{t(g.title)}</div>)}<div className={cn('space-y-0.5', shut && 'hidden')}>{items.map((x) => <NavItem key={x.to} item={x} mini={mini} onGo={onGo} />)}</div></div> : null; })}</nav>
    {ok(SETTINGS) && <div className="border-t px-3 py-3"><NavItem item={SETTINGS} mini={mini} onGo={onGo} /></div>}</>;
}
const Brand = ({ mini }: { mini: boolean }) => <Link to="/" className="flex items-center gap-2.5" aria-label="Homiwell"><LogoMark size={38} plain />{!mini && <span aria-hidden className="leading-tight text-white"><span className="block text-[20px] font-bold tracking-[-0.02em]">Homiwell</span><span className="mt-0.5 block w-fit rounded-[5px] bg-gold px-1.5 text-[10.5px] font-bold uppercase leading-[16px] tracking-[0.06em] text-gold-ink">Admin</span></span>}</Link>;

export function Layout() {
  const t = useT(); const { pathname } = useLocation();
  const [mini, setMini] = useState(() => localStorage.getItem('mana-nav') === 'mini'), [drawer, setDrawer] = useState(false);
  const toggle = () => { localStorage.setItem('mana-nav', mini ? 'full' : 'mini'); setMini(!mini); };
  const all = [...NAV.flatMap((g) => g.items), SETTINGS];
  const root = '/' + (pathname.split('/')[1] ?? ''); const here = all.find((i) => i.to === root)?.label ?? EXTRA[root] ?? '';
  const deep = pathname.split('/').length > 2;
  useEffect(() => { document.title = here ? `${t(here)} · Homiwell` : 'Homiwell'; window.scrollTo(0, 0); }, [pathname, here, t]);
  return <div className="min-h-dvh">
    <a href="#main" className="sr-only z-70 rounded-control bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-3">{t('Skip to content')}</a>
    <aside className={cn('fixed inset-y-0 left-0 on-navy z-30 hidden flex-col bg-brand transition-[width] duration-200 lg:flex', mini ? 'w-[68px]' : 'w-[252px]')}><div className={cn('flex h-[68px] shrink-0 items-center', mini ? 'justify-center' : 'px-5')}><Brand mini={mini} /></div><Nav mini={mini} /></aside>
    <D.Root open={drawer} onOpenChange={setDrawer}><D.Portal><D.Overlay className="fixed inset-0 z-50 bg-ink/30 animate-in fade-in-0" /><D.Content className="fixed inset-y-0 left-0 z-50 flex w-72 on-navy max-w-[85vw] flex-col bg-brand shadow-pop outline-none animate-in slide-in-from-left"><D.Title className="sr-only">{t('Main')}</D.Title><D.Description className="sr-only">{t('Main')}</D.Description><div className="flex h-[68px] items-center justify-between px-5"><Brand mini={false} /><D.Close asChild><Button variant="ghost" size="iconSm" aria-label={t('Close')}><X /></Button></D.Close></div><Nav mini={false} onGo={() => setDrawer(false)} /></D.Content></D.Portal></D.Root>
    <div className={cn('transition-[padding] duration-200', mini ? 'lg:pl-[68px]' : 'lg:pl-[252px]')}>
      <header className="sticky top-0 z-20 flex h-15 items-center gap-2 border-b bg-canvas/90 px-4 backdrop-blur-sm sm:px-6">
        <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setDrawer(true)} aria-label={t('Open menu')}><MenuIcon className="size-5!" /></Button>
        <Tip label={t(mini ? 'Expand sidebar' : 'Collapse sidebar')} side="bottom"><Button variant="ghost" size="icon" className="-ml-2 hidden lg:inline-flex" onClick={toggle} aria-expanded={!mini} aria-label={t(mini ? 'Expand sidebar' : 'Collapse sidebar')}><PanelLeft /></Button></Tip>
        <nav aria-label={t('Breadcrumb')} className="flex min-w-0 items-center gap-1.5 text-sm">{deep ? <Link to={root} className="truncate text-muted hover:text-ink">{t(here)}</Link> : <span className="truncate font-medium">{t(here)}</span>}{deep && <><ChevronRight className="size-3.5 shrink-0 text-muted" /><span className="truncate font-medium" id="crumb">{t(pathname.endsWith('/new') ? 'New' : pathname.endsWith('/edit') ? 'Edit' : 'Details')}</span></>}</nav>
        <div className="ml-auto flex items-center gap-1"><GlobalSearch /><LanguageMenu /><Notifications /><Account /></div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-7 sm:px-6 lg:px-8"><Suspense fallback={<BrandLoader />}><Outlet /></Suspense></main>
    </div>
  </div>;
}

function LanguageMenu() {
  const { lang, setLang, t } = useI18n(); const { user } = useAuth();
  const cur = LANGUAGES.find((l) => l.code === lang)!;
  return <Menu trigger={<Button variant="ghost" size="md" className="px-2.5" aria-label={`${t('Language')}: ${cur.name}`}><Languages /><span className="hidden sm:inline">{cur.native}</span></Button>} items={LANGUAGES.map((l) => ({ label: l.native, checked: l.code === lang, onSelect: () => { setLang(l.code); if (user) api.patch('/admin/me', { language: l.code }).catch(() => {}); } }))} />;
}
function Account() {
  const { user, signOut } = useAuth(); const t = useT(); const go = useNavigate();
  return <Menu trigger={<button className="ml-1 rounded-full" aria-label={t('Account menu')}><Avatar name={user!.name} src={user!.avatarUrl} size={32} /></button>} header={<div className="mb-1 border-b px-2.5 pb-2.5 pt-1.5"><div className="text-sm font-medium">{user!.name}</div><div className="text-xs text-muted">{t(user!.role)}</div></div>}
    items={[{ label: t('Your account'), icon: <CircleUser />, onSelect: () => go('/account') }, { label: t('Sign out'), icon: <LogOut />, separated: true, onSelect: signOut }]} />;
}
function Notifications() {
  const t = useT(); const go = useNavigate(); const [open, setOpen] = useState(false);
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: () => api.get<{ unread: number; items: News[] }>('/admin/notifications'), refetchInterval: 30_000 });
  const read = useAction((id?: string) => api.post('/admin/notifications/read', { id }));
  usePopups(data?.items, (n) => { read.mutate(n.id); if (n.link?.startsWith('/')) go(n.link); });
  return <Popover open={open} onOpenChange={setOpen} className="w-[min(380px,calc(100vw-24px))]" trigger={<Button variant="ghost" size="icon" className="relative" aria-label={data?.unread ? t('Notifications, {n} unread', { n: data.unread }) : t('Notifications')}><Bell />{!!data?.unread && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-danger ring-2 ring-canvas" />}</Button>}>
    <div className="flex items-center justify-between border-b px-4 py-3"><span className="text-sm font-semibold">{t('Notifications')}</span>{!!data?.unread && <button onClick={() => read.mutate(undefined)} className="text-xs font-medium text-brand hover:underline">{t('Mark all as read')}</button>}</div>
    <div className="max-h-[60vh] overflow-y-auto">{!data ? <div className="space-y-3 p-4"><Skeleton /><Skeleton className="w-2/3" /></div> : !data.items.length ? <Empty compact icon={<Bell />} title={t('You are all caught up')}>{t('New bookings and applications will appear here.')}</Empty>
      : data.items.map((n) => <button key={n.id} onClick={() => { if (!n.readAt) read.mutate(n.id); if (n.link?.startsWith('/')) { go(n.link); setOpen(false); } }} className="flex w-full gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-canvas"><span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-line-strong' : 'bg-brand')} /><span className="min-w-0"><span className="block text-sm font-medium">{n.title}</span>{n.body && <span className="block text-xs text-muted">{n.body}</span>}<span className="mt-0.5 block text-2xs text-muted">{ago(n.createdAt)}</span></span></button>)}</div>
  </Popover>;
}

function GlobalSearch() {
  const t = useT(); const go = useNavigate(); const can = useCan();
  const [open, setOpen] = useState(false), [term, setTerm] = useState(''); const q = useDebounced(term.trim(), 200);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((o) => !o); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const { data, isFetching } = useQuery({ queryKey: ['search', q], queryFn: () => api.get<Record<string, { id: string; title: string; subtitle: string; stallId?: string | null }[]>>(`/admin/search${qs({ q })}`), enabled: open && q.length > 1 });
  const pick = (to: string) => { go(to); setOpen(false); setTerm(''); };
  const groups = (['bookings', 'stalls', 'services', 'providers', 'customers'] as const).filter((k) => data?.[k]?.length);
  const icons = { bookings: CalendarCheck, stalls: Store, services: LayoutGrid, providers: HardHat, customers: Users }, titles = { bookings: 'Bookings & orders', stalls: 'Stalls & items', services: 'Services', providers: 'Providers and delivery people', customers: 'Customers' };
  const row = 'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 data-[selected=true]:bg-hover', head = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:text-muted';
  const pages: ReactNode = <Command.Group heading={t('Go to')} className={head}>{[...NAV.flatMap((g) => g.items), SETTINGS].filter((i) => (!i.perm || can(...i.perm)) && (!q || t(i.label).toLowerCase().includes(q.toLowerCase()))).map((i) => <Command.Item key={i.to} value={i.to} onSelect={() => pick(i.to)} className={row}><i.icon className="size-4 text-muted" />{t(i.label)}</Command.Item>)}</Command.Group>;
  return <>
    <button onClick={() => setOpen(true)} aria-label={t('Search')} className="mr-1 flex h-9 items-center gap-2 rounded-control px-2.5 text-sm text-muted transition-colors hover:text-ink md:w-60 md:border md:border-line-strong md:bg-white md:hover:border-line-hover"><Search className="size-4" /><span className="hidden md:inline">{t('Search')}</span><kbd className="ml-auto hidden rounded border bg-canvas px-1.5 font-sans text-2xs md:inline">Ctrl K</kbd></button>
    <D.Root open={open} onOpenChange={setOpen}><D.Portal><D.Overlay className="fixed inset-0 z-50 bg-ink/30 animate-in fade-in-0" /><D.Content className="fixed left-1/2 top-[12vh] z-50 w-[min(600px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-[14px] bg-white shadow-pop outline-none animate-in fade-in-0 zoom-in-98"><D.Title className="sr-only">{t('Search')}</D.Title><D.Description className="sr-only">{t('Search')}</D.Description>
      <Command shouldFilter={false} label={t('Search')}><div className="flex items-center gap-3 border-b px-4"><Search className="size-4 text-muted" /><Command.Input autoFocus value={term} onValueChange={setTerm} placeholder={t('Search bookings, services, providers and customers')} className="h-13 w-full bg-transparent text-base outline-none placeholder:text-faint" /></div>
        <Command.List className="max-h-[56vh] overflow-y-auto p-2">
          {q.length > 1 && !isFetching && <Command.Empty className="py-10 text-center text-sm text-muted">{t('Nothing found for “{q}”', { q })}</Command.Empty>}
          {q.length > 1 && isFetching && !data && <div className="space-y-2 p-3"><Skeleton /><Skeleton className="w-2/3" /></div>}
          {q.length > 1 && groups.map((g) => { const I = icons[g]; return <Command.Group key={g} heading={t(titles[g])} className={head}>{data![g]!.map((r) => <Command.Item key={r.id} value={g + r.id} onSelect={() => pick(r.stallId ? `/stalls/${r.stallId}` : `/${g}/${r.id}`)} className={row}><I className="size-4 shrink-0 text-muted" /><span className="min-w-0"><span className="block truncate text-sm">{r.title}</span><span className="block truncate text-xs text-muted">{r.subtitle}</span></span></Command.Item>)}</Command.Group>; })}
          {pages}
        </Command.List></Command></D.Content></D.Portal></D.Root></>;
}
