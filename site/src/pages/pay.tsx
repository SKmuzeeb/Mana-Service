import { CircleCheck } from '@/components/pictures';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BrandLoader } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';
import { openPayment } from '~/lib/pay';
import { useTitle } from '~/lib/site';

export function PayDone() {
  const t = useT(); useTitle(t('Payment'));
  return <div className="wrap max-w-lg py-16 text-center"><CircleCheck className="mx-auto size-12 text-brand" /><h1 className="mt-5 text-2xl font-semibold">{t('You can go back now')}</h1><p className="mt-2 text-muted">{t('Your booking shows the payment as soon as the bank confirms it.')}</p><Button asChild className="mt-6"><Link to="/bookings">{t('My bookings')}</Link></Button></div>;
}
/**
 * Our Android apps open this page in the phone's browser, where UPI apps work.
 * They open any address ending in /google outside, so this one ends that way too and works in apps already installed.
 */
export function PayOutside() {
  const t = useT(), [state, setState] = useState<'open' | 'done' | string>('open'), once = useRef(false);
  useTitle(t('Payment'));
  const start = () => {
    const [mode, session] = location.hash.slice(1).split('/');
    if (!mode || !session) return setState('This payment link is not complete. Go back to the app and try again.');
    setState('open');
    openPayment(mode, decodeURIComponent(session)).then((r) => setState(r.tried ? 'done' : 'The payment was not finished.'), (e: Error) => setState(e.message));
  };
  useEffect(() => { if (!once.current) { once.current = true; start(); } }, []); // eslint-disable-line
  if (state === 'open') return <BrandLoader />;
  if (state === 'done') return <PayDone />;
  return <div className="wrap max-w-lg py-16 text-center"><h1 className="text-2xl font-semibold">{t('Payment')}</h1><p className="mt-2 text-muted">{t(state)}</p><Button className="mt-6" onClick={start}>{t('Try again')}</Button></div>;
}
