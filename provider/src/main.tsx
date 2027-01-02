import { lazy } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { BrandLoader } from '@/components/logo';
import { useSession } from '@/public/session';
import { Crash, NotFound, SignedIn, start } from '@/public/shell';
import { ResetPage, SignInPage } from '@/public/sign-in';
import { GooglePage } from '@/public/google';
import { InvitePage } from '@/public/invite';
import { DeleteAccountPage } from '@/public/delete-account';
import { GetAppPage } from '@/public/get-app';
import { Layout } from './components/layout';
import Jobs from './pages/jobs';
import { SignUpPage } from './pages/sign-up';
import Welcome from './pages/welcome';
import './index.css';

const Job = lazy(() => import('./pages/job')), Profile = lazy(() => import('./pages/profile')), Wallet = lazy(() => import('./pages/wallet'));
function Home() { const { user, ready } = useSession(); return !ready ? <BrandLoader /> : user ? <Jobs /> : <Welcome />; }
const router = createBrowserRouter([{ element: <Layout />, errorElement: <Crash />, children: [
  { index: true, element: <Home /> }, { path: 'sign-in', element: <SignInPage /> }, { path: 'sign-up', element: <SignUpPage /> }, { path: 'app', element: <GetAppPage /> }, { path: 'google', element: <GooglePage /> }, { path: 'invite/:token', element: <InvitePage /> }, { path: 'reset-password', element: <ResetPage /> }, { path: 'delete-account', element: <DeleteAccountPage /> },
  { element: <SignedIn />, children: [{ path: 'jobs/:id', element: <Job /> }, { path: 'wallet', element: <Wallet /> }, { path: 'profile', element: <Profile /> }] },
  { path: '*', element: <NotFound /> },
] }], { basename: import.meta.env.BASE_URL });

start('provider', <RouterProvider router={router} />);
