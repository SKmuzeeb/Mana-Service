// Banners and campaigns from Admin. They glide past slowly by themselves, and a finger can move them too.
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Linking, PanResponder, Pressable, View } from 'react-native';
import { pic } from '../lib/api';
import { date, inr } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Promotion } from '../lib/types';
import { T } from './kit';
import { Shade } from './slides';
import { C, lift, R } from './theme';

const STAY = 4600, GLIDE = 1300, GAP = 12;
export function Banners({ list, width, onOpen }: { list: Promotion[]; width: number; onOpen: (p: Promotion) => void }) {
  const items = list.filter((p) => p.type !== 'banner' || p.bannerUrl), n = items.length, many = n > 1, step = width + GAP, seen = useIsFocused();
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
  return <View style={{ gap: 12 }}><View {...drag.panHandlers} style={{ overflow: 'visible' }}><Animated.View style={{ flexDirection: 'row', gap: GAP, paddingLeft: 16, transform: [{ translateX: x }] }}>{all.map((p, i) => <Banner key={i} p={p} width={width} tone={i % n} hidden={many && i !== at} onPress={() => (p.linkUrl ? void Linking.openURL(p.linkUrl).catch(() => {}) : onOpen(p))} />)}</Animated.View></View>
    {many && <View accessible={false} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>{items.map((p, i) => <View key={p.id} style={{ width: i === now ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === now ? C.navy : C.strong }} />)}</View>}</View>;
}
function Banner({ p, width, tone, hidden, onPress }: { p: Promotion; width: number; tone: number; hidden: boolean; onPress: () => void }) {
  const t = useT(), uri = pic(p.bannerUrl), own = p.type === 'banner', light = !uri && tone % 2 === 1, ink = light ? C.goldInk : C.white;
  return <Pressable accessibilityRole="button" accessibilityLabel={p.name} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'} onPress={onPress} style={({ pressed }) => [{ width, height: Math.round(width / 2), borderRadius: R.l, overflow: 'hidden', backgroundColor: light ? C.gold : C.navy, opacity: pressed ? 0.9 : 1 }, lift]}>
    {uri ? <Image source={{ uri }} resizeMode="cover" resizeMethod="resize" style={{ position: 'absolute', width: '100%', height: '100%' }} /> : [180, 290].map((s) => <View key={s} style={{ position: 'absolute', right: -s / 3, top: -s / 2.5, width: s, height: s, borderRadius: s / 2, borderWidth: 1, borderColor: light ? 'rgba(133,82,52,0.28)' : 'rgba(230,189,118,0.35)' }} />)}
    {!own && <>{!!uri && <Shade start={0.2} to={0.94} />}<View style={{ flex: 1, padding: 16, justifyContent: 'space-between' }}>{p.discountValue != null ? <View style={{ alignSelf: 'flex-start', backgroundColor: light ? C.bronze : C.gold, borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 5 }}><T s="small" w="semi" color={light ? C.white : C.goldInk}>{t('Save {amount}', { amount: p.discountType === 'percent' ? `${p.discountValue}%` : inr(p.discountValue) })}</T></View> : <View />}
      <View style={{ gap: 2 }}><T s="title" w="bold" color={ink} numberOfLines={2}>{p.name}</T><T s="small" color={light ? C.goldInk : C.onNavy} numberOfLines={2}>{[p.minOrder > 0 ? t('On bookings of {amount} or more', { amount: inr(p.minOrder) }) : p.description, t('Until {date}', { date: date(p.endsAt) })].filter(Boolean).join(' · ')}</T></View></View></>}
    {!!p.linkUrl && <View style={{ position: 'absolute', right: 10, top: 10, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 3 }}><T s="tiny" w="semi" color={C.white}>{t('Ad')}</T></View>}</Pressable>;
}
