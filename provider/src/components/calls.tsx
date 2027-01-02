import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CalendarClock, Check, IndianRupee, LocateFixed, MapPin, Smartphone, TriangleAlert, X } from '@/components/pictures';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api';
import { spoken, useI18n, useT } from '@/lib/i18n';
import { clock, inr, today, weekdayDate } from '@/lib/utils';
import { quantity } from '@/lib/units';
import { inApp } from '@/public/get-app';
import { linked, tellPhone, usePhone } from '@/public/phone';
import { useSession } from '@/public/session';
import type { Me, Offer } from '~/lib/types';

/** Repeats the ring until it is stopped. Browsers may refuse sound until the first tap, so that tap starts it. */
function useRing(on: boolean) {
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    if (!on || linked) return; // in our app the phone itself rings
    const a = new Audio(`${import.meta.env.BASE_URL}ring.mp3`); a.loop = true; a.volume = 0.55;
    const play = () => a.play().then(() => setSilent(false), () => setSilent(true)), shake = () => navigator.vibrate?.([400, 200, 400]);
    void play(); shake();
    const rise = setInterval(() => { a.volume = Math.min(1, a.volume + 0.15); }, 1600); // starts softly
    const beat = setInterval(shake, 3200), title = document.title; let flip = false;
    const blink = setInterval(() => { flip = !flip; document.title = flip ? '🔔 Shaan' : title; }, 1000);
    document.addEventListener('pointerdown', play);
    return () => { a.pause(); clearInterval(rise); clearInterval(beat); clearInterval(blink); document.title = title; navigator.vibrate?.(0); document.removeEventListener('pointerdown', play); };
  }, [on]);
  return silent;
}
const Line = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <li className="flex items-start gap-3 [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-brand">{icon}<span className="min-w-0">{children}</span></li>;

/** A new job near the provider. It covers the page and rings until they accept, decline, or someone else takes it. */
export function Calls() {
  const { t, lang } = useI18n(), { user } = useSession<Me>(), cache = useQueryClient(), go = useNavigate();
  const { data } = useQuery({ queryKey: ['/provider/offers', lang], queryFn: () => api.get<Offer[]>(`/provider/offers?lang=${lang}`), enabled: !!user, refetchInterval: 4000, refetchIntervalInBackground: true, staleTime: 0 });
  useComing(!!user);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null), [gone, setGone] = useState<string[]>([]);
  const list = (user && data ? data : []).filter((o) => !gone.includes(o.id)), o = list[0], silent = useRing(!!o), box = useRef<HTMLDivElement>(null);
  const when = (x: Offer) => x.instant ? t('Bring it now') : `${x.scheduledDate === today() ? t('Today') : x.scheduledDate === today(1) ? t('Tomorrow') : weekdayDate(x.scheduledDate)}, ${clock(x.startTime)}`;
  const what = (x: Offer) => [x.stallName, x.serviceName, quantity(x.quantity, x.unit, t)].filter(Boolean).join(' • ');
  const ids = list.map((x) => x.id).join();
  useEffect(() => { if (linked && ids) tellPhone({ type: 'ring', jobs: list.map((x) => ({ id: x.id, key: x.key, service: what(x), when: when(x), place: x.place ?? '', price: x.providerEarning == null ? '' : inr(x.providerEarning), distance: x.distanceKm == null ? '' : `${x.distanceKm} km` })) }); }, [ids]); // eslint-disable-line
  useEffect(() => { if (!o) return; box.current?.focus(); document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, [o?.id]); // eslint-disable-line
  if (!o) return null;
  const answer = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no');
    try {
      const r = await api.post<{ bookingId: string | null }>(`/provider/offers/${o.id}/${yes ? 'accept' : 'decline'}`, yes ? await spotNow() : {});
      setGone((g) => [...g, o.id]); tellPhone({ type: 'stop', id: o.id });
      if (yes) { toast.success(t('The job is yours. The customer has been told.')); go(`/jobs/${r.bookingId}`); }
    } catch (e) {
      toast.error(t((e as Error).message));
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) { setGone((g) => [...g, o.id]); tellPhone({ type: 'stop', id: o.id }); }
    }
    setBusy(null); await cache.invalidateQueries();
  };
  return <div ref={box} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="call-t" aria-describedby="call-d" className="fixed inset-0 z-60 flex flex-col items-center justify-center overflow-y-auto bg-brand-deep px-5 py-8 outline-none">
    <div className="my-auto w-full max-w-sm"><div className="text-center text-white"><span className="relative mx-auto grid size-20 place-items-center"><span className="absolute inset-0 rounded-full bg-white/15 motion-safe:animate-ping" /><span className="relative grid size-20 place-items-center rounded-full bg-white/15"><BellRing className="size-9" /></span></span>
      <h2 id="call-t" className="mt-5 text-[26px] font-semibold tracking-tight">{spoken(t, 'provider', o.delivery)('New job near you')}</h2>{list.length > 1 && <p className="mt-1 text-sm text-white/80">{t('{n} jobs are waiting for your answer', { n: list.length })}</p>}{silent && <p className="mt-1 text-sm text-white/80">{t('Tap anywhere to hear the sound')}</p>}</div>
      <div id="call-d" className="mt-6 rounded-[20px] bg-white p-5"><p className="text-lg font-semibold leading-snug">{what(o)}</p>{!!o.items && o.items.length > 1 && <p className="mt-1 text-sm text-muted">{o.items.map((x) => `${x.name} ${quantity(x.quantity, x.unit, t)}`).join(', ')}</p>}<ul className="mt-4 space-y-3 text-base"><Line icon={<CalendarClock />}><span className="tnum">{when(o)}</span></Line>{(o.place || o.distanceKm != null) && <Line icon={<MapPin />}>{o.place}{o.distanceKm != null && <span className="tnum block text-sm text-muted">{t('{n} km from you', { n: o.distanceKm })}</span>}</Line>}{!o.delivery && <Line icon={<IndianRupee />}><span className="tnum font-semibold">{o.providerEarning == null ? t('Price is set after seeing the work') : t('You earn {amount}', { amount: inr(o.providerEarning) })}</span></Line>}{o.clash && <Line icon={<TriangleAlert />}>{t('You already have another job at this time.')}</Line>}</ul></div>
      <div className="mt-6 grid grid-cols-2 gap-3"><Button variant="outline" className="h-15 text-base" loading={busy === 'no'} disabled={!!busy} onClick={() => answer(false)}><X />{t('Decline')}</Button><Button className="h-15 bg-gold text-base font-semibold text-gold-ink hover:bg-gold-hover" loading={busy === 'yes'} disabled={!!busy} onClick={() => answer(true)}><Check />{t('Accept')}</Button></div>
    </div></div>;
}

/** Where they are when they accept, if they share that and it is found within a few seconds. */
const spotNow = () => new Promise<{ latitude?: number; longitude?: number }>((done) => { if (!localStorage.getItem('seva-near') || !navigator.geolocation) return done({}); setTimeout(() => done({}), 4000); navigator.geolocation.getCurrentPosition((p) => done({ latitude: p.coords.latitude, longitude: p.coords.longitude }), () => done({}), { maximumAge: 120_000, timeout: 4000 }); });
/** Sends the provider's position now and then, once they have allowed it. */
function usePosition() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const send = () => navigator.geolocation?.getCurrentPosition((p) => { setAllowed(true); api.put('/provider/me/position', { latitude: p.coords.latitude, longitude: p.coords.longitude }).catch(() => {}); }, (e) => { if (e.code === 1) { setAllowed(false); localStorage.removeItem('seva-near'); } else toast.error(t('Your phone could not find where you are. Turn on location and try again.')); }, { maximumAge: 120_000, timeout: 20_000 });
  const t = useT();
  useEffect(() => {
    if (!localStorage.getItem('seva-near')) { setAllowed(false); return; }
    send(); const h = setInterval(send, 10 * 60_000); return () => clearInterval(h);
  }, []); // eslint-disable-line
  return { allowed, ask: () => { localStorage.setItem('seva-near', '1'); send(); } };
}
/** While someone is on the way, the customer sees them on a map. This sends the place every few seconds, and stops by itself when the work starts. */
function useComing(signedIn: boolean) {
  const on = !!useQuery({ queryKey: ['/provider/bookings', 'coming'], queryFn: () => api.page<{ id: string; status: string; onWayAt?: string | null; instant?: boolean }>('/provider/bookings?status=provider_assigned,in_progress&pageSize=20&sort=soonest'), enabled: signedIn, refetchInterval: 20_000 }).data?.data.some((j) => (j.status === 'provider_assigned' ? !!j.onWayAt : !!j.instant));
  useEffect(() => {
    if (!on || !navigator.geolocation) return;
    let last = 0;
    const w = navigator.geolocation.watchPosition((p) => { if (Date.now() - last < 9000) return; last = Date.now(); void api.put('/provider/me/position', { latitude: p.coords.latitude, longitude: p.coords.longitude }).catch(() => {}); }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(w);
  }, [on]);
}
/** What this phone still needs before a job can ring on it. */
export function AlertSetup({ me }: { me: Me }) {
  const t = useT(), phone = usePhone(), near = usePosition();
  if (!['approved', 'active'].includes(me.status)) return null;
  const android = /Android/.test(navigator.userAgent), steps: { icon: ReactNode; title: string; text: string; action: ReactNode }[] = [];
  if (linked && phone && !phone.notifications) steps.push({ icon: <BellRing />, title: 'Turn on job alerts', text: 'Without this, your phone cannot ring for new jobs.', action: <Button size="sm" onClick={() => tellPhone({ type: 'allow', what: 'notifications' })}>{t('Turn on')}</Button> });
  if (linked && phone?.notifications && !phone.fullScreen) steps.push({ icon: <Smartphone />, title: 'Show jobs on the locked phone', text: 'Then you can accept a job without unlocking.', action: <Button size="sm" onClick={() => tellPhone({ type: 'allow', what: 'fullScreen' })}>{t('Allow')}</Button> });
  if (!linked && android) steps.push({ icon: <Smartphone />, title: inApp ? 'Update the app' : 'Get the app', text: 'The new app rings for jobs even when your phone is locked.', action: inApp ? <Button size="sm" asChild><a href="/api/v1/public/apps/provider/download">{t('Update')}</a></Button> : <Button size="sm" asChild><Link to="/app">{t('Get the app')}</Link></Button> });
  if (near.allowed === false && navigator.geolocation) steps.push({ icon: <LocateFixed />, title: 'Get the nearest jobs first', text: 'Share where you are. Customers see it only while you are on the way to them.', action: <Button size="sm" variant="soft" onClick={near.ask}>{t('Share')}</Button> });
  if (!steps.length) return <p className="mt-4 flex items-center gap-2 text-sm text-muted"><BellRing className="size-4 text-brand" />{t(linked ? 'This phone rings when a job near you comes in.' : 'This page rings when a job near you comes in. Keep it open.')}</p>;
  return <ul className="mt-5 divide-y rounded-panel border">{steps.map((s) => <li key={s.title} className="flex items-center gap-3 p-4 [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-brand">{s.icon}<div className="min-w-0 flex-1"><p className="text-sm font-semibold">{t(s.title)}</p><p className="text-xs text-muted">{t(s.text)}</p></div>{s.action}</li>)}</ul>;
}
