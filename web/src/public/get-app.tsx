import { Download, Smartphone } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { ErrorState, Muggu, Skeleton } from '@/components/ui/display';
import { useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { date } from '@/lib/utils';
import { useSession } from './session';
import { useTitle } from './shell';

/** True inside our own Android app, which adds this word to the browser name. */
export const inApp = / ManaApp\//.test(navigator.userAgent);
const STEPS = ['Tap the download button above.', 'Open the downloaded file. If your phone asks, allow your browser to install apps.', 'Tap Install, then open the app and sign in.'];

/** Where the QR codes lead. Sends people to Google Play once the app is there. */
export function GetAppPage() {
  const t = useT(), { audience } = useSession(), name = audience === 'customer' ? 'Mana Services' : 'Mana Provider';
  const { data, error, refetch } = useGet<{ storeUrl: string; build: { version: string; bytes: number; builtAt: string } | null }>(`/public/apps/${audience}`); useTitle(t('Get the app'));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent), b = data?.build;
  return <div className="relative"><div aria-hidden className="absolute inset-x-0 top-0 h-72 bg-brand-soft"><div className="h-full text-brand/12 [mask-image:linear-gradient(to_bottom,black,transparent)]"><Muggu cell={56} /></div></div>
    <div className="wrap relative flex justify-center pt-10 md:pt-16"><div className="w-full max-w-md rounded-[14px] border bg-white p-6 sm:p-8">
      <svg viewBox="0 0 32 32" width="64" height="64" aria-hidden><rect x=".5" y=".5" width="31" height="31" rx="8" fill={audience === 'customer' ? '#287A43' : '#fff'} stroke={audience === 'customer' ? '#287A43' : '#D5DDD7'} /><path d="M7.5 23.5v-8.25a4.25 4.25 0 0 1 8.5 0v8.25m0-8.25a4.25 4.25 0 0 1 8.5 0v8.25" fill="none" stroke={audience === 'customer' ? '#fff' : '#287A43'} strokeWidth="2.6" strokeLinecap="round" /></svg>
      <h1 className="mt-4 text-[24px] font-semibold tracking-tight">{t('Get the {name} app', { name })}</h1><p className="mt-1.5 text-sm text-muted">{t(audience === 'customer' ? 'Book services and follow your bookings from your phone.' : 'See your jobs, start them and mark them done from your phone.')}</p>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : !data ? <Skeleton className="mt-6 h-13" />
        : apple ? <><p className="mt-6 rounded-lg bg-canvas px-3.5 py-3 text-sm">{t('The app is for Android phones. On an iPhone, use this website. To keep it on your home screen, tap Share, then Add to Home Screen.')}</p><Button asChild size="lg" className="mt-4 w-full"><Link to="/">{t('Open the website')}</Link></Button></>
        : data.storeUrl ? <Button asChild size="lg" className="mt-6 w-full"><a href={data.storeUrl}><Smartphone />{t('Get it on Google Play')}</a></Button>
        : b ? <><Button asChild size="lg" className="mt-6 w-full"><a href={`/api/v1/public/apps/${audience}/download`}><Download />{t('Download for Android')}</a></Button><p className="tnum mt-2 text-center text-xs text-muted">{t('Version {v}', { v: b.version })} · {(b.bytes / 1048576).toFixed(1)} MB · {date(b.builtAt)}</p>
          <ol className="mt-6 space-y-3 border-t pt-5">{STEPS.map((s, i) => <li key={s} className="flex gap-3 text-sm"><span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-deep">{i + 1}</span>{t(s)}</li>)}</ol></>
        : <p className="mt-6 rounded-lg bg-canvas px-3.5 py-3 text-sm">{t('The app is not ready to download yet. You can use the website for now.')}</p>}
    </div></div></div>;
}
