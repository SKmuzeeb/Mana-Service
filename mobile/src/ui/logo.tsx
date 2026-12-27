import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useT } from '../lib/i18n';
import { isProvider } from '../lib/phone';
import { T } from './kit';
import { HEIGHT, MARK_W, PIN, pin } from './logo-shapes';
import { C, row } from './theme';

/** Our house and handshake in one colour. */
export const LogoMark = ({ size = 24, color = C.goldInk }: { size?: number; color?: string }) => <Svg viewBox={PIN} width={(size * MARK_W) / HEIGHT} height={size}>{Object.entries(pin).map(([k, s]) => <Path key={k} fillRule="evenodd" fill={color} d={s.d} />)}</Svg>;
/** In gold, straight on the dark blue. */
export const LogoTile = ({ size = 40 }: { size?: number }) => <LogoMark size={size} color={C.goldBright} />;
export const Brand = () => { const t = useT(); return <View accessible accessibilityLabel="Homiwell" style={[row, { gap: 8 }]}><LogoTile /><View><T s="title" w="bold" color={C.white} style={{ lineHeight: 23 }}>Homiwell</T><T s="tiny" w="semi" color={C.gold} style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>{t(isProvider ? 'For professionals' : 'Home concierge')}</T></View></View>; };
