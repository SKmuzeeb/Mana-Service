import { View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { about, isOwner, isProvider } from '../lib/phone';
import { T } from './kit';
import { ABOVE, ALONE, band, GLOW, NAME, name, onPeacock, PEACOCK, RATIO, TILE } from './logo-shapes';
import { C, row } from './theme';

export const APP = isOwner ? 'StallResto' : 'Shaan';
const Name = () => <><Defs><LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">{GLOW.map((g) => <Stop key={g.at} offset={g.at} stopColor={g.color} stopOpacity={g.opacity} />)}</LinearGradient></Defs>{name.map((s) => { const ink = s.tone === 'light' ? 'url(#glow)' : onPeacock[s.tone]; return <Path key={s.k} d={s.d} fill={s.line && s.tone !== 'mango' ? 'none' : ink} stroke={s.line ? ink : undefined} strokeWidth={s.line} strokeLinecap="round" strokeLinejoin="round" />; })}</>;
/** The app's own icon: our name on a peacock tile, with the band of the provider or the stall app. */
export function LogoMark({ size = 24 }: { size?: number }) {
  const b = isOwner ? band.stall : isProvider ? band.provider : null;
  return <View style={{ width: size, height: size, borderRadius: size * 0.227, overflow: 'hidden', backgroundColor: PEACOCK }}><Svg viewBox={TILE} width={size} height={size}><G transform={b ? ABOVE : ALONE}><Name /></G>{b ? <><Path d="M0 342H512V512H0Z" fill={b.fill} /><Path d={b.d} fill={b.ink} /></> : null}</Svg></View>;
}
/** Our name alone, for the peacock headers. */
const LogoName = ({ size }: { size: number }) => <Svg viewBox={NAME} width={size * RATIO} height={size}><Name /></Svg>;
/** Says DEV or QA beside the logo of a test copy. The real app shows nothing. */
export const StageTag = () => about.stage ? <View style={{ backgroundColor: C.bad, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}><T s="tiny" w="bold" color={C.white} style={{ letterSpacing: 0.8 }}>{about.stage}</T></View> : null;
/** The logo for page headers, with the tag of a test copy. */
export const LogoSmall = () => <View accessible accessibilityLabel={[APP, about.stage].filter(Boolean).join(' ')} style={[row, { gap: 6 }]}><LogoName size={38} /><StageTag /></View>;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel={APP}><View><View style={[row, { gap: 7 }]}><LogoName size={56} /><StageTag /></View>{isOwner || isProvider ? <View style={{ alignSelf: 'flex-start', marginTop: 5, backgroundColor: C.gold, borderRadius: 5, paddingHorizontal: 6 }}><T s="tiny" w="bold" color={C.goldInk} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{t(isOwner ? 'Stalls' : 'Provider')}</T></View> : <T s="tiny" w="semi" color={C.gold} style={{ letterSpacing: 0.2, marginTop: 3 }}>{t('Home concierge')}</T>}</View></View>; };
