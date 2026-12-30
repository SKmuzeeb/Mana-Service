import { Pressable, View } from 'react-native';
import { clock, inr, price, qty, short, weekdayDate } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Booking, Card as Service } from '../lib/types';
import { useGo } from '../shared/nav';
import { Star } from '../ui/icons';
import { inBasket, Step } from './basket';
import { Mark, Card, edge, Photo, Status, T } from '../ui/kit';
import { C, R, row, shadow } from '../ui/theme';

export const OPEN = 'requested,pending_confirmation,confirmed,provider_assigned,in_progress';
export const WHERE: Record<string, string> = { home: 'Done at your home', online: 'Online', at_location: 'At our location' };
/** One service, two in a row or in a sideways list. The rating is there only when customers gave one. */
export function ServiceTile({ s, width }: { s: Service; width?: number }) {
  const t = useT(), nav = useGo();
  return <Pressable accessibilityRole="button" accessibilityLabel={`${s.name}, ${price(s.pricing, t)}`} onPress={() => nav.navigate('Service', { slug: s.slug, name: s.name })} style={({ pressed }) => [{ width, flex: width ? undefined : 1, backgroundColor: C.white, borderRadius: R.l, overflow: 'hidden', opacity: pressed ? 0.8 : 1 }, edge, shadow]}>
    <View><Photo src={s.thumbnailUrl} icon={s.categoryIcon} round={0} style={{ width: '100%', height: 112 }} />{s.ratingCount > 0 && <View style={[row, { position: 'absolute', right: 5, bottom: 5, gap: 4, backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 4 }]}><Star size={13} color={C.star} /><T s="tiny" w="semi">{Number(s.ratingAvg).toFixed(1)}</T></View>}</View>
    <View style={{ padding: 8, gap: 4, flexGrow: 1, justifyContent: 'space-between' }}><T s="lead" w="semi" numberOfLines={2}>{s.name}</T>{!!s.stallName && <T s="small" color={C.soft} numberOfLines={1}>{s.stallName}</T>}<View style={[row, { justifyContent: 'space-between', gap: 6 }]}><T s="small" w="semi" color={C.navy} style={{ flexShrink: 1 }}>{price(s.pricing, t)}</T>{!width && !!s.durationMinutes && s.pricing?.model !== 'unit' && <T s="small" color={C.soft}>{s.pricing?.model === 'hourly' ? t('Flexible') : short(s.durationMinutes, t)}</T>}</View>{inBasket(s) && <Step s={s} />}</View>
  </Pressable>;
}
/** `Sat, 28 Dec • 10:00 AM` */
export const when = (b: { scheduledDate: string; startTime: string }) => `${weekdayDate(b.scheduledDate)} • ${clock(b.startTime)}`;
export const State = ({ b }: { b: Booking }) => { const t = useT(); return b.advanceWaiting ? <Mark tone="orange">{t('Pay to book')}</Mark> : <Status value={b.status} delivery={b.delivery} />; };
export function BookingCard({ b }: { b: Booking }) {
  const nav = useGo(), t = useT();
  return <Card label={`${b.serviceName}, ${when(b)}`} onPress={() => nav.navigate('Booking', { id: b.id })} style={[row, { gap: 16 }]}><Photo src={b.service.thumbnailUrl} icon={b.service.icon} style={{ width: 80, height: 80 }} /><View style={{ flex: 1, gap: 4 }}><View style={[row, { justifyContent: 'space-between', gap: 4 }]}><State b={b} />{b.price != null && <T s="small" w="semi" color={C.navy}>{inr(b.total)}</T>}</View><T s="lead" w="semi" numberOfLines={2}>{b.serviceName}</T><T s="small" color={C.soft}>{[qty(b.quantity, b.unit, t), b.instant ? `${t('Ordered at')} ${when(b)}` : when(b)].filter(Boolean).join(' • ')}</T></View></Card>;
}
