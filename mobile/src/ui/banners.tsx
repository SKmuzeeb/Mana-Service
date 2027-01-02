// Banners and campaigns from Admin. They glide past slowly by themselves, and a finger can move them too.
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, type ImageSourcePropType, PanResponder, View } from 'react-native';
import { pic } from '../lib/api';
import { date, inr } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Promotion } from '../lib/types';
import { useWeb } from '../shared/web';
import { ArrowRight } from './icons';
import { Deep, T } from './kit';
import { pictures } from './pictures';
import { C, lift, R, row } from './theme';
import { Tap } from './motion';

const STAY = 4600, GLIDE = 1300, GAP = 12;
export function Banners({ list, width, onOpen }: { list: Promotion[]; width: number; onOpen: (p: Promotion) => void }) {
  const items = list.filter((p) => p.type !== 'banner' || p.bannerUrl), n = items.length, many = n > 1, step = width + GAP, seen = useIsFocused(), web = useWeb();
  // Three copies in a row, so that it never has to run back to the start.
  const [at, setAt] = useState(many ? n : 0), [still, setStill] = useState(false), [held, setHeld] = useState(false), x = useRef(new Animated.Value(0)).current, pos = useRef(at), run = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setStill); const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill); return () => s.remove(); }, []);
  const put = (to: number) => { pos.current = to; x.setValue(-to * step); setAt(to); };
  const glide = (to: number, ms: number) => {
    run.current?.stop(); pos.current = to; setAt(to);
    run.current = Animated.timing(x, { toValue: -to * step, duration: ms, easing: ms > 600 ? Easing.inOut(Easing.cubic) : Easing.out(Easing.cubic), useNativeDriver: true });
    run.current.start(({ finished }) => { if (finished && n && (to < n || to >= 2 * n)) put((((to % n) + n) % n) + n); });
  };
  const move = useRef(glide); move.current = glide;
  useEffect(() => { run.current?.stop(); put(many ? n : 0); }, [n, width]); // eslint-disable-line
  useEffect(() => { if (!many || !seen || still || held) return; const h = setTimeout(() => move.current(pos.current + 1, GLIDE), STAY + GLIDE); return () => clearTimeout(h); }, [at, many, seen, still, held]);
  const drag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => many && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { run.current?.stop(); setHeld(true); }, onPanResponderMove: (_e, g) => x.setValue(-pos.current * step + g.dx),
    onPanResponderRelease: (_e, g) => { setHeld(false); move.current(pos.current + (Math.abs(g.dx) > width / 5 || Math.abs(g.vx) > 0.4 ? (g.dx < 0 ? 1 : -1) : 0), 420); }, onPanResponderTerminate: () => { setHeld(false); move.current(pos.current, 300); },
  }), [many, step, width, x]);
  if (!n) return null;
  const all = many ? [...items, ...items, ...items] : items, now = ((at % n) + n) % n;
  return <View style={{ gap: 12 }}><View {...drag.panHandlers} style={{ overflow: 'visible' }}><Animated.View style={{ flexDirection: 'row', gap: GAP, paddingLeft: 16, transform: [{ translateX: x }] }}>{all.map((p, i) => <Banner key={i} p={p} width={width} hidden={many && i !== at} onPress={() => (p.linkUrl ? web(p.name, p.linkUrl) : onOpen(p))} />)}</Animated.View></View>
    {many && <View accessible={false} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>{items.map((p, i) => <View key={p.id} style={{ width: i === now ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === now ? C.sage : C.strong }} />)}</View>}</View>;
}
function Banner({ p, width, hidden, onPress }: { p: Promotion; width: number; hidden: boolean; onPress: () => void }) {
  const uri = pic(p.bannerUrl), own = p.type === 'banner';
  return <Tap accessibilityRole="button" accessibilityLabel={own ? p.name : undefined} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'} onPress={onPress} style={[{ width, height: Math.round(width * 0.52), borderRadius: R.xl, overflow: 'hidden', backgroundColor: C.deepEnd }, lift]}>
    {own ? !!uri && <Image source={{ uri }} resizeMode="cover" resizeMethod="resize" style={{ position: 'absolute', width: '100%', height: '100%' }} /> : <Offer p={p} photo={uri ? { uri } : pictures.help} width={width} />}
    {!!p.linkUrl && <Ad />}</Tap>;
}
const Ad = () => { const t = useT(); return <View style={{ position: 'absolute', right: 10, top: 10, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 3 }}><T s="tiny" w="semi" color={C.white}>{t('Ad')}</T></View>; };
/** An offer: how much they save is the largest thing on the page, then the button. The photo only keeps it company. */
function Offer({ p, photo, width }: { p: Promotion; photo: ImageSourcePropType; width: number }) {
  const t = useT(), side = Math.round(width * 0.37), save = p.discountValue == null ? null : t('{amount} off', { amount: p.discountType === 'percent' ? `${p.discountValue}%` : inr(p.discountValue) });
  return <Deep style={{ flex: 1, flexDirection: 'row' }}>
    <View style={{ flex: 1, paddingLeft: 18, paddingVertical: 14, justifyContent: 'space-between' }}>
      <View><T s="lead" color={C.white} numberOfLines={save ? 1 : 2}>{p.name}</T>{save && <T s="amount" color={C.mango} fit>{save}</T>}<T s="small" color={C.white} numberOfLines={2}>{[p.minOrder > 0 ? t('On bookings of {amount} or more', { amount: inr(p.minOrder) }) : p.description, t('Until {date}', { date: date(p.endsAt) })].filter(Boolean).join(' · ')}</T></View>
      <View style={[row, { alignSelf: 'flex-start', gap: 6, backgroundColor: C.mango, borderRadius: R.pill, paddingHorizontal: 16, minHeight: 38 }]}><T s="body" w="semi" color={C.mangoInk}>{t('Book now')}</T><ArrowRight size={17} color={C.mangoInk} /></View></View>
    <View style={{ width: side, marginLeft: 8, marginTop: 14, borderTopLeftRadius: side / 2, overflow: 'hidden' }}><Image source={photo} fadeDuration={0} resizeMode="cover" style={{ width: '100%', height: '100%' }} /></View></Deep>;
}
