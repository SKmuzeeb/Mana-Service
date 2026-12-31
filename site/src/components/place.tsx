import { ArrowRight, CircleCheck, LocateFixed, LoaderCircle, MapPin } from '@/components/pictures';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { cn } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { usePlace, type Soon } from '~/lib/site';

interface Near { place: Ref | null; nearName: string | null; nearest: { id: string; name: string; km: number } | null }
/** Finds the place they are in. Their position is sent once to compare it, and we do not keep it. */
export function useDetect() {
  const t = useT(), { setPlace, setSoon } = usePlace(), [busy, setBusy] = useState(false);
  const detect = () => {
    if (!navigator.geolocation) { toast.error(t('This browser cannot tell where you are. Please choose your place.')); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const spot = { latitude: coords.latitude, longitude: coords.longitude };
      try {
        const r = await api.post<Near>('/public/locations/near', spot);
        if (r.place) { setPlace(r.place); toast.success(t('You are in {place}', { place: r.place.name })); } else setSoon({ name: r.nearName, nearest: r.nearest, ...spot });
      } catch (e) { toast.error(t((e as Error).message)); }
      setBusy(false);
    }, (e) => { setBusy(false); toast.error(t(e.code === e.PERMISSION_DENIED ? 'Allow location for this website in your browser, or choose your place.' : 'We could not find where you are. Please choose your place.')); }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 });
  };
  return { busy, detect };
}
export function DetectButton({ className, light }: { className?: string; light?: boolean }) {
  const t = useT(), { busy, detect } = useDetect(), { place, soon } = usePlace(), empty = !place && !soon;
  // Someone who has already allowed it does not have to ask again.
  useEffect(() => { if (empty) void navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') detect(); }, () => {}); /* once, when the page opens */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" disabled={busy} onClick={detect} className={cn('inline-flex min-h-9 items-center gap-2 text-sm font-medium', light ? 'text-gold hover:text-white' : 'text-brand hover:text-brand-deep', className)}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}{t(busy ? 'Finding you…' : 'Detect my location')}</button>;
}
/** For someone in a place where we do not work yet. They can ask us to come. */
export function ComingSoon({ soon, className }: { soon: Soon; className?: string }) {
  const t = useT(), { setPlace } = usePlace(), [place, setName] = useState(soon.name ?? ''), [phone, setPhone] = useState(''), [state, setState] = useState<'ask' | 'busy' | 'done'>('ask');
  const send = async (e: FormEvent) => { e.preventDefault(); setState('busy'); try { await api.post('/public/area-requests', { place, phone: phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''), latitude: soon.latitude, longitude: soon.longitude }); setState('done'); } catch (x) { setState('ask'); toast.error(t(Object.values((x as { fields?: Record<string, string> }).fields ?? {})[0] ?? (x as Error).message)); } };
  return <section aria-labelledby="soon" className={cn('on-navy relative overflow-hidden rounded-[24px] bg-gradient-to-br from-brand-deep to-[#0a7790] shadow-lift', className)}>
    <span aria-hidden className="absolute -right-20 -top-24 size-72 rounded-full border border-gold-bright/30" /><span aria-hidden className="absolute -right-40 -top-44 size-[28rem] rounded-full border border-gold-bright/15" />
    <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_360px] lg:items-center"><div><span className="relative grid size-16 place-items-center"><span className="absolute inset-0 rounded-full bg-gold/25 motion-safe:animate-ping [animation-duration:2.4s]" /><span className="relative grid size-16 place-items-center rounded-full bg-gold text-gold-ink"><MapPin className="size-7" /></span></span>
        <p className="mt-6 text-sm font-medium text-gold">{soon.name ?? t('Your area')}</p><h2 id="soon" className="mt-1 text-[30px] font-semibold leading-tight tracking-tight sm:text-[38px]">{t('We are coming soon, Homis!')}</h2><p className="mt-3 max-w-md text-base text-white/80">{t('Homiwell is not in your area yet, but we are on our way. Tell us where you live, and we will come to the most wanted places first.')}</p>
        {soon.nearest && <button type="button" onClick={() => setPlace({ id: soon.nearest!.id, name: soon.nearest!.name })} className="mt-5 inline-flex items-center gap-1.5 text-left text-sm font-medium text-gold hover:text-white">{t('We already work in {place}, {n} km from you. See services', { place: soon.nearest.name, n: soon.nearest.km })}<ArrowRight className="size-4 shrink-0" /></button>}</div>
      {state === 'done' ? <div role="status" className="rounded-panel bg-white p-6 text-center text-[#1c1c1a]"><CircleCheck className="mx-auto size-10 text-bronze" /><p className="mt-3 text-lg font-semibold">{t('Thank you. You are on our list.')}</p><p className="mt-1 text-sm text-[#5f5d58]">{t(phone ? 'We will tell you when we start in {place}.' : 'We count every request for {place}.', { place })}</p></div>
        : <form onSubmit={send} className="space-y-3 rounded-panel bg-white p-5 text-[#1c1c1a] [--color-ink:#1c1c1a] [--color-line:#e5e0d7]"><p className="text-base font-semibold">{t('Bring Homiwell to my area')}</p><label className="block text-sm"><span className="mb-1 block font-medium">{t('Village, town or city')}</span><Input required maxLength={120} value={place} onChange={(e) => setName(e.target.value)} /></label><label className="block text-sm"><span className="mb-1 block font-medium">{t('Mobile number (optional)')}</span><Input inputMode="tel" autoComplete="tel-national" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} /><span className="mt-1 block text-xs text-[#5f5d58]">{t('Only to tell you when we start there.')}</span></label><Button type="submit" loading={state === 'busy'} className={cn('w-full', goldButton)}>{t('Tell me when you come')}</Button></form>}</div></section>;
}
/** The place they chose, with a way to find it by itself. */
export function PlaceField() {
  const t = useT(), { place, setPlace } = usePlace();
  return <Picker source="place" value={place} onChange={setPlace} placeholder={t('Your village, town or city')} />;
}
