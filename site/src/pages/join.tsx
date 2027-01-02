import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { pictureUrl } from '@/components/pictures';
import { Button } from '@/components/ui/button';
import { useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { keepFriend } from '@/public/friend';
import { inApp } from '@/public/get-app';
import { useAuth } from '~/lib/auth';
import { useTitle } from '~/lib/site';

/** Opened from the message of a friend. */
export default function Join() {
  const { code = '' } = useParams(), t = useT(), go = useNavigate(), { user } = useAuth(), { data, error } = useGet<{ name: string }>(`/public/invite-codes/${encodeURIComponent(code)}`);
  useTitle(t('Invite a friend'));
  useEffect(() => { if (data) keepFriend(code.toUpperCase()); }, [data, code]);
  return <div className="wrap max-w-lg py-10 text-center"><img src={pictureUrl('party')} alt="" className="h-52 w-full rounded-[24px] object-cover" />
    <h1 className="mt-7 text-[28px] font-semibold leading-tight tracking-tight">{error ? t('This code does not work') : data ? t('{name} invites you to Shaan', { name: data.name }) : t('Welcome to Shaan')}</h1><p className="mt-2 text-muted">{t('Repairs, cleaning and help at home, and deliveries from shops near you.')}</p>
    {data && <p className="mt-6 rounded-panel bg-sand p-4 text-sm text-gold-ink">{t('Your friend’s code')}<b className="tnum mt-1 block text-[26px] font-semibold tracking-[0.18em]">{code.toUpperCase()}</b></p>}
    {user ? <Button size="lg" className="mt-6 w-full" onClick={() => go('/wallet')}>{t('Your wallet')}</Button> : <Button asChild size="lg" className={cn('mt-6 w-full', goldButton)}><Link to="/sign-up">{t('Create account')}</Link></Button>}
    {!inApp && <><Button asChild size="lg" variant="outline" className="mt-3 w-full"><Link to="/app">{t('Get the app')}</Link></Button>{data && <p className="mt-3 text-sm text-muted">{t('In the app, type this code when you create your account.')}</p>}</>}</div>;
}
