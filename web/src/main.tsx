import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Compass, LockKeyhole, TriangleAlert } from '@/components/pictures';
import { lazy, StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, Navigate, RouterProvider, useRouteError } from 'react-router';
import { Toaster } from 'sonner';
import { Layout } from './components/layout';
import { Button } from './components/ui/button';
import { Empty } from './components/ui/display';
import { ConfirmProvider, TooltipProvider } from './components/ui/overlays';
import { ApiError } from './lib/api';
import { AuthProvider, useAuth } from './lib/auth';
import { I18nProvider, useT } from './lib/i18n';
import { report, watch } from './lib/report';
import { useSplash } from './lib/splash';
import Login from './pages/login';
import './index.css';

const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } });

function Gate() {
  const { user, ready } = useAuth();
  useSplash(ready);
  if (!ready) return null;
  return user ? <Layout /> : <Login />;
}
/** Hides pages the role cannot use. The API enforces the same rule. */
function Need({ perm, children }: { perm: string[]; children: ReactNode }) {
  const { can } = useAuth(); const t = useT();
  return can(...perm) ? children : <Empty icon={<LockKeyhole />} title={t('You do not have access to this page')} action={<Button asChild variant="outline"><Link to="/">{t('Back to overview')}</Link></Button>}>{t('Ask a Super Admin if you need it for your work.')}</Empty>;
}
const NotFound = () => { const t = useT(); return <Empty icon={<Compass />} title={t('This page does not exist')} action={<Button asChild variant="outline"><Link to="/">{t('Back to overview')}</Link></Button>}>{t('The link may be old, or the record was deleted.')}</Empty>; };
function Crash() {
  const t = useT(); const e = useRouteError(); useEffect(() => { console.error(e); report(e); }, [e]); useSplash(true);
  return <div className="grid min-h-dvh place-items-center"><Empty icon={<TriangleAlert />} title={t('Something went wrong on this page')} action={<Button onClick={() => location.reload()}>{t('Reload')}</Button>}>{t('Your saved work is safe. Reload to continue.')}</Empty></div>;
}
const page = (load: () => Promise<{ default: React.ComponentType }>, ...perm: string[]) => { const C = lazy(load); return perm.length ? <Need perm={perm}><C /></Need> : <C />; };
const router = createBrowserRouter([{ element: <Gate />, errorElement: <Crash />, children: [
  { index: true, element: page(() => import('./pages/overview')) },
  { path: 'services', element: page(() => import('./pages/services'), 'services.view') },
  { path: 'services/new', element: page(() => import('./pages/service-form'), 'services.manage') },
  { path: 'services/:id', element: page(() => import('./pages/service-detail'), 'services.view') },
  { path: 'services/:id/edit', element: page(() => import('./pages/service-form'), 'services.manage') },
  { path: 'stalls', element: page(() => import('./pages/stalls'), 'services.view') },
  { path: 'stalls/:id', element: page(() => import('./pages/stall-detail'), 'services.view') },
  { path: 'delivery-team', element: page(() => import('./pages/delivery-team'), 'providers.view') },
  { path: 'groups', element: page(() => import('./pages/groups'), 'categories.view') },
  { path: 'categories', element: page(() => import('./pages/categories'), 'categories.view') },
  { path: 'providers', element: page(() => import('./pages/providers'), 'providers.view') },
  { path: 'providers/:id', element: page(() => import('./pages/provider-detail'), 'providers.view') },
  { path: 'customers', element: page(() => import('./pages/customers'), 'customers.view') },
  { path: 'customers/:id', element: page(() => import('./pages/customer-detail'), 'customers.view') },
  { path: 'bookings', element: page(() => import('./pages/bookings'), 'bookings.view') },
  { path: 'bookings/new', element: page(() => import('./pages/booking-form'), 'bookings.manage') },
  { path: 'bookings/:id', element: page(() => import('./pages/booking-detail'), 'bookings.view') },
  { path: 'wallet', element: page(() => import('./pages/wallet'), 'wallet.view', 'wallet.manage') },
  { path: 'locations', element: page(() => import('./pages/locations'), 'locations.view') },
  { path: 'tickets', element: page(() => import('./pages/tickets'), 'tickets.view', 'reviews.view') },
  { path: 'reviews', element: <Navigate to="/tickets?view=reviews" replace /> },
  { path: 'promotions', element: page(() => import('./pages/promotions'), 'promotions.view') },
  { path: 'translations', element: page(() => import('./pages/translations'), 'translations.view') },
  { path: 'apps', element: page(() => import('./pages/apps'), 'settings.manage') },
  { path: 'reports', element: page(() => import('./pages/reports'), 'reports.view') },
  { path: 'settings', element: page(() => import('./pages/settings'), 'settings.manage', 'team.manage', 'roles.manage', 'audit.view', 'problems.view') },
  { path: 'account', element: page(() => import('./pages/account')) },
  { path: '*', element: <NotFound /> },
] }], { basename: import.meta.env.BASE_URL });

watch('admin');
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queries}><I18nProvider><AuthProvider><TooltipProvider><ConfirmProvider>
  <RouterProvider router={router} /><Toaster position="bottom-right" toastOptions={{ style: { fontFamily: 'var(--font-sans)', borderRadius: 10, borderColor: '#e5e0d7', color: '#2f7a5a' } }} />
</ConfirmProvider></TooltipProvider></AuthProvider></I18nProvider></QueryClientProvider></StrictMode>);
