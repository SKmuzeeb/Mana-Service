import { View } from 'react-native';
import { clock, inr, price, qty, short, weekdayDate } from '../lib/format';
import { usePrepare } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import type { Booking, Card as Service } from '../lib/types';
import { useGo } from '../shared/nav';
import { ChevronRight, StarFull } from '../ui/icons';
import { inBasket, Step } from './basket';
import { Avatar, Mark, Card, edge, Photo, Status, T } from '../ui/kit';
import { C, R, row, shadow } from '../ui/theme';
import { Tap } from '../ui/motion';
import { Warm, WarmCard, Way } from '../ui/warm';

export const OPEN = 'requested,pending_confirmation,confirmed,provider_assigned,in_progress';
export const WHERE: Record<string, string> = { home: 'Done at your home', online: 'Online', at_location: 'At our location' };
/** One service, two in a row or in a sideways list. The rating is there only when customers gave one. */
export function ServiceTile({ s, width }: { s: Service; width?: number }) {
  const t = useT(), nav = useGo(), ready = usePrepare();
  return <Tap onPressIn={() => ready(`/public/services/${s.slug}`)} accessibilityRole="button" accessibilityLabel={`${s.name}, ${price(s.pricing, t)}`} onPress={() => nav.navigate('Service', { slug: s.slug, name: s.name })} style={[{ width, flex: width ? undefined : 1, backgroundColor: C.white, borderRadius: R.l, overflow: 'hidden' }, edge, shadow]}>
    <View><Photo src={s.thumbnailUrl} icon={s.categoryIcon} round={0} style={{ width: '100%', height: 112 }} />{s.ratingCount > 0 && <View style={[row, { position: 'absolute', right: 5, bottom: 5, gap: 4, backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 4 }]}><StarFull size={13} color={C.star} /><T s="tiny" w="semi">{Number(s.ratingAvg).toFixed(1)}</T></View>}</View>
    <View style={{ padding: 8, gap: 4, flexGrow: 1, justifyContent: 'space-between' }}><T s="lead" w="semi" numberOfLines={2}>{s.name}</T>{!!s.stallName && <T s="small" color={C.soft} numberOfLines={1}>{s.stallName}</T>}<View style={[row, { justifyContent: 'space-between', gap: 6 }]}><T s="small" w="semi" color={C.sage} style={{ flexShrink: 1 }}>{price(s.pricing, t)}</T>{!width && !!s.durationMinutes && s.pricing?.model !== 'unit' && <T s="small" color={C.soft}>{s.pricing?.model === 'hourly' ? t('Flexible') : short(s.durationMinutes, t)}</T>}</View>{inBasket(s) && <Step s={s} />}</View>
  </Tap>;
}
/** `Sat, 28 Dec • 10:00 AM` */
export const when = (b: { scheduledDate: string; startTime: string }) => `${weekdayDate(b.scheduledDate)} • ${clock(b.startTime)}`;
export const State = ({ b }: { b: Booking }) => { const t = useT(); return b.advanceWaiting ? <Mark tone="orange">{t('Pay to book')}</Mark> : <Status value={b.status} delivery={b.delivery} />; };
/** Where a booking stands, in one sentence. */
export const SAYS: Record<string, string> = { requested: 'We have your request and will confirm it soon.', pending_confirmation: 'We are checking the details and will confirm soon.', confirmed: 'Your visit is confirmed. We are choosing the right person for it.', provider_assigned: '{name} will do this job.', in_progress: 'The work is under way.', completed: 'This job is finished.', cancelled: 'This booking was cancelled.', rejected: 'We could not take this booking.' };
const AT = ['requested', 'confirmed', 'provider_assigned', 'in_progress', 'completed'];
/** The step a booking is on, from 0 to 4. */
export const stepOf = (status: string) => AT.indexOf(status === 'pending_confirmation' ? 'requested' : status);
/** The next visit, large, with its photo and how far it has come. */
export function VisitCard({ b }: { b: Booking }) {
  const t = useT(), say = spoken(t, 'customer', b.delivery), nav = useGo(), ready = usePrepare();
  return <WarmCard label={`${b.serviceName}, ${when(b)}`} onPressIn={() => ready(`/customer/bookings/${b.id}`)} onPress={() => nav.navigate('Booking', { id: b.id })} top={<Warm high={188} src={b.service.thumbnailUrl} icon={b.service.icon} tags={<State b={b} />} price={b.price != null ? inr(b.total) : undefined} over={t(b.delivery ? 'Your next delivery' : 'Your next visit')} title={b.serviceName} sub={[qty(b.quantity, b.unit, t), b.instant ? t('Coming right away') : when(b)].filter(Boolean).join(' • ')} />}>
    <Way at={b.advanceWaiting ? 0 : stepOf(b.status)} of={5} /><View style={[row, { gap: 10 }]}>{!!b.providerName && <Avatar name={b.providerName} size={34} />}<T w="medium" color={C.soft} style={{ flex: 1 }}>{b.advanceWaiting ? say('Pay {amount} to book', { amount: inr(b.advance) }) : say(SAYS[b.status] ?? b.status, { name: b.providerName ?? t('Our professional') })}</T><ChevronRight size={22} color={C.sage} /></View></WarmCard>;
}
export function BookingCard({ b }: { b: Booking }) {
  const nav = useGo(), t = useT(), ready = usePrepare();
  return <Card onPressIn={() => ready(`/customer/bookings/${b.id}`)} label={`${b.serviceName}, ${when(b)}`} onPress={() => nav.navigate('Booking', { id: b.id })} style={{ padding: 12, gap: 12 }}><View style={[row, { gap: 14 }]}><Photo src={b.service.thumbnailUrl} icon={b.service.icon} style={{ width: 92, height: 92 }} /><View style={{ flex: 1, gap: 4 }}><View style={[row, { justifyContent: 'space-between', gap: 4 }]}><State b={b} />{b.price != null && <T s="small" w="bold" color={C.sage}>{inr(b.total)}</T>}</View><T s="lead" w="bold" numberOfLines={2}>{b.serviceName}</T><T s="small" color={C.soft} numberOfLines={2}>{[clock(b.startTime), qty(b.quantity, b.unit, t), b.providerName].filter(Boolean).join(' • ')}</T></View></View><Way at={b.advanceWaiting ? 0 : stepOf(b.status)} of={5} /></Card>;
}
