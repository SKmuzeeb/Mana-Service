import { Banknote, ClipboardList, LogOut, Mail, Phone, UserRound, Wallet } from '@/components/pictures';
import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { BrandLoader } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Avatar, Skeleton } from '@/components/ui/display';
import { Menu } from '@/components/ui/overlays';
import { useT } from '@/lib/i18n';
import { cn, phoneText } from '@/lib/utils';
import { useSession } from '@/public/session';
import { Brand, goldButton } from '@/public/brand';
import { inApp } from '@/public/get-app';
import { PhoneLink } from '@/public/phone';
import { LanguageMenu, Notifications, useConfig } from '@/public/shell';
import { useGet } from '@/lib/hooks';
import type { Me } from '~/lib/types';
import { Calls } from './calls';

/** People on a salary have no wallet. */
const nav = (goods: boolean) => [['/', ClipboardList, goods ? 'Orders' : 'Jobs'], ['/wallet', goods ? Banknote : Wallet, goods ? 'Salary' : 'Wallet'], ['/profile', UserRound, 'Profile']] as const;
export function Layout() {
  const t = useT(), { pathname } = useLocation(), { user, ready, signOut } = useSession<Me>(), go = useNavigate(), c = useConfig(), NAV = nav((useGet<Me>(user ? '/provider/me' : null, { staleTime: 60_000 }).data ?? user)?.kind === 'goods');
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // The job page has its own bottom action, so the phone navigation makes room for it.
  const job = pathname.startsWith('/jobs/'), here = (to: string) => (to === '/' ? pathname === '/' || job : pathname === to);
  return <div className={cn('flex min-h-dvh flex-col', job ? 'pb-24 lg:pb-0' : user && 'pb-16 md:pb-0')}>
    <a href="#main" className="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t('Skip to content')}</a>
    <header className="sticky top-0 z-40 bg-[#d7ebdf]/95 backdrop-blur"><div className="wrap flex h-16 items-center gap-2">
      <Link to="/" className="mr-4 flex min-w-0 items-center gap-3"><Brand dark app="Provider" /></Link>
      {user && <nav aria-label={t('Main')} className="hidden items-center md:flex">{NAV.map(([to, , l]) => <Link key={to} to={to} aria-current={here(to) ? 'page' : undefined} className={cn('rounded-control px-3 py-2 text-sm font-medium transition-colors', here(to) ? 'bg-white text-brand' : 'text-ink hover:bg-white/70')}>{t(l)}</Link>)}</nav>}
      <div className="ml-auto flex items-center gap-1"><LanguageMenu />{!ready ? <Skeleton className="size-9 rounded-full" /> : user ? <><Notifications to="/jobs" pages={{ wallet: '/wallet' }} empty="New jobs and changes will appear here." />
        <Menu trigger={<button type="button" aria-label={t('Your account')} className="rounded-full p-1 hover:bg-canvas"><Avatar name={user.fullName} size={34} /></button>} header={<div className="border-b px-3 pb-2.5 pt-2"><p className="text-sm font-medium">{user.fullName}</p><p className="text-xs text-muted">{phoneText(user.phone)}</p></div>}
          items={[{ label: t('Profile'), icon: <UserRound />, onSelect: () => go('/profile') }, { label: t('Sign out'), icon: <LogOut />, separated: true, onSelect: () => { void signOut().then(() => go('/')); } }]} /></>
        : <Button asChild className={goldButton}><Link to="/sign-in">{t('Sign in')}</Link></Button>}</div></div></header>
    <main id="main" className="flex-1"><Suspense fallback={<BrandLoader />}><Outlet /></Suspense></main>
    <footer className="on-navy mt-16 bg-brand"><div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-6 text-sm"><p className="text-muted">{t(c?.tagline ?? '')}</p>{!inApp && <Link to="/app" className="hover:text-gold">{t('Get the app')}</Link>}{(c?.supportPhone || c?.supportEmail) && <div className="flex flex-wrap gap-x-6 gap-y-2">{c.supportPhone && <a href={`tel:${c.supportPhone}`} className="flex items-center gap-2 hover:text-gold"><Phone className="size-4 text-muted" />{c.supportPhone}</a>}{c.supportEmail && <a href={`mailto:${c.supportEmail}`} className="flex items-center gap-2 hover:text-gold"><Mail className="size-4 text-muted" />{c.supportEmail}</a>}</div>}</div></footer>
    {user && !job && <nav aria-label={t('Main')} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden">{NAV.map(([to, I, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-2xs font-medium', isActive ? 'text-brand' : 'text-muted')}><I className="size-5" />{t(l)}</NavLink>)}</nav>}
    <PhoneLink /><Calls />
  </div>;
}
