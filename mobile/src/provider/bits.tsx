import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { api } from '../lib/api';
import { clock, dayName, inr, qty } from '../lib/format';
import { useAction, useGet, usePrepare } from '../lib/hooks';
import { spoken, useI18n, useT } from '../lib/i18n';
import { askNotifications, kept, locate, mayLocate, phone, spotNow, usePhoneState } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Job, Offer, Provider } from '../lib/types';
import { useGo } from '../shared/nav';
import { BellRing, Check, ChevronRight, CircleAlert, Clock, IndianRupee, LocateFixed, MapPin, Smartphone, Store, X, type Icon } from '../ui/icons';
import { Avatar, Button, Card, Dot, H, Mark, Notice, Photo, T, type MarkTone } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { Warm, WarmCard } from '../ui/warm';

/** The profile with services, areas and hours. The saved sign-in fills the page until it comes. */
export function useProvider() { const { user } = useSession(), q = useGet<Provider>('/provider/me', {}, { every: 60_000, on: !!user }); return { me: q.data, ...q }; }
const STATUS: Record<string, [MarkTone, string]> = { provider_assigned: ['blue', 'To do'], in_progress: ['blue', 'Started'], completed: ['green', 'Done'], cancelled: ['red', 'Cancelled'] };
export const JobStatus = ({ value, delivery }: { value: string; delivery?: boolean }) => { const t = spoken(useT(), 'provider', delivery), [tone, text] = STATUS[value] ?? ['gray', value]; return <Mark tone={tone}>{t(text)}</Mark>; };

/** Says why no jobs are coming, for anyone who cannot receive them now. */
export function AccountNotice({ me }: { me: Provider }) {
  const t = useT(), goods = me.kind === 'goods', says: Record<string, [string, string]> = {
    pending: ['We are reviewing your application', goods ? 'We will tell you when you are approved. Until then, add your working hours.' : 'We will tell you when you are approved. Until then, add your services and working hours.'], rejected: ['Your application was not accepted', 'Please call our office if you have questions.'],
    suspended: ['Your account is on hold', 'You cannot start or finish jobs. Please call our office.'], inactive: ['You are not taking new jobs', 'Turn on "Take new jobs" above to get jobs again.'],
  }, s = says[me.status], bad = ['rejected', 'suspended'].includes(me.status);
  if (s) return <Notice tone={bad ? 'red' : 'amber'} icon={bad ? CircleAlert : Clock} title={t(s[0])}>{[bad && me.statusReason, t(s[1])].filter(Boolean).join('. ')}</Notice>;
  if (!me.kind) return <Notice tone="amber" icon={Clock} title={t('What work will you do?')}>{t('Choose service work or deliveries on the Services page.')}</Notice>;
  if (!goods && !me.services.some((x) => x.status === 'approved')) return <Notice tone="amber" icon={Clock} title={t(me.services.length ? 'Your services are waiting for approval' : 'Choose your services')}>{t(me.services.length ? 'Jobs ring here as soon as our office approves them.' : 'Jobs can ring only for services you offer. Add them on the Services page.')}</Notice>;
  return null;
}
/** Groups that our office switched off for now, although this person works in them. */
export const offGroups = (me: Provider) => { const out = new Map<string, string[]>(); for (const s of me.services) if (s.on === false) out.set(s.group ?? s.name, [...(out.get(s.group ?? s.name) ?? []), s.name]); return [...out]; };
export function OffNotice({ me }: { me: Provider }) {
  const t = useT(), off = offGroups(me);
  return off.length ? <Notice tone="amber" icon={CircleAlert} title={t('{name} is switched off for now', { name: off.map(([g]) => g).join(', ') })}>{t('You will not get new jobs for it. Jobs you already have stay yours. We tell you when it is on again.')}</Notice> : null;
}
export function JobCard({ j, big }: { j: Job; /** The next one, and the ones they are working on, are large. */ big?: boolean }) {
  const t = useT(), nav = useGo(), ready = usePrepare(), where = [j.address, j.place].filter(Boolean).join(', '), money = j.price == null ? undefined : j.providerEarning != null ? t('You earn {amount}', { amount: inr(j.providerEarning) }) : j.salaried && j.paymentStatus === 'paid' ? t('Paid') : inr(j.total), name = [j.serviceName, qty(j.quantity, j.unit, t)].filter(Boolean).join(' • '), time = `${j.instant ? `${t('Ordered at')} ` : ''}${dayName(j.scheduledDate, t)}, ${clock(j.startTime)}`, open = { label: `${j.serviceName}, ${dayName(j.scheduledDate, t)}, ${clock(j.startTime)}`, onPressIn: () => ready(`/provider/bookings/${j.id}`), onPress: () => nav.navigate('Job', { id: j.id }) };
  const shop = !!j.stallName && <View style={[row, { gap: 6 }]}><Store size={17} color={C.sage} /><T s="small" w="semi" numberOfLines={1} style={{ flex: 1 }}>{j.stallName}</T></View>;
  if (big) return <WarmCard {...open} top={<Warm high={172} src={j.service.thumbnailUrl} icon={j.service.icon} tags={<JobStatus value={j.status} delivery={j.delivery} />} price={money} over={time} title={name} />}>{shop}<View style={[row, { gap: 12 }]}><Avatar name={j.customerName} size={40} /><View style={{ flex: 1 }}><T w="semi">{j.customerName}</T><T s="small" color={C.soft} numberOfLines={2}>{where}</T></View><ChevronRight size={22} color={C.sage} /></View></WarmCard>;
  return <Card {...open} style={[row, { gap: 14, padding: 12 }]}><Photo src={j.service.thumbnailUrl} icon={j.service.icon} style={{ width: 92, height: 100 }} />
    <View style={{ flex: 1, gap: 4 }}><View style={[row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }]}><JobStatus value={j.status} delivery={j.delivery} />{!!money && <T s="small" w="semi" color={C.sage}>{money}</T>}</View><T s="lead" numberOfLines={2}>{name}</T>{shop}<View style={[row, { gap: 5 }]}><Clock size={16} color={C.bronze} /><T s="small" w="semi" color={C.bronze}>{time}</T></View><T s="small" color={C.soft} numberOfLines={2}>{[j.customerName, where].filter(Boolean).join(' • ')}</T></View>
  </Card>;
}

/** Asks our server every few seconds while the app is open, in case a message does not arrive. The phone itself makes the noise and shows the ringing page. */
export function useOffers(on: boolean) {
  const { t, lang } = useI18n(), rung = useRef(''), q = useGet<Offer[]>('/provider/offers', {}, { every: 5000, on });
  const list = on ? q.data ?? [] : [], ids = list.map((o) => o.id).join();
  useEffect(() => {
    if (!ids) { rung.current = ''; return; }
    if (rung.current === ids + lang) return;
    rung.current = ids + lang;
    phone.ring(list.map((o) => ({ id: o.id, key: o.key, service: [o.stallName, o.serviceName, qty(o.quantity, o.unit, t)].filter(Boolean).join(' • '), when: o.instant ? t('Bring it now') : `${dayName(o.scheduledDate, t)}, ${clock(o.startTime)}`, place: o.place ?? '', price: o.providerEarning == null ? '' : inr(o.providerEarning), distance: o.distanceKm == null ? '' : `${o.distanceKm} km`, photo: o.items?.find((x) => x.thumbnailUrl)?.thumbnailUrl ?? '' })));
  }, [ids, lang]); // eslint-disable-line
  return list;
}
/** The same job as on the ringing page, for someone who went back to the app. */
export function OfferCard({ o }: { o: Offer }) {
  const t = useT(), nav = useGo(), over = () => phone.stopRinging(o.id);
  const say = useAction(async (yes: boolean) => api.post<{ bookingId: string | null }>(`/provider/offers/${o.id}/${yes ? 'accept' : 'decline'}`, yes ? await spotNow() : {}), { done: (r, yes) => { over(); if (yes && r.bookingId) { toast('The job is yours. The customer has been told.'); nav.navigate('Job', { id: r.bookingId }); } }, failed: (e) => { if (e.status >= 400 && e.status < 500) over(); } });
  const Row = ({ icon: I, children }: { icon: Icon; children: string }) => <View style={[row, { gap: 10 }]}><I size={18} color={C.gold} /><T color={C.white} style={{ flex: 1 }}>{children}</T></View>;
  return <View accessibilityLiveRegion="assertive" style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 10 }}><View style={[row, { gap: 10 }]}><BellRing size={20} color={C.gold} /><T s="small" w="semi" color={C.gold}>{spoken(t, 'provider', o.delivery)('New job near you')}</T></View><T s="title" color={C.white}>{[o.serviceName, qty(o.quantity, o.unit, t)].filter(Boolean).join(' • ')}</T>{!!o.items && o.items.length > 1 && <T s="small" color={C.onDeep}>{o.items.map((x) => `${x.name} ${qty(x.quantity, x.unit, t)}`).join(', ')}</T>}<Row icon={Clock}>{o.instant ? t('Bring it now') : `${dayName(o.scheduledDate, t)}, ${clock(o.startTime)}`}</Row>{!!o.stallName && <Row icon={Store}>{t('Collect from {name}', { name: o.stallName })}</Row>}{(!!o.place || o.distanceKm != null) && <Row icon={MapPin}>{[o.place, o.distanceKm != null && t('{n} km from you', { n: o.distanceKm })].filter(Boolean).join(' · ')}</Row>}{!o.delivery && <Row icon={IndianRupee}>{o.providerEarning == null ? t('Price is set after seeing the work') : t('You earn {amount}', { amount: inr(o.providerEarning) })}</Row>}{o.clash && <Row icon={CircleAlert}>{t('You already have another job at this time.')}</Row>}
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}><Button icon={X} disabled={say.isPending} busy={say.isPending && !say.variables} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)' }} onPress={() => say.mutate(false)}>{t('Decline')}</Button><Button kind="book" icon={Check} disabled={say.isPending} busy={say.isPending && say.variables} style={{ flex: 1.3 }} onPress={() => say.mutate(true)}>{t('Accept')}</Button></View></View>;
}

/** Sends the position now and then once it is allowed, so that the nearest person is called first. */
export function usePosition(on: boolean) {
  const [allowed, setAllowed] = useState<boolean | null>(null), t = useRef(0);
  const send = async () => { const p = await phone.locate(); if (p) { t.current = Date.now(); await api.put('/provider/me/position', p).catch(() => {}); } return !!p; };
  useEffect(() => {
    if (!on) return;
    const look = () => { void mayLocate().then((ok) => { const yes = ok && kept.near === '1'; setAllowed(yes); if (yes && Date.now() - t.current > 5 * 60_000) void send(); }); };
    look();
    const h = setInterval(look, 10 * 60_000), a = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    return () => { clearInterval(h); a.remove(); };
  }, [on]);
  const ask = async () => {
    const p = await locate();
    if (!p) { if (await mayLocate()) { toast('Your phone could not find where you are. Turn on location and try again.', 'bad'); phone.allow('gps'); } return; }
    kept.near = '1'; phone.keep('near', '1'); setAllowed(true); t.current = Date.now(); void api.put('/provider/me/position', p).catch(() => {});
    toast('Done. The nearest jobs ring first.');
  };
  return { allowed, ask };
}
/** While someone is on the way, the customer sees them on a map. This sends the place every few seconds, and stops by itself when the work starts. */
export function Coming() {
  const q = useGet<Job[]>('/provider/bookings', { status: 'provider_assigned,in_progress', pageSize: 20, sort: 'soonest' }, { every: 20_000 }), on = !!q.data?.some((j) => (j.status === 'provider_assigned' ? !!j.onWayAt : !!j.instant));
  useEffect(() => {
    if (!on) return;
    let busy = false;
    const send = async () => { if (busy || AppState.currentState !== 'active') return; busy = true; try { const p = (await mayLocate()) && (await phone.locateNow()); if (p) await api.put('/provider/me/position', p); } catch { /* the next one tries again */ } finally { busy = false; } };
    void send();
    const h = setInterval(() => void send(), 10_000), a = AppState.addEventListener('change', (s) => { if (s === 'active') void send(); });
    return () => { clearInterval(h); a.remove(); };
  }, [on]);
  return null;
}
/** What this phone still needs before a job can ring on it. */
export function AlertSetup({ near }: { near: ReturnType<typeof usePosition> }) {
  const t = useT(), s = usePhoneState(), [busy, setBusy] = useState(false), steps: [Icon, string, string, string, () => void][] = [];
  if (s && !s.notifications) steps.push([BellRing, 'Turn on job alerts', 'Without this, your phone cannot ring for new jobs.', 'Turn on', () => void askNotifications()]);
  if (s?.notifications && !s.fullScreen) steps.push([Smartphone, 'Show jobs on the locked phone', 'Then you can accept a job without unlocking.', 'Allow', () => phone.allow('fullScreen')]);
  if (near.allowed === false) steps.push([LocateFixed, 'Get the nearest jobs first', 'Share where you are. Customers see it only while you are on the way to them.', 'Share', () => { setBusy(true); void near.ask().finally(() => setBusy(false)); }]);
  if (!steps.length) return null;
  return <Card style={{ gap: 16 }}><H>{t('Get this phone ready')}</H>{steps.map(([I, a, b, act, run]) => <View key={a} style={[row, { gap: 12 }]}><Dot icon={I} tone="amber" /><View style={{ flex: 1 }}><T s="lead">{t(a)}</T><T s="small" color={C.soft}>{t(b)}</T></View><Button small busy={act === 'Share' && busy} onPress={run}>{t(act)}</Button></View>)}</Card>;
}
