import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { cleanPhone, need, phoneError, useForm, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { isOwner, isProvider, kept, locate, mayLocate, phone } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Address, Near, Ref, Soon } from '../lib/types';
import { ArrowRight, CircleCheck, MapPin } from '../ui/icons';
import { Button, Dot, Input, T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';

const Ctx = createContext<{ /** The saved address they chose, if any. Its place is `place`. */ address: Address | null; choose: (a: Address) => void; place: Ref | null; setPlace: (p: Ref | null) => void; /** Set while they are somewhere we do not work yet. */ soon: Soon | null; setSoon: (s: Soon | null) => void; /** Looks where they are and chooses for them, once each time the app starts. */ lookAround: () => void }>(null!);
const first = (): Ref | null => { try { return JSON.parse(kept.place ?? 'null'); } catch { return null; } };
/** Metres between two spots. */
const metres = (a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) => { const k = Math.PI / 180, x = (b.longitude - a.longitude) * k * Math.cos(((a.latitude + b.latitude) / 2) * k), y = (b.latitude - a.latitude) * k; return Math.hypot(x, y) * 6_371_000; };
/** This close to a saved address, they are at it. */
const AT_IT = 300;
let looked = false;
/** The place they want help in. Kept on this phone. */
export function PlaceProvider({ children }: { children: ReactNode }) {
  const [place, set] = useState(first), [soon, setSoon] = useState<Soon | null>(null);
  const { user } = useSession(), [chosen, setChosen] = useState<Address | null>(() => { try { return JSON.parse(kept.address ?? 'null'); } catch { return null; } }), list = useGet<Address[]>('/customer/addresses', {}, { on: !!user && !isProvider }).data;
  const address = user ? (list ? list.find((a) => a.id === chosen?.id) ?? null : chosen) : null;
  const tools = useMemo(() => {
    const put = (p: Ref | null) => { phone.keep('place', p && JSON.stringify(p)); set(p); }, mark = (a: Address | null) => { phone.keep('address', a && JSON.stringify(a)); setChosen(a); };
    return { choose: (a: Address) => { mark(a); put({ id: a.locationId, name: a.place }); setSoon(null); }, setPlace: (p: Ref | null) => { mark(null); put(p); setSoon(null); }, setSoon: (s: Soon | null) => { if (s) { mark(null); put(null); } setSoon(s); } };
  }, []);
  // Their own address fits where they are, so it is chosen for them.
  useEffect(() => { if (!list?.length || address || soon) return; const fit = list.filter((a) => !place || a.locationId === place.id), a = fit.find((x) => !x.contactName) ?? (place ? undefined : fit[0]); if (a) tools.choose(a); }, [list, address, place, soon, tools]);
  // What they chose themselves always stays.
  const now = useRef({ list, address, place, soon, wait: true, own: false }); now.current = { ...now.current, list, address, place, soon, wait: !!user && !list };
  const all = useMemo(() => {
    const own = <A extends unknown[]>(run: (...a: A) => void) => (...a: A) => { now.current.own = true; run(...a); };
    const lookAround = async () => {
      if (looked || isProvider || isOwner) return;
      looked = true;
      try {
        const may = await mayLocate(), first = !may && !now.current.place && !now.current.address && !now.current.soon && !kept.askedSpot;
        if (first) phone.keep('askedSpot', '1'); // Android's question comes by itself only once
        const spot = may ? await phone.locate() : first ? await locate() : null;
        for (let n = 0; n < 20 && now.current.wait; n++) await new Promise<void>((r) => { setTimeout(r, 500); });
        if (!spot || now.current.own) return;
        const near = (now.current.list ?? []).flatMap((a) => (a.latitude != null && a.longitude != null ? [{ a, m: metres(spot, { latitude: a.latitude, longitude: a.longitude }) }] : [])).sort((x, y) => x.m - y.m)[0];
        if (near && near.m <= AT_IT) { tools.choose(near.a); return; }
        if (now.current.place || now.current.address || now.current.soon) return;
        const r = await api.post<Near>('/public/locations/near', spot);
        if (now.current.own || now.current.place) return;
        if (r.place) tools.setPlace(r.place); else tools.setSoon({ name: r.nearName, nearest: r.nearest, ...spot });
      } catch { /* they can still choose */ }
    };
    return { choose: own(tools.choose), setPlace: own(tools.setPlace), setSoon: own(tools.setSoon), lookAround: () => void lookAround() };
  }, [tools]);
  return <Ctx value={useMemo(() => ({ address, place, soon, ...all }), [address, place, soon, all])}>{children}</Ctx>;
}
export const usePlace = () => use(Ctx);

/** Rings spread slowly from the pin. */
function Pin() {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(at, { toValue: 1, duration: 2600, useNativeDriver: true })); a.start(); return () => a.stop(); }, [at]);
  return <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={{ position: 'absolute', width: 64, height: 64, borderRadius: 32, backgroundColor: C.goldBright, opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }] }} /><View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><MapPin size={30} color={C.goldInk} /></View></View>;
}
/** For someone in a place where we do not work yet. They can ask us to come. */
export function ComingSoon({ soon }: { soon: Soon }) {
  const t = useT(), { setPlace } = usePlace(), { user } = useSession(), [sent, setSent] = useState<string | null>(null);
  const f = useForm({ place: soon.name ?? '', phone: user?.phone ?? '' }, (v) => ({ place: need(v.place, 'Enter the name of your place'), phone: v.phone.trim() ? phoneError(v.phone) : undefined }), async (v) => { await api.post('/public/area-requests', { place: v.place.trim(), phone: cleanPhone(v.phone), latitude: soon.latitude, longitude: soon.longitude }); setSent(v.place.trim()); });
  return <View style={{ gap: 12 }}><View style={[{ backgroundColor: C.navy, borderRadius: R.xl, padding: 24, gap: 6, overflow: 'hidden' }, lift]}>
      {[220, 340].map((n) => <View key={n} style={{ position: 'absolute', right: -n / 3, top: -n / 2.6, width: n, height: n, borderRadius: n / 2, borderWidth: 1, borderColor: `rgba(230,189,118,${n === 220 ? 0.35 : 0.18})` }} />)}
      <Pin /><T w="semi" color={C.gold} style={{ marginTop: 10 }}>{soon.name ?? t('Your area')}</T><T s="huge" w="bold" color={C.white} accessibilityRole="header">{t('We are coming soon, Homis!')}</T><T color={C.onNavy}>{t('Homiwell is not in your area yet, but we are on our way. Tell us where you live, and we will come to the most wanted places first.')}</T>
      {soon.nearest && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setPlace({ id: soon.nearest!.id, name: soon.nearest!.name })} style={[row, { gap: 8, marginTop: 10 }]}><T w="semi" color={C.goldBright} style={{ flexShrink: 1 }}>{t('We already work in {place}, {n} km from you. See services', { place: soon.nearest.name, n: soon.nearest.km })}</T><ArrowRight size={18} color={C.goldBright} /></Pressable>}</View>
    <View style={[{ backgroundColor: C.white, borderRadius: R.xl, padding: 20, gap: 14, borderWidth: 1, borderColor: C.line }]}>{sent ? <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}><Dot icon={CircleCheck} size={60} tone="amber" /><T s="title" w="bold" center>{t('Thank you. You are on our list.')}</T><T center color={C.soft}>{t(f.v.phone ? 'We will tell you when we start in {place}.' : 'We count every request for {place}.', { place: sent })}</T></View>
      : <><T s="title" w="bold">{t('Bring Homiwell to my area')}</T><Input name="Village, town or city" need maxLength={120} value={f.v.place} onChangeText={f.put('place')} error={f.errors.place} /><Input name="Mobile number (optional)" hint="Only to tell you when we start there." before="+91" keyboardType="phone-pad" maxLength={16} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} /><Button kind="gold" busy={f.busy} onPress={() => void f.submit()}>{t('Tell me when you come')}</Button></>}</View></View>;
}
