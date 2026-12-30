import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { about, isOwner, isProvider } from '../lib/phone';
import { T } from './kit';
import { ShopFront } from './icons';
import { HEIGHT, MARK_W, PIN, pin } from './logo-shapes';
import { C, row } from './theme';

export const APP = isOwner ? 'StallResto' : 'Homiwell';
/** Our house and handshake in the company's colours: dark walls, gold-brown roof and hands. */
export const LogoMark = ({ size = 24 }: { size?: number }) => <Svg viewBox={PIN} width={(size * MARK_W) / HEIGHT} height={size}>{Object.entries(pin).map(([k, s]) => <Path key={k} fillRule="evenodd" fill={k === 'walls' ? C.navy : C.bronze} d={s.d} />)}</Svg>;
/** On a light tile, so the dark walls stay visible on the dark blue. */
export const LogoTile = ({ size = 42 }: { size?: number }) => <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#FCF9F5', alignItems: 'center', justifyContent: 'center' }}><LogoMark size={size * 0.68} /></View>;
/** Says DEV or QA beside the logo of a test copy. The real app shows nothing. */
export const StageTag = () => about.stage ? <View style={{ backgroundColor: C.bad, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 }}><T s="tiny" w="bold" color={C.white} style={{ letterSpacing: 0.8 }}>{about.stage}</T></View> : null;
/** The logo for page headers, with the tag of a test copy. */
export const LogoSmall = () => <View accessible accessibilityLabel={[APP, about.stage].filter(Boolean).join(' ')} style={[row, { gap: 6 }]}>{isOwner ? <ShopTile size={38} /> : <LogoTile size={38} />}<StageTag /></View>;
/** StallResto has its own mark: a shop front, gold on dark blue. */
const ShopTile = ({ size = 42 }: { size?: number }) => <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: C.slate, borderWidth: 1, borderColor: 'rgba(232,213,186,0.45)', alignItems: 'center', justifyContent: 'center' }}><ShopFront size={size * 0.62} color={C.goldBright} /></View>;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel={APP} style={[row, { gap: 8 }]}>{isOwner ? <ShopTile /> : <LogoTile />}<View><View style={[row, { gap: 7 }]}><T s="title" w="bold" color={C.white} style={{ lineHeight: 23 }}>{APP}</T><StageTag /></View><T s="tiny" w="semi" color={C.gold} style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>{t(isOwner ? 'By Homiwell' : isProvider ? 'For professionals' : 'Home concierge')}</T></View></View>; };
