import { Download, Smartphone } from '@/components/pictures';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { ErrorState, Muggu } from '@/components/ui/display';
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
  const t = useT(), { audience } = useSession(), owner = audience === 'owner', app = owner ? 'stall' : audience, ready = useSearchParams()[0].get('ready'), name = owner ? 'StallResto' : audience === 'customer' ? 'Homiwell' : 'Homiwell Provider';
  const { data, error, refetch } = useGet<{ storeUrl: string; build: { version: string; bytes: number; builtAt: string } | null }>(`/public/apps/${app}`); useTitle(t('Get the app'));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent), b = data?.build;
  return <div className="relative"><div aria-hidden className="absolute inset-x-0 top-0 h-72 rounded-b-[28px] overflow-hidden bg-brand"><div className="h-full text-gold/20 [mask-image:linear-gradient(to_bottom,black,transparent)]"><Muggu cell={56} /></div></div>
    <div className="wrap relative flex justify-center pt-10 md:pt-16"><div className="w-full max-w-md rounded-[14px] border bg-white p-6 sm:p-8">
      <img src={`${import.meta.env.BASE_URL}${owner ? 'icon-stall' : 'icon'}.svg`} alt="" width="68" height="68" className="rounded-[17px] border" />
      {ready && <p role="status" className="mt-4 rounded-lg bg-brand-soft px-3.5 py-3 text-sm text-brand-deep">{t('Your password is saved. Now install the app and sign in with your email.')}</p>}
      <h1 className="mt-4 text-[24px] font-semibold tracking-tight">{t('Get the {name} app', { name })}</h1><p className="mt-1.5 text-sm text-muted">{t(owner ? 'Add your stall or restaurant, change prices and get orders on your phone.' : audience === 'customer' ? 'Book services and follow your bookings from your phone.' : 'See your jobs, start them and mark them done from your phone.')}</p>
      {error ? <ErrorState error={error} retry={() => refetch()} /> : apple ? <><p className="mt-6 rounded-lg bg-canvas px-3.5 py-3 text-sm">{t(owner ? 'StallResto is for Android phones. There is no iPhone app yet.' : 'The app is for Android phones. On an iPhone, use this website. To keep it on your home screen, tap Share, then Add to Home Screen.')}</p>{!owner && <Button asChild size="lg" className="mt-4 w-full"><Link to="/">{t('Open the website')}</Link></Button>}</>
        : !data ? <Button size="lg" className="mt-6 w-full" loading>{t('Download for Android')}</Button>
        : data.storeUrl ? <Button asChild size="lg" className="mt-6 w-full"><a href={data.storeUrl}><Smartphone />{t('Get it on Google Play')}</a></Button>
        : b ? <><Button asChild size="lg" className="mt-6 w-full"><a href={`/api/v1/public/apps/${app}/download`}><Download />{t('Download for Android')}</a></Button><p className="tnum mt-2 text-center text-xs text-muted">{t('Version {v}', { v: b.version })} · {(b.bytes / 1048576).toFixed(1)} MB · {date(b.builtAt)}</p>
          <ol className="mt-6 space-y-3 border-t pt-5">{STEPS.map((s, i) => <li key={s} className="flex gap-3 text-sm"><span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-deep">{i + 1}</span>{t(s)}</li>)}</ol></>
        : <p className="mt-6 rounded-lg bg-canvas px-3.5 py-3 text-sm">{t(owner ? 'The app is not ready to download yet.' : 'The app is not ready to download yet. You can use the website for now.')}</p>}
    </div></div></div>;
}
