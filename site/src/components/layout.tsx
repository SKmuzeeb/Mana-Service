import { CalendarDays, ChevronDown, House, LayoutGrid, LogOut, Mail, Phone, UserRound, Wallet } from '@/components/pictures';
import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { BrandLoader } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Avatar, Skeleton } from '@/components/ui/display';
import { Menu } from '@/components/ui/overlays';
import { useI18n, useT } from '@/lib/i18n';
import { cn, phoneText } from '@/lib/utils';
import { Brand, goldButton } from '@/public/brand';
import { inApp } from '@/public/get-app';
import { PhoneLink } from '@/public/phone';
import { LanguageMenu, Notifications } from '@/public/shell';
import { BasketBar } from './basket';
import { useAuth } from '~/lib/auth';
import { useConfig } from '~/lib/site';

const top = ({ isActive }: { isActive: boolean }) => cn('whitespace-nowrap rounded-control px-3 py-2 text-sm font-medium transition-colors', isActive ? 'bg-white text-brand' : 'text-ink hover:bg-white/70');

function Header() {
  const { t, lang } = useI18n(), { user, ready, signOut } = useAuth(), go = useNavigate(), at = useLocation();
  const next = ['/sign-in', '/sign-up', '/reset-password'].includes(at.pathname) ? at.search : `?next=${encodeURIComponent(at.pathname + at.search)}`;
  return <header className="sticky top-0 z-40 bg-[#d7ebdf]/95 backdrop-blur">
    <div className="wrap flex h-16 items-center gap-2">
      <Link to="/" className="mr-4 shrink-0 max-sm:mr-1"><Brand dark note="Home concierge" /></Link>
      <nav aria-label={t('Main')} className="hidden items-center md:flex"><NavLink to="/services" className={top}>{t('Services')}</NavLink>{user && <NavLink to="/bookings" className={top}>{t('My bookings')}</NavLink>}{[['/#about', 'About us'], ['/#how', 'How it works'], ['/contact', 'Contact']].filter(([to]) => lang === 'en' || to !== '/#how').map(([to, l]) => <Link key={to} to={to!} className={cn(top({ isActive: false }), 'hidden lg:block')}>{t(l!)}</Link>)}</nav>
      <div className="ml-auto flex items-center gap-1"><LanguageMenu />
        {!ready ? <Skeleton className="size-9 rounded-full" /> : user ? <><Notifications to="/bookings" pages={{ wallet: '/wallet' }} empty="Updates about your bookings will appear here." />
          <Menu trigger={<button type="button" aria-label={t('Your account')} className="hidden items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-canvas md:flex"><Avatar name={user.fullName} size={34} /><ChevronDown className="size-4 text-muted" /></button>}
            header={<div className="border-b px-3 pb-2.5 pt-2"><p className="text-sm font-medium">{user.fullName}</p><p className="text-xs text-muted">{user.phone ? phoneText(user.phone) : user.email}</p></div>}
            items={[{ label: t('My bookings'), icon: <CalendarDays />, onSelect: () => go('/bookings') }, { label: t('Your wallet'), icon: <Wallet />, onSelect: () => go('/wallet') }, { label: t('Account'), icon: <UserRound />, onSelect: () => go('/account') }, { label: t('Sign out'), icon: <LogOut />, separated: true, onSelect: () => { void signOut().then(() => go('/')); } }]} /></>
          : <><Button asChild variant="ghost" className="hidden text-ink sm:inline-flex"><Link to={`/sign-in${next}`}>{t('Sign in')}</Link></Button><Button asChild className={cn(goldButton, lang !== 'en' && 'max-sm:px-3 max-sm:text-xs')}><Link to={`/sign-up${next}`}>{t('Sign up')}</Link></Button></>}
      </div>
    </div>
  </header>;
}
/** Phone navigation, within reach of a thumb. Pages with their own bottom action hide it. */
function TabBar() {
  const t = useT(), { user } = useAuth();
  const items = [['/', House, 'Home'], ['/services', LayoutGrid, 'Services'], ['/bookings', CalendarDays, 'Bookings'], [user ? '/account' : '/sign-in', UserRound, user ? 'Account' : 'Sign in']] as const;
  return <nav aria-label={t('Main')} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden">{items.map(([to, I, l]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-2xs font-medium', isActive ? 'text-brand' : 'text-muted')}><I className="size-5" />{t(l)}</NavLink>)}</nav>;
}
function Footer() {
  const t = useT(), c = useConfig(), home = useLocation().pathname === '/';
  return <footer className={cn('on-navy bg-brand', home ? 'border-t' : 'mt-20')}><div className="wrap flex flex-col gap-8 py-10 sm:flex-row sm:justify-between">
    <div><Brand note="Home concierge" /><p className="mt-3 text-sm text-muted">{t(c?.tagline ?? '')}</p></div>
    <nav aria-label={t('More links')} className="flex flex-col gap-2 text-sm"><Link to="/#about" className="hover:text-gold">{t('About us')}</Link><Link to="/services" className="hover:text-gold">{t('All services')}</Link><Link to="/bookings" className="hover:text-gold">{t('My bookings')}</Link>{!inApp && <Link to="/app" className="hover:text-gold">{t('Get the app')}</Link>}</nav>
    <nav aria-label={t('Policies')} className="flex flex-col gap-2 text-sm">{[['/contact', 'Contact us'], ['/terms', 'Terms and conditions'], ['/refunds', 'Refunds and cancellations'], ['/privacy', 'Privacy']].map(([to, l]) => <Link key={to} to={to!} className="hover:text-gold">{t(l!)}</Link>)}</nav>
    {(c?.supportPhone || c?.supportEmail) && <div className="flex flex-col gap-2 text-sm"><p className="font-medium">{t('Need help?')}</p>
      {c.supportPhone && <a href={`tel:${c.supportPhone}`} className="flex items-center gap-2 hover:text-gold"><Phone className="size-4 text-muted" />{c.supportPhone}</a>}
      {c.supportEmail && <a href={`mailto:${c.supportEmail}`} className="flex items-center gap-2 hover:text-gold"><Mail className="size-4 text-muted" />{c.supportEmail}</a>}</div>}
  </div></footer>;
}
export function Layout() {
  const t = useT(), { pathname, hash } = useLocation();
  useEffect(() => { const spot = hash && document.getElementById(hash.slice(1)); if (spot) spot.scrollIntoView(); else window.scrollTo(0, 0); }, [pathname, hash]);
  const focused = /^\/((services|book)\/[^/]+|basket)/.test(pathname), shop = /^\/($|services)/.test(pathname);
  return <div className={cn('flex min-h-dvh flex-col', focused ? 'pb-24 lg:pb-0' : 'pb-16 md:pb-0')}>
    <a href="#main" className="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t('Skip to content')}</a>
    <Header /><main id="main" className="flex-1"><Suspense fallback={<BrandLoader />}><Outlet /></Suspense></main><Footer />{shop && <BasketBar className={focused ? 'bottom-24 lg:bottom-6' : 'bottom-20 md:bottom-6'} />}{!focused && <TabBar />}<PhoneLink />
  </div>;
}
