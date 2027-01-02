import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { about, isOwner, isProvider } from '../lib/phone';
import { T } from './kit';
import { ABOVE, ALONE, band, GLOW, HALO, NAME, name, onLight, onSage, RATIO, SOFT, TILE } from './logo-shapes';
import { calm } from './motion';
import { C, row } from './theme';

export const APP = isOwner ? 'StallResto' : 'Shaan';
const Name = ({ light }: { light?: boolean }) => <><Defs><LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">{GLOW.map((g) => <Stop key={g.at} offset={g.at} stopColor={g.color} stopOpacity={g.opacity} />)}</LinearGradient></Defs>{name.map((s) => { const ink = s.tone === 'light' ? 'url(#glow)' : (light ? onLight : onSage)[s.tone]; return <Path key={s.k} d={s.d} fill={s.line && s.tone !== 'mango' ? 'none' : ink} stroke={s.line ? ink : undefined} strokeWidth={s.line} strokeLinecap="round" strokeLinejoin="round" />; })}</>;
const Halo = () => <><Defs><RadialGradient id="halo" cx="50%" cy="50%" r="50%">{HALO.stops.map((g) => <Stop key={g.at} offset={g.at} stopColor={g.color} stopOpacity={g.opacity} />)}</RadialGradient></Defs><Ellipse cx={HALO.cx} cy={HALO.cy} rx={HALO.rx} ry={HALO.ry} fill="url(#halo)" /></>;
/** The app's own icon: our name on a soft sage tile, with the band of the provider or the stall app. */
export function LogoMark({ size = 24 }: { size?: number }) {
  const b = isOwner ? band.stall : isProvider ? band.provider : null;
  return <View style={{ width: size, height: size, borderRadius: size * 0.227, overflow: 'hidden', backgroundColor: SOFT }}><Svg viewBox={TILE} width={size} height={size}><G transform={b ? ABOVE : ALONE}><Halo /><Name light /></G>{b ? <><Path d="M0 342H512V512H0Z" fill={b.fill} /><Path d={b.d} fill={b.ink} /></> : null}</Svg></View>;
}
/** Our name alone. `light` is for the light tops of pages. */
const LogoName = ({ size, light }: { size: number; light?: boolean }) => <Svg viewBox={NAME} width={size * RATIO} height={size}><Name light={light} /></Svg>;
/** Says DEV or QA beside the logo of a test copy. The real app shows nothing. */
export const StageTag = () => about.stage ? <View style={{ backgroundColor: C.bad, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}><T s="tiny" w="semi" color={C.white} style={{ letterSpacing: 0.8 }}>{about.stage}</T></View> : null;
/** The logo for page headers, with the tag of a test copy. */
export const LogoSmall = () => <View accessible accessibilityLabel={[APP, about.stage].filter(Boolean).join(' ')} style={[row, { gap: 6 }]}><LogoName light size={38} /><StageTag /></View>;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel={APP}><View><View style={[row, { gap: 7 }]}><LogoName size={56} /><StageTag /></View>{isOwner || isProvider ? <View style={{ alignSelf: 'flex-start', marginTop: 5, backgroundColor: C.gold, borderRadius: 5, paddingHorizontal: 6 }}><T s="tiny" w="semi" color={C.goldInk} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{t(isOwner ? 'Stalls' : 'Provider')}</T></View> : <T s="tiny" w="semi" color={C.gold} style={{ letterSpacing: 0.2, marginTop: 3 }}>{t('Home concierge')}</T>}</View></View>; };

/** The name with its lamp off, as on the phone's own first screen, and what the light adds. Both are wider than the name, so that the light can spread. */
const ROOM = '-154 -415 1056 624', DARK = { ink: onLight.ink, lit: onLight.ink, mango: onLight.mango, bulb: onLight.ink, light: 'none' };
const WIDE = 170 * (1056 / 856), HIGH = WIDE * (624 / 1056);
/** Each opening: the lamp flickers on, the two letters under it glow, and the app is there. It runs while the app gets ready. */
export function Opening({ ready }: { ready: boolean }) {
  const light = useRef(new Animated.Value(0)).current, here = useRef(new Animated.Value(1)).current, [lit, setLit] = useState(false), [gone, setGone] = useState(false);
  useEffect(() => {
    const to = (toValue: number, duration: number) => Animated.timing(light, { toValue, duration, easing: Easing.linear, useNativeDriver: true });
    const run = calm() ? to(1, 1) : Animated.sequence([Animated.delay(90), to(0.9, 50), to(0.1, 70), Animated.delay(50), to(1, 50), to(0.3, 70), to(1, 130), Animated.delay(260)]);
    run.start(() => setLit(true)); return () => run.stop();
  }, [light]);
  useEffect(() => { if (lit && ready) Animated.timing(here, { toValue: 0, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setGone(true)); }, [lit, ready, here]);
  if (gone) return null;
  return <Animated.View accessible accessibilityLabel={APP} pointerEvents={lit && ready ? 'none' : 'auto'} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: SOFT, opacity: here }}>
    <View style={{ width: WIDE, height: HIGH }}><Svg viewBox={ROOM} width={WIDE} height={HIGH}>{name.map((s) => <Path key={s.k} d={s.d} fill={s.line && s.tone !== 'mango' ? 'none' : DARK[s.tone]} stroke={s.line ? DARK[s.tone] : undefined} strokeWidth={s.line} strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, opacity: light }}><Svg viewBox={ROOM} width={WIDE} height={HIGH}><Halo /><Name light /></Svg></Animated.View></View>
  </Animated.View>;
}
