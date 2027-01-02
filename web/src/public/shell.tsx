import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Bell, Compass, Globe, TriangleAlert } from '@/components/pictures';
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Link, Navigate, Outlet, useLocation, useNavigate, useRouteError } from 'react-router';
import { Toaster } from 'sonner';
import { Button } from '@/components/ui/button';
import { BrandLoader } from '@/components/logo';
import { Empty } from '@/components/ui/display';
import { ConfirmProvider, Menu, Popover, TooltipProvider } from '@/components/ui/overlays';
import { api, ApiError } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { I18nProvider, useI18n, useT } from '@/lib/i18n';
import { useSplash } from '@/lib/splash';
import { usePopups } from '@/lib/popups';
import { report, watch } from '@/lib/report';
import { ago, cn } from '@/lib/utils';
import { SessionProvider, useSession, type Audience } from './session';

export interface Config { businessName: string; tagline: string; supportPhone: string; supportEmail: string; address: string; /** Work that was not good is done again for free within these days. */ redoDays?: number; /** For inviting a friend. 0 when that is switched off. */ inviteReward?: number; acceptNewProviders: boolean; sites: { customer: string; provider: string }; googleClientId: string; languages: { code: string; nativeName: string }[] }
export const useConfig = () => useGet<Config>('/public/config', { staleTime: 10 * 60_000 }).data;
export function useTitle(title?: string | null) {
  const name = useConfig()?.businessName ?? 'Shaan';
  useEffect(() => { document.title = title ? `${title} | ${name}` : name; }, [title, name]);
}

export function LanguageMenu() {
  const { lang, setLang, t } = useI18n(), { audience, user } = useSession(); const c = useConfig();
  // News on the phone is written by the server, so the account has to know the language chosen here.
  useEffect(() => {
    const now = `${user?.id}:${lang}`;
    if (user && localStorage.getItem('mana-lang-saved') !== now) api.patch(`/${audience}/me`, { language: lang }).then(() => localStorage.setItem('mana-lang-saved', now)).catch(() => {});
  }, [audience, user?.id, lang]);
  const list = c?.languages ?? [];
  if (list.length < 2) return null;
  return <Menu trigger={<Button variant="ghost" className="px-2.5" aria-label={t('Language')}><Globe /><span className="hidden sm:inline">{list.find((l) => l.code === lang)?.nativeName}</span></Button>}
    items={list.map((l) => ({ label: l.nativeName, checked: l.code === lang, onSelect: () => setLang(l.code) }))} />;
}
interface Note { id: string; title: string; body: string; link: string | null; type: string; readAt: string | null; createdAt: string }
export function Notifications({ to, empty, pages }: { to: string; empty: string; /** Links that are a page of their own, not one of the list. */ pages?: Record<string, string> }) {
  const { audience } = useSession();
  const t = useT(), go = useNavigate(); const [open, set] = useState(false);
  const { data, refetch } = useGet<Note[]>(`/${audience}/notifications`, { staleTime: 15_000, refetchInterval: 30_000 });
  const fresh = data?.filter((n) => !n.readAt).length ?? 0;
  const page = (link: string) => pages?.[link] ?? `${to}/${link}`;
  usePopups(data, (n) => { api.post(`/${audience}/notifications/read`).then(() => refetch()).catch(() => {}); go(page(n.link!)); });
  const toggle = (o: boolean) => { set(o); if (!o && fresh) api.post(`/${audience}/notifications/read`).then(() => refetch()).catch(() => {}); };
  return <Popover open={open} onOpenChange={toggle} className="w-[min(22rem,calc(100vw-2rem))]" trigger={
    <Button variant="ghost" size="icon" className="relative" aria-label={fresh ? t('{n} new notifications', { n: fresh }) : t('Notifications')}><Bell />{fresh > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-gold ring-2 ring-brand" />}</Button>}>
    <p className="border-b px-4 py-3 text-sm font-semibold">{t('Notifications')}</p>
    <ul className="max-h-96 overflow-y-auto">{data?.length ? data.map((n) => <li key={n.id} className="border-b last:border-0"><button type="button" disabled={!n.link} onClick={() => { toggle(false); go(page(n.link!)); }} className="flex w-full gap-3 px-4 py-3 text-left enabled:hover:bg-canvas">
      <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand')} /><span className="min-w-0"><span className="block text-sm font-medium">{n.title}</span>{n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{n.body}</span>}<span className="mt-1 block text-2xs text-muted">{ago(n.createdAt)}</span></span></button></li>)
      : <li className="px-4 py-10 text-center text-sm text-muted">{t(empty)}</li>}</ul>
  </Popover>;
}
/** Pages about the visitor's own account. The API checks every request again. */
export function SignedIn() {
  const { user, ready } = useSession(), at = useLocation();
  if (!ready) return <BrandLoader />;
  return user ? <Outlet /> : <Navigate to={`/sign-in?next=${encodeURIComponent(at.pathname + at.search)}`} replace />;
}
export const NotFound = () => { const t = useT(); return <Empty icon={<Compass />} title={t('This page does not exist')} action={<Button asChild variant="outline"><Link to="/">{t('Go to the home page')}</Link></Button>}>{t('The link may be old or mistyped.')}</Empty>; };
export function Crash() { const t = useT(); const e = useRouteError(); useEffect(() => { console.error(e); report(e); }, [e]); useSplash(true); return <div className="grid min-h-dvh place-items-center"><Empty icon={<TriangleAlert />} title={t('Something went wrong on this page')} action={<Button onClick={() => location.reload()}>{t('Reload')}</Button>} /></div>; }

const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } });
/** Takes the opening logo away once we know who is signed in. */
function Opened() { useSplash(useSession().ready); return null; }
/** Starts a public website with everything the shared components need around it. */
export function start(audience: Audience, app: ReactNode) {
  watch(`${audience as "customer"}_site`);
  createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queries}><I18nProvider><SessionProvider audience={audience}><TooltipProvider><ConfirmProvider>
    <Opened />{app}<Toaster position="top-center" toastOptions={{ style: { fontFamily: 'var(--font-sans)', borderRadius: 10, borderColor: '#e5e0d7' } }} />
  </ConfirmProvider></TooltipProvider></SessionProvider></I18nProvider></QueryClientProvider></StrictMode>);
}
