import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { about, isOwner, isProvider } from '../lib/phone';
import { T } from './kit';
import { ABOVE, ALONE, band, CREAM, MANGO, MARK, MARK_RATIO, mark, PEACOCK, type Shape, TILE, WORD, WORD_RATIO, word } from './logo-shapes';
import { C, row } from './theme';

export const APP = isOwner ? 'StallResto' : 'Homiwell';
const Shapes = ({ of }: { of: Shape[] }) => <>{of.map((x) => <Path key={x.k} d={x.d} fill={x.accent ? MANGO : CREAM} />)}</>;
/** The app's own icon: our name on a peacock tile, with the band of the provider or the stall app. */
export function LogoMark({ size = 24 }: { size?: number }) {
  const b = isOwner ? band.stall : isProvider ? band.provider : null;
  return <View style={{ width: size, height: size, borderRadius: size * 0.227, overflow: 'hidden', backgroundColor: PEACOCK }}><Svg viewBox={TILE} width={size} height={size}><G transform={b ? ABOVE : ALONE}><Shapes of={mark} /></G>{b ? <><Path d="M0 342H512V512H0Z" fill={b.fill} /><Path d={b.d} fill={b.ink} /></> : null}</Svg></View>;
}
/** Our name on two lines, for the small headers of the apps, and on one line for the first screens. */
const LogoTwoLines = ({ size }: { size: number }) => <Svg viewBox={MARK} width={size * MARK_RATIO} height={size}><Shapes of={mark} /></Svg>;
const LogoWord = ({ size }: { size: number }) => <Svg viewBox={WORD} width={size * WORD_RATIO} height={size}><Shapes of={word} /></Svg>;
/** Says DEV or QA beside the logo of a test copy. The real app shows nothing. */
export const StageTag = () => about.stage ? <View style={{ backgroundColor: C.bad, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}><T s="tiny" w="bold" color={C.white} style={{ letterSpacing: 0.8 }}>{about.stage}</T></View> : null;
/** The logo for page headers, with the tag of a test copy. */
export const LogoSmall = () => <View accessible accessibilityLabel={[APP, about.stage].filter(Boolean).join(' ')} style={[row, { gap: 6 }]}><LogoTwoLines size={38} /><StageTag /></View>;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel={APP}><View><View style={[row, { gap: 7 }]}><LogoWord size={29} /><StageTag /></View>{isOwner || isProvider ? <View style={{ alignSelf: 'flex-start', marginTop: 5, backgroundColor: C.gold, borderRadius: 5, paddingHorizontal: 6 }}><T s="tiny" w="bold" color={C.goldInk} style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{t(isOwner ? 'Stalls' : 'Provider')}</T></View> : <T s="tiny" w="semi" color={C.gold} style={{ letterSpacing: 0.2, marginTop: 3 }}>{t('Home concierge')}</T>}</View></View>; };
