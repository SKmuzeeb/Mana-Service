import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { BrandLoader } from '@/components/logo';
import { Crash, NotFound, SignedIn, start } from '@/public/shell';
import { ResetPage, SignInPage } from '@/public/sign-in';
import { GooglePage } from '@/public/google';
import { InvitePage } from '@/public/invite';
import { DeleteAccountPage } from '@/public/delete-account';
import { GetAppPage } from '@/public/get-app';
import { Layout } from './components/layout';
import { step } from './lib/steps';
import { PlaceProvider } from './lib/site';
import { OwnerPages } from '@/public/session';
import Home from './pages/home';
import { PayDone, PayOutside } from './pages/pay';
import { ContactPage, PolicyPage } from './pages/policy';
import { SignUpPage } from './pages/sign-up';
import './index.css';

const Services = lazy(() => import('./pages/services')), Stall = lazy(() => import('./pages/stall')), Service = lazy(() => import('./pages/service')), Book = lazy(() => import('./pages/book')), BasketPage = lazy(() => import('./pages/book').then((m) => ({ default: m.BasketPage }))), Bookings = lazy(() => import('./pages/bookings')), Booking = lazy(() => import('./pages/booking')), Account = lazy(() => import('./pages/account')), Bill = lazy(() => import('./pages/bill')), Wallet = lazy(() => import('./pages/wallet')), Repeats = lazy(() => import('./pages/repeats')), Join = lazy(() => import('./pages/join'));
const router = createBrowserRouter([{ path: 'bill/:token', element: <Suspense fallback={<BrandLoader />}><Bill /></Suspense>, errorElement: <Crash /> }, { element: <Layout />, errorElement: <Crash />, children: [
  { index: true, element: <Home /> }, { path: 'services', element: <Services /> }, { path: 'stalls/:id', element: <Stall /> }, { path: 'services/:slug', element: <Service /> }, { path: 'basket', element: <BasketPage /> }, { path: 'sign-in', element: <SignInPage /> }, { path: 'sign-up', element: <SignUpPage /> }, { path: 'app', element: <GetAppPage /> }, { path: 'google', element: <GooglePage /> }, { path: 'invite/:token', element: <InvitePage /> }, { path: 'join/:code', element: <Join /> }, { path: 'stallresto/app?', element: <OwnerPages><GetAppPage /></OwnerPages> }, { path: 'stallresto/invite/:token', element: <OwnerPages><InvitePage /></OwnerPages> }, { path: 'reset-password', element: <ResetPage /> }, { path: 'delete-account', element: <DeleteAccountPage /> },
  { path: 'pay/google', element: <PayOutside /> }, { path: 'pay/done', element: <PayDone /> }, { path: 'contact', element: <ContactPage /> }, { path: 'terms', element: <PolicyPage name="terms" /> }, { path: 'refunds', element: <PolicyPage name="refunds" /> }, { path: 'privacy', element: <PolicyPage name="privacy" /> },
  { element: <SignedIn />, children: [{ path: 'book/:slug', element: <Book /> }, { path: 'bookings', element: <Bookings /> }, { path: 'bookings/:id', element: <Booking /> }, { path: 'account', element: <Account /> }, { path: 'wallet', element: <Wallet /> }, { path: 'repeats', element: <Repeats /> }] },
  { path: '*', element: <NotFound /> },
] }], { basename: import.meta.env.BASE_URL });

step('open');
start('customer', <PlaceProvider><RouterProvider router={router} /></PlaceProvider>);
