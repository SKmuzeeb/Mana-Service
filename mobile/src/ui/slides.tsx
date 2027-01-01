// Photos that change by themselves: each one glides slowly, fades into the next, and its words rise into place.
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { T } from './kit';
import { C } from './theme';

export interface Slide { src: ImageSourcePropType; title: string; text: string }
const STAY = 4200, FADE = 900;
/** From clear to deep green, so that words on a photo can always be read. */
export const Shade = ({ from = 0, to = 1, start = 0.25 }: { from?: number; to?: number; start?: number }) => <Svg style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none"><Defs><LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={C.deepEnd} stopOpacity={from} /><Stop offset={start} stopColor={C.deepEnd} stopOpacity={from} /><Stop offset="1" stopColor={C.deepEnd} stopOpacity={to} /></LinearGradient></Defs><Rect width="1" height="1" fill="url(#shade)" /></Svg>;

function Picture({ src, on, still, flip }: { src: ImageSourcePropType; on: boolean; still: boolean; flip: boolean }) {
  const show = useRef(new Animated.Value(on ? 1 : 0)).current, move = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(show, { toValue: on ? 1 : 0, duration: still ? 0 : FADE, easing: Easing.inOut(Easing.quad), useNativeDriver: true }); a.start();
    if (!on || still) return () => a.stop();
    move.setValue(0);
    const m = Animated.timing(move, { toValue: 1, duration: STAY + FADE * 2, easing: Easing.out(Easing.sin), useNativeDriver: true }); m.start();
    return () => a.stop(); // the photo keeps gliding while it fades away
  }, [on, still, show, move]);
  return <Animated.Image source={src} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', width: '100%', height: '100%', opacity: show, transform: [{ scale: move.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1.16] }) }, { translateX: move.interpolate({ inputRange: [0, 1], outputRange: flip ? [8, -8] : [-8, 8] }) }] }} />;
}
/** Rises and appears each time `id` changes. */
function Rise({ id, still, children }: { id: number; still: boolean; children: ReactNode }) {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => { if (still) { at.setValue(1); return; } at.setValue(0); const a = Animated.timing(at, { toValue: 1, duration: 650, delay: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }); a.start(); return () => a.stop(); }, [id, still, at]);
  return <Animated.View style={{ opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>{children}</Animated.View>;
}
/** The line of the slide on show fills up like a clock. */
function Bar({ state, still }: { state: 'past' | 'now' | 'next'; still: boolean }) {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => { at.setValue(state === 'past' || (state === 'now' && still) ? 1 : 0); if (state !== 'now' || still) return; const a = Animated.timing(at, { toValue: 1, duration: STAY, easing: Easing.linear, useNativeDriver: true }); a.start(); return () => a.stop(); }, [state, still, at]);
  return <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' }}><Animated.View style={{ width: '100%', height: 3, borderRadius: 2, backgroundColor: C.goldBright, transformOrigin: 'left', transform: [{ scaleX: at }] }} /></View>;
}
export function Slides({ items, height, style, big, pad = 16, bottom = 16, children }: { items: Slide[]; height: number; style?: StyleProp<ViewStyle>; big?: boolean; pad?: number; bottom?: number; /** On top of the photos, such as the logo. */ children?: ReactNode }) {
  const [n, setN] = useState(0), [still, setStill] = useState(false), seen = useIsFocused(), many = items.length, one = items[n % many]!;
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setStill); const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill); return () => s.remove(); }, []);
  useEffect(() => { if (!seen || still) return; const h = setTimeout(() => setN((x) => (x + 1) % many), STAY); return () => clearTimeout(h); }, [n, seen, still, many]);
  // Only a sideways drag is taken, so the page below still scrolls.
  const drag = useMemo(() => PanResponder.create({ onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5, onPanResponderRelease: (_e, g) => { if (Math.abs(g.dx) > 36) setN((x) => (x + (g.dx < 0 ? 1 : many - 1)) % many); } }), [many]);
  return <View {...drag.panHandlers} style={[{ height, overflow: 'hidden', backgroundColor: C.sage }, style]}>
    {items.map((x, i) => <Picture key={i} src={x.src} on={i === n} still={still} flip={i % 2 === 1} />)}
    <Shade start={big ? 0.38 : 0.2} to={big ? 1 : 0.94} />{children}
    <View style={{ position: 'absolute', left: pad, right: pad, bottom, gap: big ? 16 : 10 }}>
      <Rise id={n} still={still}><View accessible accessibilityLiveRegion="none"><T s={big ? 'huge' : 'title'} w="bold" color={C.white} accessibilityRole="header">{one.title}</T><T s={big ? 'lead' : 'small'} color={C.onDeep} style={{ marginTop: big ? 6 : 2 }}>{one.text}</T></View></Rise>
      <View style={{ flexDirection: 'row', gap: 6 }}>{items.map((_, i) => <Bar key={i} state={i < n ? 'past' : i === n ? 'now' : 'next'} still={still} />)}</View>
    </View>
  </View>;
}
