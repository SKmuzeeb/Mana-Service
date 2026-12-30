import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { about, isOwner, isProvider } from '../lib/phone';
import { T } from './kit';
import { ABOVE, BAG, bag, band, PEACOCK, TILE } from './logo-shapes';
import { C, row } from './theme';

export const APP = isOwner ? 'StallResto' : 'Homiwell';
const Bag = () => <>{bag.map((x) => <Path key={x.k} d={x.d} fill={x.fill ?? 'none'} stroke={x.stroke} strokeWidth={x.line} strokeLinejoin="round" strokeLinecap="round" />)}</>;
/** The app's own icon: our bag on a peacock tile, with the band of the provider or the stall app. */
export function LogoMark({ size = 24 }: { size?: number }) {
  const b = isOwner ? band.stall : isProvider ? band.provider : null;
  return <View style={{ width: size, height: size, borderRadius: size * 0.227, overflow: 'hidden', backgroundColor: PEACOCK }}><Svg viewBox={TILE} width={size} height={size}>{b ? <><G transform={ABOVE}><Bag /></G><Path d="M0 342H512V512H0Z" fill={b.fill} /><Path d={b.d} fill={b.ink} /></> : <Bag />}</Svg></View>;
}
/** Only the bag, for our peacock headers. */
export const LogoBag = ({ size = 40 }: { size?: number }) => <Svg viewBox={BAG} width={(size * 344) / 396} height={size}><Bag /></Svg>;
/** Says DEV or QA beside the logo of a test copy. The real app shows nothing. */
export const StageTag = () => about.stage ? <View style={{ backgroundColor: C.bad, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}><T s="tiny" w="bold" color={C.white} style={{ letterSpacing: 0.8 }}>{about.stage}</T></View> : null;
/** The logo for page headers, with the tag of a test copy. */
export const LogoSmall = () => <View accessible accessibilityLabel={[APP, about.stage].filter(Boolean).join(' ')} style={[row, { gap: 6 }]}><LogoBag size={38} /><StageTag /></View>;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel={APP} style={[row, { gap: 8 }]}><LogoBag size={44} /><View><View style={[row, { gap: 7 }]}><T s="title" w="bold" color={C.white} style={{ lineHeight: 23 }}>{APP}</T><StageTag /></View>{isOwner || isProvider ? <View style={{ alignSelf: 'flex-start', marginTop: 2, backgroundColor: C.gold, borderRadius: 5, paddingHorizontal: 6 }}><T s="tiny" w="bold" color={C.goldInk} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{t(isOwner ? 'Stalls' : 'Provider')}</T></View> : <T s="tiny" w="semi" color={C.gold} style={{ letterSpacing: 0.2 }}>{t('Home concierge')}</T>}</View></View>; };
