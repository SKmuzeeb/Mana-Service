import { ClipboardList, LogOut, Mail, Phone, UserRound } from 'lucide-react';
import { Suspense, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { LogoMark } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Avatar, Skeleton } from '@/components/ui/display';
import { Menu } from '@/components/ui/overlays';
import { useT } from '@/lib/i18n';
import { cn, phoneText } from '@/lib/utils';
import { useSession } from '@/public/session';
import { inApp } from '@/public/get-app';
import { LanguageMenu, Notifications, useConfig } from '@/public/shell';

const NAV = [['/', ClipboardList, 'Jobs'], ['/profile', UserRound, 'Profile']] as const;
export function Layout() {
  const t = useT(), { pathname } = useLocation(), { user, ready, signOut } = useSession(), go = useNavigate(), c = useConfig();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // The job page has its own bottom action, so the phone navigation makes room for it.
  const job = pathname.startsWith('/jobs/'), here = (to: string) => (to === '/' ? pathname === '/' || job : pathname === to);
  return <div className={cn('flex min-h-dvh flex-col', job ? 'pb-24 lg:pb-0' : user && 'pb-16 md:pb-0')}>
    <a href="#main" className="sr-only z-50 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t('Skip to content')}</a>
    <header className="sticky top-0 z-40 border-b bg-white"><div className="wrap flex h-16 items-center gap-2">
      <Link to="/" className="mr-4 flex min-w-0 items-center gap-2.5"><LogoMark size={34} /><span className="min-w-0"><span className="block truncate text-base font-semibold leading-tight tracking-tight">{c?.businessName ?? 'Mana Services'}</span><span className="block truncate text-2xs leading-tight text-muted">{t('For providers')}</span></span></Link>
      {user && <nav aria-label={t('Main')} className="hidden items-center md:flex">{NAV.map(([to, , l]) => <Link key={to} to={to} aria-current={here(to) ? 'page' : undefined} className={cn('rounded-control px-3 py-2 text-sm font-medium transition-colors', here(to) ? 'text-brand' : 'hover:text-brand')}>{t(l)}</Link>)}</nav>}
      <div className="ml-auto flex items-center gap-1"><LanguageMenu />{!ready ? <Skeleton className="size-9 rounded-full" /> : user ? <><Notifications to="/jobs" empty="New jobs and changes will appear here." />
        <Menu trigger={<button type="button" aria-label={t('Your account')} className="rounded-full p-1 hover:bg-canvas"><Avatar name={user.fullName} size={34} /></button>} header={<div className="border-b px-3 pb-2.5 pt-2"><p className="text-sm font-medium">{user.fullName}</p><p className="text-xs text-muted">{phoneText(user.phone)}</p></div>}
          items={[{ label: t('Profile'), icon: <UserRound />, onSelect: () => go('/profile') }, { label: t('Sign out'), icon: <LogOut />, separated: true, onSelect: () => { void signOut().then(() => go('/')); } }]} /></>
        : <Button asChild><Link to="/sign-in">{t('Sign in')}</Link></Button>}</div></div></header>
    <main id="main" className="flex-1"><Suspense fallback={<div className="wrap space-y-4 py-10"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 rounded-panel" /></div>}><Outlet /></Suspense></main>
    <footer className="mt-16 border-t bg-canvas"><div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-6 text-sm"><p className="text-muted">{t(c?.tagline ?? '')}</p>{!inApp && <Link to="/app" className="hover:text-brand">{t('Get the app')}</Link>}{(c?.supportPhone || c?.supportEmail) && <div className="flex flex-wrap gap-x-6 gap-y-2">{c.supportPhone && <a href={`tel:${c.supportPhone}`} className="flex items-center gap-2 hover:text-brand"><Phone className="size-4 text-muted" />{c.supportPhone}</a>}{c.supportEmail && <a href={`mailto:${c.supportEmail}`} className="flex items-center gap-2 hover:text-brand"><Mail className="size-4 text-muted" />{c.supportEmail}</a>}</div>}</div></footer>
    {user && !job && <nav aria-label={t('Main')} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden">{NAV.map(([to, I, l]) => <NavLink key={to} to={to} end className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-2xs font-medium', isActive ? 'text-brand' : 'text-muted')}><I className="size-5" />{t(l)}</NavLink>)}</nav>}
  </div>;
}
