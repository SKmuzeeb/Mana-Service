import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, useWindowDimensions, View, type FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Category } from '../lib/types';
import { pic } from '../lib/api';
import { CUTS } from '../ui/cuts';
import { Photo, T } from '../ui/kit';
import { C } from '../ui/theme';

const HIGH = 92, FLARE = 18, ROUND = 24, COPIES = 21;
/** The warm colour that flows from the chosen tab into the page below it. */
export const WARM = '#F7E7D1';
/** Soft shoulders at the bottom, so the tab grows out of the page. */
const shape = (w: number, h: number) => { const a = w + 2 * FLARE; return `M0 ${h} C ${FLARE * 0.7} ${h} ${FLARE} ${h - FLARE * 0.45} ${FLARE} ${h - FLARE * 1.1} L ${FLARE} ${ROUND} C ${FLARE} ${ROUND * 0.35} ${FLARE + ROUND * 0.35} 0 ${FLARE + ROUND} 0 L ${a - FLARE - ROUND} 0 C ${a - FLARE - ROUND * 0.35} 0 ${a - FLARE} ${ROUND * 0.35} ${a - FLARE} ${ROUND} L ${a - FLARE} ${h - FLARE * 1.1} C ${a - FLARE} ${h - FLARE * 0.45} ${a - FLARE * 0.7} ${h} ${a} ${h}`; };

interface Props { list: Category[]; value: string; onChange: (id: string) => void }
/** The curved tab that grows out of the page. */
const Curve = ({ w }: { w: number }) => <Svg key={w} width={w + 2 * FLARE} height={HIGH + 1}><Defs><LinearGradient id="tab" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFF6E9" /><Stop offset="1" stopColor={WARM} /></LinearGradient></Defs><Path d={`${shape(w, HIGH + 1)} Z`} fill="url(#tab)" /><Path d={shape(w, HIGH + 1)} fill="none" stroke={C.goldBright} strokeWidth={1.2} strokeOpacity={0.75} /></Svg>;

/** The group services: a few share the whole width, more pass through the middle. */
export const GroupTabs = (p: Props) => p.list.length < 4 ? <Few key={p.list.length} {...p} /> : <Many {...p} />;

/** Up to three groups stand still and fill the bar, and the curved tab slides to the chosen one. */
function Few({ list, value, onChange }: Props) {
  const { width } = useWindowDimensions(), n = list.length, W = n === 1 ? 132 : Math.min(240, Math.floor((width - 2 * FLARE) / n)), side = (width - n * W) / 2;
  const at = Math.max(0, list.findIndex((g) => g.id === value)), x = useRef(new Animated.Value(at * W)).current, last = useRef(W);
  useEffect(() => {
    if (last.current !== W) { last.current = W; x.setValue(at * W); return; } // the phone was turned
    const a = Animated.spring(x, { toValue: at * W, useNativeDriver: true, speed: 18, bounciness: 3 }); a.start(); return () => a.stop();
  }, [at, W, x]);
  return <View accessibilityRole="tablist" style={{ height: HIGH, marginTop: 2, overflow: 'hidden' }}>
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: side - FLARE, top: 0, transform: [{ translateX: x }] }}><Curve w={W} /></Animated.View>
    <View style={{ flexDirection: 'row', paddingHorizontal: side }}>{list.map((g, i) => <Tab key={g.id} g={g} width={W} on={i === at} x={x} at={i * W} onPress={() => onChange(g.id)} />)}</View>
  </View>;
}
/** Four groups or more. The curved tab always stays in the middle and the groups pass through it, round and round, so there is always one to the left and to the right. */
function Many({ list, value, onChange }: Props) {
  const { width } = useWindowDimensions(), n = list.length, W = Math.max(84, Math.min(118, Math.round(width / 4))), side = (width - W) / 2;
  const items = useMemo(() => Array.from({ length: n * COPIES }, (_, i) => list[i % n]!), [list, n]), middle = n * Math.floor(COPIES / 2);
  const at = Math.max(0, list.findIndex((g) => g.id === value)), first = useRef(middle + at).current, x = useRef(new Animated.Value(first * W)).current, ref = useRef<FlatList<Category>>(null), now = useRef(first), [near, setNear] = useState(first);
  const to = useCallback((i: number, animated: boolean) => ref.current?.scrollToOffset({ offset: i * W, animated }), [W]);
  // Another list, another width, or a choice made elsewhere.
  const key = list.map((g) => g.id).join();
  useEffect(() => { const i = middle + at; if (items[now.current]?.id === value) return; now.current = i; setNear(i); requestAnimationFrame(() => to(i, false)); }, [key, value]); // eslint-disable-line
  useEffect(() => { requestAnimationFrame(() => to(now.current, false)); }, [W, to]);
  const pick = (i: number) => { now.current = i; setNear(i); to(i, true); if (items[i]) onChange(items[i]!.id); };
  const rest = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.x / W))), home = middle + (i % n);
    now.current = home; setNear(home); if (items[i]!.id !== value) onChange(items[i]!.id);
    if (home !== i) to(home, false); // back to the same group in the middle copy, which looks the same
  };
  return <View style={{ height: HIGH, marginTop: 2 }}>
    <View pointerEvents="none" style={{ position: 'absolute', left: side - FLARE, top: 0 }}><Curve w={W} /></View>
    <Animated.FlatList ref={ref as never} horizontal data={items} keyExtractor={(_, i) => String(i)} showsHorizontalScrollIndicator={false} getItemLayout={(_, i) => ({ length: W, offset: side + i * W, index: i })} initialScrollIndex={undefined} contentOffset={{ x: first * W, y: 0 }} initialNumToRender={first + 4} windowSize={5} contentContainerStyle={{ paddingHorizontal: side }}
      snapToInterval={W} decelerationRate="fast" scrollEventThrottle={16} onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })} onMomentumScrollEnd={rest} accessibilityRole="tablist"
      renderItem={({ item, index }) => <Tab g={item} width={W} on={index === near} x={x} at={index * W} onPress={() => pick(index)} />} />
  </View>;
}
function Tab({ g, width, on, x, at, onPress }: { g: Category; width: number; on: boolean; x: Animated.Value; at: number; onPress: () => void }) {
  const range = [at - width, at, at + width], fade = (a: number, b: number) => x.interpolate({ inputRange: range, outputRange: [a, b, a], extrapolate: 'clamp' });
  const own = pic(g.coverUrl), free = own ? (/\/cccccccc-/.test(own) ? { uri: own } : undefined) : CUTS[g.icon]; // the server marks pictures without a background
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={g.name} onPress={onPress} style={{ width, height: HIGH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
    {/* The plain tab fades away while the curved one takes its place. */}
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 3, right: 3, top: 12, bottom: 0, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: 'rgba(255,255,255,0.09)', opacity: fade(1, 0) }} />
    {free ? <Animated.View style={{ transform: [{ scale: fade(0.8, 1.08) }, { translateY: fade(4, 0) }] }}><Image source={free} fadeDuration={0} resizeMode="contain" style={{ width: 60, height: 54 }} /></Animated.View> : <Animated.View style={{ transform: [{ scale: fade(0.84, 1) }, { translateY: fade(4, 0) }], borderRadius: 27, boxShadow: '0px 4px 10px rgba(9, 18, 36, 0.28)' }}><Photo src={g.coverUrl} icon={g.icon} round={27} style={{ width: 54, height: 54, borderWidth: 2, borderColor: C.white }} /></Animated.View>}
    <View style={{ height: 22, marginTop: 5, alignSelf: 'stretch' }}>{([[C.white, fade(1, 0), 'semi'], [C.navy, fade(0, 1), 'bold']] as const).map(([color, opacity, w]) => <Animated.View key={color} style={{ position: 'absolute', left: 0, right: 0, opacity }}><T s="small" w={w} center color={color} fit>{g.name}</T></Animated.View>)}</View>
  </Pressable>;
}
/** The top of the page takes the colour of the tab and lets it fade. */
export const Glow = () => <Svg pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} width="100%" height="100%"><Defs><LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={WARM} /><Stop offset="1" stopColor={C.bg} /></LinearGradient></Defs><Rect width="100%" height="100%" fill="url(#glow)" /></Svg>;
