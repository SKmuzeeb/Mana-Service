import { useEffect, useRef, useState } from 'react';
import { Image, Switch, View } from 'react-native';
import { api, ApiError, pic, upload } from '../lib/api';
import { ago, inr, qty } from '../lib/format';
import { useAction, useGet } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { askNotifications, phone, usePhoneState } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Own, OwnStall, StallOrder } from '../lib/types';
import { useGo } from '../shared/nav';
import { Food, Camera, BellRing, Check, CircleAlert, Clock, Plus, Smartphone, Store, Truck, Utensils, X, type Icon } from '../ui/icons';
import { Button, Card, Confirm, Dot, H, Mark, Notice, Photo, T, type MarkTone } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { Tap } from '../ui/motion';

/** The owner with their stall, or without one until they add it. */
export function useOwn() { const { user } = useSession(), q = useGet<Own>('/owner/me', {}, { every: 30_000, on: !!user }); return { me: q.data, stall: q.data?.stall, ...q }; }

/** Where an order is, in the words of a shop. */
export function orderStep(o: StallOrder): [MarkTone, string] {
  if (o.status === 'completed') return ['green', 'Delivered'];
  if (['cancelled', 'rejected'].includes(o.status)) return ['red', 'Cancelled'];
  if (o.stallAnswer === 'waiting') return ['orange', 'New'];
  if (o.status === 'in_progress') return ['blue', 'At the customer'];
  return o.readyAt ? ['green', 'Ready'] : ['blue', 'Prepare it'];
}
/** What to pack: the photo, how many and the name. */
export const Things = ({ o, light }: { o: StallOrder; light?: boolean }) => { const t = useT(); return <View style={{ gap: 10 }}>{o.items.map((x) => <View key={x.serviceId} style={[row, { gap: 12 }]}><Photo src={x.thumbnailUrl} icon={x.icon} style={{ width: 56, height: 56, borderRadius: R.m }} /><View style={{ flex: 1, gap: 1 }}><T w="semi" color={light ? C.white : C.ink}>{x.name}</T>{x.details.map((d) => <T key={d.label} s="small" color={light ? C.onDeep : C.soft}>{`${d.label}: ${d.value}`}</T>)}</View><T s="lead" w="bold" color={light ? C.gold : C.bronze}>{x.unit === 'piece' || x.unit === 'plate' ? `${x.quantity} ×` : qty(x.quantity, x.unit, t)}</T></View>)}</View>; };

export function OrderCard({ o }: { o: StallOrder }) {
  const t = useT(), nav = useGo(), [tone, text] = orderStep(o), open = !['completed', 'cancelled', 'rejected'].includes(o.status);
  return <Card label={o.code} onPress={() => nav.navigate('Order', { id: o.id })} style={{ gap: 12 }}>
    <View style={[row, { justifyContent: 'space-between', gap: 8 }]}><Mark tone={tone}>{t(text)}</Mark><T s="lead" w="bold" color={C.sage}>{inr(o.price)}</T></View>
    <Things o={o} />
    {open && o.stallAnswer !== 'waiting' && <Rider o={o} />}
    <T s="small" color={C.soft}>{[o.code, o.customerName, ago(o.completedAt ?? o.createdAt, t)].filter(Boolean).join(' • ')}</T>
    {open && o.stallAnswer !== 'waiting' && o.status !== 'in_progress' && !o.readyAt && <Ready o={o} />}
  </Card>;
}
const Rider = ({ o }: { o: StallOrder }) => { const t = useT(); return <View style={[row, { gap: 8 }]}><Truck size={18} color={C.bronze} /><T s="small" w="semi" color={C.bronze} style={{ flex: 1 }}>{o.rider ? t('{name} brings it to the customer', { name: o.rider.name }) : t('Calling a delivery person')}</T></View>; };
export function Ready({ o }: { o: StallOrder }) {
  const t = useT(), say = useAction(() => api.post(`/owner/orders/${o.id}/ready`), { success: 'Marked as ready' });
  return <Button icon={Check} busy={say.isPending} onPress={() => say.mutate(undefined)}>{t('It is ready')}</Button>;
}

/** Asks every few seconds while the app is open, in case a message does not arrive. The phone itself makes the noise. */
export function useRinging(on: boolean, shop?: string | null) {
  const { t, lang } = useI18n(), rung = useRef(''), q = useGet<StallOrder[]>('/owner/offers', {}, { every: 5000, on }), list = on ? q.data ?? [] : [], ids = list.map((o) => o.id).join();
  useEffect(() => {
    if (!ids) { rung.current = ''; return; }
    if (rung.current === ids + lang) return;
    rung.current = ids + lang;
    phone.ring(list.map((o) => ({ id: o.id, key: o.key!, service: o.items.map((x) => `${x.name} × ${x.quantity}`).join(', ').slice(0, 190), when: t('The customer is waiting'), place: '', price: inr(o.price), distance: '', photo: o.items.find((x) => x.thumbnailUrl)?.thumbnailUrl ?? shop ?? '' })));
  }, [ids, lang]); // eslint-disable-line
  return list;
}
/** The two answers. Only after "Accept" is a delivery person called. */
export function Answer({ o }: { o: StallOrder }) {
  const t = useT(), [no, setNo] = useState(false), over = () => phone.stopRinging(o.id);
  const say = useAction((b: { yes: boolean; reason?: string }) => api.post(`/owner/orders/${o.id}/${b.yes ? 'accept' : 'decline'}`, b.yes ? {} : { reason: b.reason }), { success: (_r, b) => (b.yes ? 'Accepted. We are calling a delivery person.' : 'Declined. The customer has been told.'), done: () => { over(); setNo(false); }, failed: (e) => { if (e.status >= 400 && e.status < 500) over(); } });
  return <><View style={{ flexDirection: 'row', gap: 8 }}><Button icon={X} disabled={say.isPending} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)' }} onPress={() => setNo(true)}>{t('Decline')}</Button><Button kind="gold" icon={Check} busy={say.isPending && say.variables?.yes} disabled={say.isPending} style={{ flex: 1.3 }} onPress={() => say.mutate({ yes: true })}>{t('Accept')}</Button></View>
    <Confirm art={Food} open={no} onClose={() => setNo(false)} title={t('Decline this order?')} body={t('It is cancelled, and the customer pays nothing.')} reason="Why? The customer sees this." yes={t('Decline order')} no={t('Go back')} danger busy={say.isPending} onYes={(reason) => say.mutate({ yes: false, reason })} /></>;
}
export function NewOrder({ o }: { o: StallOrder }) {
  const t = useT();
  return <View accessibilityLiveRegion="assertive" style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 14 }}><View style={[row, { gap: 10 }]}><BellRing size={20} color={C.gold} /><T w="semi" color={C.gold} style={{ flex: 1 }}>{t('New order')}</T><T s="title" w="bold" color={C.white}>{inr(o.price)}</T></View><Things o={o} light />{!!o.customerNotes && <T color={C.white}>{`“${o.customerNotes}”`}</T>}<T s="small" color={C.onDeep}>{[o.code, o.customerName, ago(o.createdAt, t)].filter(Boolean).join(' • ')}</T><Answer o={o} /></View>;
}

/** Open or closed, with one touch. */
export function OpenSwitch({ x }: { x: OwnStall }) {
  const t = useT(), save = useAction((isOpen: boolean) => api.patch('/owner/stall/open', { isOpen }), { success: (_r, on) => (on ? 'You are open. Customers can order now.' : 'You are closed. No orders come.') }), on = save.isPending ? !!save.variables : x.isOpen;
  return <View style={[row, { gap: 14, backgroundColor: on ? C.gold : C.glass, borderWidth: 1, borderColor: on ? C.gold : C.glassLine, borderRadius: R.l, paddingHorizontal: 16, paddingVertical: 12 }]}><View style={{ flex: 1 }}><T s="lead" w="semi" color={on ? C.goldInk : C.white}>{t(on ? 'You are open' : 'You are closed')}</T><T s="small" color={on ? C.goldInk : C.onDeep}>{t(on ? 'This phone rings when an order comes.' : 'Turn this on to get orders again.')}</T></View><Switch accessibilityLabel={t('Taking orders')} value={on} disabled={save.isPending} onValueChange={(v) => save.mutate(v)} trackColor={{ true: C.sage, false: '#7C8C84' }} thumbColor={C.white} style={{ transform: [{ scale: 1.15 }] }} /></View>;
}
/** What still keeps customers away. */
export function StallNotice({ x }: { x: OwnStall }) {
  const t = useT(), nav = useGo();
  if (x.state === 'rejected') return <Card style={{ gap: 12 }}><Notice tone="red" icon={CircleAlert} title={t('Please change something')}>{x.stateReason}</Notice><Button onPress={() => nav.navigate('Shop')}>{t('Change and send again')}</Button></Card>;
  const pending = x.state === 'pending' && <Notice tone="amber" icon={Clock} title={t('Our office is checking your details')}>{t('We tell you when you are live. Until then, add your items.')}</Notice>;
  return <>{pending}{!x.itemCount && <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 24 }}><Dot icon={x.type === 'restaurant' ? Utensils : Store} size={64} tone="amber" /><T s="title" w="bold" center>{t('Add your first item')}</T><T color={C.soft} center>{t('A name, a price and a photo are enough.')}</T><Button icon={Plus} style={{ alignSelf: 'stretch' }} onPress={() => nav.navigate('Dish')}>{t('Add item')}</Button></Card>}</>;
}
/** The first step for somebody new. */
export function AddStall() {
  const t = useT(), nav = useGo();
  return <View style={{ gap: 12 }}><H>{t('What do you have?')}</H>{([['restaurant', Utensils, 'Restaurant', 'Tiffins, meals, biryani, tea and snacks.'], ['stall', Store, 'Stall or shop', 'Vegetables, chicken, milk, kirana and more.']] as [OwnStall['type'], Icon, string, string][]).map(([k, I, a, b]) => <Card key={k} label={t(a)} onPress={() => nav.navigate('Shop', { type: k })} style={[row, { gap: 16, padding: 20 }]}><Dot icon={I} size={56} tone="amber" /><View style={{ flex: 1 }}><T s="title" w="bold">{t(a)}</T><T color={C.soft}>{t(b)}</T></View></Card>)}</View>;
}
export function AlertsHelp() {
  const t = useT(), s = usePhoneState(), steps: [Icon, string, string, string, () => void][] = [];
  if (s && !s.notifications) steps.push([BellRing, 'Turn on order alerts', 'Without this, your phone cannot ring for new orders.', 'Turn on', () => void askNotifications()]);
  if (s?.notifications && !s.fullScreen) steps.push([Smartphone, 'Show orders on the locked phone', 'Then you can accept an order without unlocking.', 'Allow', () => phone.allow('fullScreen')]);
  if (!steps.length) return null;
  return <Card style={{ gap: 16 }}><H>{t('Get this phone ready')}</H>{steps.map(([I, a, b, act, run]) => <View key={a} style={[row, { gap: 12 }]}><Dot icon={I} tone="amber" /><View style={{ flex: 1 }}><T s="lead" w="semi">{t(a)}</T><T s="small" color={C.soft}>{t(b)}</T></View><Button small onPress={run}>{t(act)}</Button></View>)}</Card>;
}
/** A photo from the phone. It is sent at once, so saving the page is quick. */
export function PhotoPick({ value, onChange, high = 170 }: { value: string | null; onChange: (u: string | null) => void; high?: number }) {
  const t = useT(), [busy, setBusy] = useState(false);
  const pick = async () => {
    const file = await phone.pickPhoto().catch(() => 'bad');
    if (!file) return;
    if (file === 'bad') { toast('This photo cannot be used. Please choose another one.', 'bad'); return; }
    setBusy(true);
    try { onChange((await upload(file)).url); } catch (e) { toast((e as ApiError).message, 'bad'); } finally { setBusy(false); }
  };
  return <View style={{ gap: 8 }}><Tap accessibilityRole="button" accessibilityLabel={t(value ? 'Change photo' : 'Add photo')} disabled={busy} onPress={() => void pick()} style={{ height: high, borderRadius: R.m, overflow: 'hidden', backgroundColor: C.sandLight, borderWidth: value ? 0 : 1.5, borderStyle: 'dashed', borderColor: '#D9C3A8', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy ? 0.6 : 1 }}>{value ? <Image source={{ uri: pic(value)! }} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : <><Dot icon={Camera} size={56} tone="amber" /><T w="semi" color={C.goldInk}>{t(busy ? 'Sending the photo…' : 'Add photo')}</T></>}</Tap>
    {!!value && <View style={{ flexDirection: 'row', gap: 8 }}><Button small kind="soft" busy={busy} style={{ flex: 1 }} onPress={() => void pick()}>{t('Change photo')}</Button><Button small kind="plain" disabled={busy} onPress={() => onChange(null)}>{t('Remove')}</Button></View>}</View>;
}
export const ItemPhoto = ({ src, size = 64 }: { src: string | null; size?: number }) => src ? <Photo src={src} style={{ width: size, height: size }} /> : <View style={{ width: size, height: size, borderRadius: R.m, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center' }}><Utensils size={size * 0.42} color={C.goldInk} /></View>;
