import type { ReactNode } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { Check, type Icon } from './icons';
import { Card, edge, Photo, T } from './kit';
import { Tap } from './motion';
import { C, R, row, shadow } from './theme';

/** The light of our lamp from above, and a deep shade below for words. */
const LAMP = 'linear-gradient(to bottom, rgba(255,205,120,0.38), rgba(255,205,120,0) 46%)', SHADE = 'linear-gradient(to bottom, rgba(11,42,28,0) 18%, rgba(11,42,28,0.86))';
/** A photo in the light of our lamp, with what matters written on it. It opens the pages about one visit, one job and one person. */
export function Warm({ src, icon, photo, high = 196, tags, price, over, title, sub }: { src?: string | null; icon?: string | null; photo?: ImageSourcePropType; high?: number; tags?: ReactNode; /** At the top on the right. */ price?: string; over?: string; title?: string; sub?: string }) {
  return <View style={{ height: high, overflow: 'hidden', backgroundColor: C.mid }}>{photo ? <Image source={photo} fadeDuration={0} resizeMode="cover" style={{ position: 'absolute', width: '100%', /* Taller than the box, so that faces near the top stay in it. */ height: '145%' }} /> : <Photo src={src} icon={icon} round={0} style={{ position: 'absolute', width: '100%', height: '145%' }} />}
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, experimental_backgroundImage: title ? `${LAMP}, ${SHADE}` : LAMP }} />
    <View style={[row, { position: 'absolute', left: 12, right: 12, top: 12, gap: 8, justifyContent: 'space-between' }]}><View style={[row, { gap: 6, flexShrink: 1 }]}>{tags}</View>{!!price && <View style={{ backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 4 }}><T s="small" w="bold" color={C.sage}>{price}</T></View>}</View>
    {!!title && <View style={{ position: 'absolute', left: 16, right: 16, bottom: 13, gap: 1 }}>{!!over && <T s="small" w="semi" color="#FFE2A3" numberOfLines={1}>{over}</T>}<T s="big" w="bold" color={C.white} numberOfLines={3}>{title}</T>{!!sub && <T w="medium" color="rgba(255,255,255,0.92)" numberOfLines={2}>{sub}</T>}</View>}</View>;
}
/** How far something has come: what is done is sage, and now is mango. */
export const Way = ({ at, of }: { at: number; of: number }) => <View style={[row, { gap: 4 }]}>{Array.from({ length: of }, (_, n) => <View key={n} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: n < at ? C.sage : n === at ? C.mango : C.mid }} />)}</View>;
/** The steps of a visit with their numbers, as on the page of a service. */
export const Trail = ({ steps, at }: { steps: { name: string; text?: string; when?: string }[]; /** The step they are on. The ones before it are done. */ at: number }) => <View>{steps.map((s, n) => { const done = n < at, now = n === at, last = n === steps.length - 1; return <View key={s.name} style={{ flexDirection: 'row', gap: 14 }}>
  <View style={{ alignItems: 'center' }}><View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? C.sage : now ? C.mango : C.tint }}>{done ? <Check size={17} color={C.white} /> : <T w="bold" color={now ? C.mangoInk : C.sage}>{n + 1}</T>}</View>{!last && <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: done ? C.sage : C.tint }} />}</View>
  <View style={{ flex: 1, paddingTop: 4, paddingBottom: last ? 0 : 14 }}><View style={[row, { gap: 8, justifyContent: 'space-between' }]}><T s={now ? 'lead' : 'body'} w={now ? 'bold' : done ? 'semi' : 'regular'} color={done || now ? C.ink : C.soft} style={{ flexShrink: 1 }}>{s.name}</T>{!!s.when && <T s="small" color={C.faint}>{s.when}</T>}</View>{!!s.text && <T s="small" color={C.soft} style={{ marginTop: 1 }}>{s.text}</T>}</View></View>; })}</View>;
/** One thing to know: an icon, what it is, and the answer. */
export const Fact = ({ icon: I, name, children }: { icon: Icon; name: string; children: string }) => <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 7 }}><View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.tint, alignItems: 'center', justifyContent: 'center' }}><I size={19} color={C.sage} /></View><View style={{ flex: 1 }}><T s="small" color={C.soft}>{name}</T><T w="semi">{children}</T></View></View>;
/** Simple buttons with a photo and a name, as on the home page. */
export const Tiles = ({ list }: { list: { name: string; photo: ImageSourcePropType; onPress: () => void }[] }) => <View style={{ flexDirection: 'row', gap: 10 }}>{list.map((x) => <Tap key={x.name} accessibilityRole="button" accessibilityLabel={x.name} onPress={x.onPress} style={[{ flex: 1, backgroundColor: C.white, borderRadius: R.l, padding: 5 }, edge, shadow]}><Image source={x.photo} fadeDuration={0} resizeMode="cover" style={{ width: '100%', height: 74, borderRadius: R.m }} /><View style={{ flex: 1, minHeight: 40, justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 2 }}><T s="small" w="semi" center numberOfLines={2} style={{ lineHeight: 17 }}>{x.name}</T></View></Tap>)}</View>;
/** A card that starts with such a photo. */
export const WarmCard = ({ top, children, onPress, onPressIn, label }: { top: ReactNode; children?: ReactNode; onPress?: () => void; onPressIn?: () => void; label?: string }) => <Card label={label} onPress={onPress} onPressIn={onPressIn} style={{ padding: 0, overflow: 'hidden', borderRadius: R.xl }}>{top}{children ? <View style={{ padding: 16, gap: 10 }}>{children}</View> : null}</Card>;
/** The person whose account this is, under a warm home. */
export const Me = ({ photo, face, children }: { photo: ImageSourcePropType; face: ReactNode; children: ReactNode }) => <Card style={{ padding: 0, overflow: 'hidden', borderRadius: R.xl }}><Warm photo={photo} high={126} /><View style={{ alignItems: 'center', marginTop: -40, paddingHorizontal: 16, paddingBottom: 18, gap: 3 }}>{face}{children}</View></Card>;
