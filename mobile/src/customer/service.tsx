import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../lib/api';
import { clock, duration, price } from '../lib/format';
import { useConfig, useGet } from '../lib/hooks';
import { useT, type T as Say } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Service as Full, Slot } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { ArrowLeft, ChevronRight, CircleCheck, Clock, House, Phone, SearchX, Store } from '../ui/icons';
import { Badge, Button, Card, Empty, Failed, Foot, H, Head, IconButton, Loading, Photo, Screen, Skeleton, T } from '../ui/kit';
import { ReviewCard, ReviewList } from '../ui/reviews';
import { C, R, row } from '../ui/theme';
import { bagOf, inBasket, Step, useBaskets } from './basket';
import { VisitFirst } from './mix';
import { WHERE } from './bits';

export const priceNote = (s: Full) => ({ quote: 'We send you a price after seeing the details.', starting: 'The final price depends on the work.', range: 'The final price depends on the size of the job.', hourly: 'Minimum {n} hours.' })[s.pricing?.model as 'quote'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** `Monday – Saturday` in one line when those days have the same hours. */
function week(slots: Slot[], t: Say) {
  const hours = (d: number) => { const x = slots.filter((a) => a.weekday === d); return x.length ? `${clock(x[0]!.startTime)} – ${clock(x.at(-1)!.endTime)}` : t('Closed'); }, out: { from: number; to: number; text: string }[] = [];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) { const text = hours(d), last = out.at(-1); if (last?.text === text) last.to = d; else out.push({ from: d, to: d, text }); }
  return out.map((x) => ({ days: x.from === 1 && x.to === 0 ? t('Every day') : x.from === x.to ? t(DAYS[x.from]!) : `${t(DAYS[x.from]!)} – ${t(DAYS[x.to]!)}`, text: x.text }));
}
export function ServicePage() {
  const { slug } = useRoute<RouteProp<Pages, 'Service'>>().params, t = useT(), nav = useGo(), i = useSafeAreaInsets(), { width } = useWindowDimensions(), { user } = useSession(), c = useConfig(), [at, setAt] = useState(0), [down, setDown] = useState(false);
  const [ask, setAsk] = useState(false), baskets = useBaskets(), { data: s, error, refetch } = useGet<Full>(`/public/services/${slug}`), high = 256 + i.top * 0.5;
  if (error && !s) return <Screen head={<Head title={t('Services')} />}>{error instanceof ApiError && error.status === 404 ? <Empty icon={SearchX} title={t('This service is not available')} /> : <Failed error={error} retry={refetch} />}</Screen>;
  const back = <View style={{ position: 'absolute', top: i.top + 8, left: 16 }}><IconButton icon={ArrowLeft} label={t('Back')} bg="rgba(15,30,58,0.85)" color={C.white} onPress={() => nav.goBack()} /></View>;
  if (!s) return <View style={{ flex: 1, backgroundColor: C.bg }}><Skeleton style={{ height: high, borderRadius: 0 }} /><View style={{ padding: 16 }}><Loading rows={3} height={130} /></View>{back}</View>;
  const book = () => { nav.navigate('Book', { slug }); if (!user) nav.navigate('SignIn'); };
  const mine = baskets[bagOf(s)]?.list.some((x) => x.id === s.id), r = s.rules, goods = s.kind === 'goods', shots = [...new Set([s.thumbnailUrl, ...s.gallery].filter(Boolean))] as string[], note = priceNote(s);
  const rules = goods ? [t('We bring it right away. There is no time to choose.'), !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 && r.cancellationWindowHours > 0 ? t('Cancel free until somebody takes your order. After that the fee is {p}% of the price.', { p: r.cancellationFeePercent }) : t('Cancel free until your order reaches you.')] : [r.rescheduleAllowed ? t('Change the time up to {h} hours before the visit.', { h: r.rescheduleWindowHours }) : t('The time cannot be changed online after booking.'), !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 ? t('Cancel free up to {h} hours before a confirmed visit. After that the fee is {p}% of the price.', { h: r.cancellationWindowHours, p: r.cancellationFeePercent }) : t('Cancel free at any time before work starts.')];
  return <View style={{ flex: 1, backgroundColor: C.bg }}><ScrollView showsVerticalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => setDown(e.nativeEvent.contentOffset.y > high - i.top - 56)} contentContainerStyle={{ paddingBottom: 24 }}>
    <View><FlatList horizontal pagingEnabled data={shots.length ? shots : ['']} keyExtractor={(u) => u} showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))} renderItem={({ item }) => <Photo src={item || null} icon={s.categoryIcon} round={0} style={{ width, height: high }} />} />
      {shots.length > 1 && <View style={{ position: 'absolute', bottom: 24, right: 16, backgroundColor: 'rgba(15,30,58,0.85)', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4 }}><T s="tiny" w="semi" color={C.white}>{at + 1} / {shots.length}</T></View>}</View>
    <View style={{ marginTop: -16, backgroundColor: C.bg, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingHorizontal: 16, paddingTop: 24, gap: 16 }}>
      <Card style={{ gap: 8 }}><View style={[row, { justifyContent: 'space-between', gap: 8 }]}><View style={{ flexShrink: 1 }}><Badge tone="amber">{s.categoryName}</Badge></View>{s.ratingCount > 0 && <T s="small" w="semi"><T s="small" color={C.star}>★</T> {Number(s.ratingAvg).toFixed(1)} ({t(s.ratingCount === 1 ? '{n} review' : '{n} reviews', { n: s.ratingCount })})</T>}</View><T s="big" w="bold" accessibilityRole="header">{s.name}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>{!!s.durationMinutes && !goods && <View style={[row, { gap: 4 }]}><Clock size={18} color={C.navy} /><T s="small" color={C.soft}>{duration(s.durationMinutes, t)}</T></View>}<View style={[row, { gap: 4 }]}><House size={18} color={C.navy} /><T s="small" color={C.soft}>{t(goods && s.serviceType === 'home' ? 'Brought to your home' : WHERE[s.serviceType] ?? s.serviceType)}</T></View></View>
        {!!(s.description || s.shortDescription) && <T color={C.soft}>{s.description || s.shortDescription}</T>}</Card>
      {!!s.stallId && <Card label={s.stallName!} onPress={() => nav.navigate('Stall', { id: s.stallId!, name: s.stallName! })} style={[row, { gap: 12 }]}><Store size={24} color={C.bronze} /><View style={{ flex: 1 }}><T s="small" color={C.soft}>{t('Sold by')}</T><T s="lead" w="semi">{s.stallName!}</T></View><ChevronRight size={22} color={C.soft} /></Card>}
      {!!s.inclusions?.length && <Card style={{ gap: 8 }}><H>{t("What's included")}</H>{s.inclusions.map((x) => <View key={x} style={{ flexDirection: 'row', gap: 8 }}><CircleCheck size={20} color={C.navy} /><T color={C.soft} style={{ flex: 1 }}>{x}</T></View>)}</Card>}
      {!!s.bookingRequirements && <Card style={{ gap: 4 }}><H>{t(goods ? 'Good to know' : 'Before the visit')}</H><T color={C.soft}>{s.bookingRequirements}</T></Card>}
      <Card style={{ gap: 4 }}><H>{t('Changes and cancelling')}</H><T color={C.soft}>{rules.join(' ')}</T></Card>
      <Card style={{ gap: 6 }}><H>{t('Service hours')}</H>{week(s.availability, t).map((x) => <View key={x.days} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><T s="small" color={C.soft}>{x.days}</T><T s="small">{x.text}</T></View>)}</Card>
      <ReviewCard title={t('Customer reviews')} list={s.reviews} count={s.ratingCount} onAll={() => nav.navigate('ServiceReviews', { slug, name: s.name })} />
    </View></ScrollView>{down && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: i.top + 60, backgroundColor: C.navy, borderBottomLeftRadius: R.xl, borderBottomRightRadius: R.xl, paddingTop: i.top, paddingLeft: 72, paddingRight: 16, justifyContent: 'center' }}><T s="lead" w="semi" color={C.white} numberOfLines={1}>{s.name}</T></View>}{back}
    {mine && <View style={{ backgroundColor: C.white, paddingHorizontal: 16, paddingTop: 12 }}><Button kind="gold" next onPress={() => nav.navigate('Basket', { group: bagOf(s) })}>{t('See basket')}</Button></View>}
    <Foot style={[row, { gap: 16 }]}><View style={{ flexShrink: 1, maxWidth: '44%' }}><T s="small" color={C.soft}>{t(note || s.pricing?.model === 'unit' ? 'Price' : 'Total price')}</T><T s="title" w="bold" color={C.navy}>{price(s.pricing, t)}</T>{note && <T s="small" color={C.faint}>{t(note, { n: s.pricing.minimumHours ?? 1 })}</T>}</View>
      {inBasket(s) ? <View style={{ flex: 1 }}><Step s={s} wide /></View> : s.onlineBooking ? <Button next style={{ flex: 1 }} onPress={() => (Object.keys(baskets).length ? setAsk(true) : book())}>{t(goods ? 'Order now' : 'Book now')}</Button> : c?.supportPhone ? <Button style={{ flex: 1 }} icon={Phone} onPress={() => void Linking.openURL(`tel:${c.supportPhone}`)}>{t('Call to book')}</Button> : null}</Foot>{ask && <VisitFirst onClose={() => setAsk(false)} onBook={book} />}
  </View>;
}
export function ServiceReviews() {
  const { slug, name } = useRoute<RouteProp<Pages, 'ServiceReviews'>>().params, t = useT();
  return <ReviewList path={`/public/services/${slug}/reviews`} none="Nobody has reviewed this service yet." head={<Head title={t('Customer reviews')} sub={name} />} />;
}
