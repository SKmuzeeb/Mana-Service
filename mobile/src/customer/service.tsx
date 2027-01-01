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
import { ArrowLeft, ChevronRight, CircleCheck, Clock, House, Phone, SearchX, StarFull, Store } from '../ui/icons';
import { Button, Card, Empty, Failed, Foot, H, Head, IconButton, Loading, PhoneBar, Photo, Screen, Skeleton, T, WASH } from '../ui/kit';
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
  const [ask, setAsk] = useState(false), baskets = useBaskets(), { data: s, error, refetch } = useGet<Full>(`/public/services/${slug}`), wide = width - 32, high = Math.round(wide * 0.56);
  if (error && !s) return <Screen head={<Head title={t('Services')} />}>{error instanceof ApiError && error.status === 404 ? <Empty icon={SearchX} title={t('This service is not available')} /> : <Failed error={error} retry={refetch} />}</Screen>;
  const top = <View style={[row, WASH, { paddingTop: i.top + 8, paddingBottom: 8, paddingHorizontal: 16, gap: 12 }]}><PhoneBar /><IconButton icon={ArrowLeft} label={t('Back')} bg={C.white} onPress={() => nav.goBack()} /><T s="lead" w="semi" center numberOfLines={1} style={{ flex: 1 }}>{(down ? s?.name : s?.categoryName) ?? ''}</T><View style={{ width: 44 }} /></View>;
  if (!s) return <View style={{ flex: 1, backgroundColor: C.bg }}>{top}<View style={{ padding: 16, gap: 16 }}><Skeleton style={{ height: high, borderRadius: R.xl }} /><Loading rows={3} height={130} /></View></View>;
  const book = () => { nav.navigate('Book', { slug }); if (!user) nav.navigate('SignIn'); };
  const mine = baskets[bagOf(s)]?.list.some((x) => x.id === s.id), r = s.rules, goods = s.kind === 'goods', shots = [...new Set([s.thumbnailUrl, ...s.gallery].filter(Boolean))] as string[], note = priceNote(s);
  const rules = goods ? [t('We bring it right away. There is no time to choose.'), !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 && r.cancellationWindowHours > 0 ? t('Cancel free until somebody takes your order. After that the fee is {p}% of the price.', { p: r.cancellationFeePercent }) : t('Cancel free until your order reaches you.')] : [r.rescheduleAllowed ? t('Change the time up to {h} hours before the visit.', { h: r.rescheduleWindowHours }) : t('The time cannot be changed online after booking.'), !r.cancellationAllowed ? t('To cancel, please contact us.') : r.cancellationFeePercent > 0 ? t('Cancel free up to {h} hours before a confirmed visit. After that the fee is {p}% of the price.', { h: r.cancellationWindowHours, p: r.cancellationFeePercent }) : t('Cancel free at any time before work starts.')];
  // A kind word of somebody who booked it, if there is one.
  const praise = s.reviews.find((x) => x.rating >= 4 && x.comment.trim().length >= 12), steps: [string, string][] = [[t('You pick a time'), t('We come when it suits you')], [t(s.serviceType === 'home' ? 'We come to your home' : 'The work begins'), t('Work starts only with your code')], [t('You look at the work'), t('You give the last code only when you are happy')]];
  if (c?.redoDays) steps.push([t('Not happy? We come back'), t('Free redo for {n} days', { n: c.redoDays })]);
  return <View style={{ flex: 1, backgroundColor: C.bg }}>{top}<ScrollView showsVerticalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => setDown(e.nativeEvent.contentOffset.y > high + 30)} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24, gap: 14 }}>
      <View style={{ borderRadius: R.xl, overflow: 'hidden' }}><FlatList horizontal pagingEnabled data={shots.length ? shots : ['']} keyExtractor={(u) => u} showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / wide))} renderItem={({ item }) => <Photo src={item || null} icon={s.categoryIcon} round={0} style={{ width: wide, height: high }} />} />
        {shots.length > 1 && <View style={{ position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(20,60,42,0.85)', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4 }}><T s="tiny" w="semi" color={C.white}>{at + 1} / {shots.length}</T></View>}</View>
      <View style={{ gap: 6, paddingHorizontal: 4 }}><T s="huge" w="bold" accessibilityRole="header">{s.name}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, rowGap: 4 }}>{s.ratingCount > 0 && <View style={[row, { gap: 4 }]}><StarFull size={17} color={C.star} /><T s="small" w="bold">{Number(s.ratingAvg).toFixed(1)}</T><T s="small" color={C.soft}>{t(s.ratingCount === 1 ? '{n} review' : '{n} reviews', { n: s.ratingCount })}</T></View>}{!!s.durationMinutes && !goods && <View style={[row, { gap: 4 }]}><Clock size={17} color={C.sage} /><T s="small" color={C.soft}>{duration(s.durationMinutes, t)}</T></View>}<View style={[row, { gap: 4 }]}><House size={17} color={C.sage} /><T s="small" color={C.soft}>{t(goods && s.serviceType === 'home' ? 'Brought to your home' : WHERE[s.serviceType] ?? s.serviceType)}</T></View></View>
        {!!(s.description || s.shortDescription) && <T color={C.soft} style={{ marginTop: 2 }}>{s.description || s.shortDescription}</T>}</View>
      {praise && <View style={{ backgroundColor: C.sandLight, borderLeftWidth: 4, borderColor: C.mango, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, borderTopRightRadius: R.m, borderBottomRightRadius: R.m, paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}><T w="semi" numberOfLines={3}>{`“${praise.comment.trim()}”`}</T><T s="small" w="semi" color="#7A6334">{praise.customerName}</T></View>}
      {!goods && <Card style={{ paddingBottom: 8 }}><View style={{ marginBottom: 12 }}><H>{t('How your visit goes')}</H></View>{steps.map(([a, b], n) => <View key={a} style={{ flexDirection: 'row', gap: 14 }}><View style={{ alignItems: 'center' }}><View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: n ? C.tint : C.mango, alignItems: 'center', justifyContent: 'center' }}><T w="bold" color={n ? C.sage : C.mangoInk}>{n + 1}</T></View>{n < steps.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: C.tint }} />}</View><View style={{ flex: 1, paddingBottom: 14 }}><T s="lead" w="semi">{a}</T><T s="small" color={C.soft}>{b}</T></View></View>)}</Card>}
      {!!s.stallId && <Card label={s.stallName!} onPress={() => nav.navigate('Stall', { id: s.stallId!, name: s.stallName! })} style={[row, { gap: 12 }]}><Store size={24} color={C.bronze} /><View style={{ flex: 1 }}><T s="small" color={C.soft}>{t('Sold by')}</T><T s="lead" w="semi">{s.stallName!}</T></View><ChevronRight size={22} color={C.soft} /></Card>}
      {!!s.inclusions?.length && <Card style={{ gap: 8 }}><H>{t("What's included")}</H>{s.inclusions.map((x) => <View key={x} style={{ flexDirection: 'row', gap: 8 }}><CircleCheck size={20} color={C.sage} /><T color={C.soft} style={{ flex: 1 }}>{x}</T></View>)}</Card>}
      {!!s.bookingRequirements && <Card style={{ gap: 4 }}><H>{t(goods ? 'Good to know' : 'Before the visit')}</H><T color={C.soft}>{s.bookingRequirements}</T></Card>}
      <Card style={{ gap: 4 }}><H>{t('Changes and cancelling')}</H><T color={C.soft}>{rules.join(' ')}</T></Card>
      <Card style={{ gap: 6 }}><H>{t('Service hours')}</H>{week(s.availability, t).map((x) => <View key={x.days} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><T s="small" color={C.soft}>{x.days}</T><T s="small">{x.text}</T></View>)}</Card>
      <ReviewCard title={t('Customer reviews')} list={s.reviews} count={s.ratingCount} onAll={() => nav.navigate('ServiceReviews', { slug, name: s.name })} />
    </ScrollView>
    {mine && <View style={{ backgroundColor: C.white, paddingHorizontal: 16, paddingTop: 12 }}><Button kind="gold" next onPress={() => nav.navigate('Basket', { group: bagOf(s) })}>{t('See basket')}</Button></View>}
    <Foot style={[row, { gap: 16 }]}><View style={{ flexShrink: 1, maxWidth: '44%' }}><T s="small" color={C.soft}>{t(note || s.pricing?.model === 'unit' ? 'Price' : 'Total price')}</T><T s="big" w="bold" fit>{price(s.pricing, t)}</T>{note && <T s="small" color={C.faint}>{t(note, { n: s.pricing.minimumHours ?? 1 })}</T>}</View>
      {inBasket(s) ? <View style={{ flex: 1 }}><Step s={s} wide /></View> : s.onlineBooking ? <Button kind="book" next style={{ flex: 1 }} onPress={() => (Object.keys(baskets).length ? setAsk(true) : book())}>{t(goods ? 'Order now' : 'Book now')}</Button> : c?.supportPhone ? <Button style={{ flex: 1 }} icon={Phone} onPress={() => void Linking.openURL(`tel:${c.supportPhone}`)}>{t('Call to book')}</Button> : null}</Foot>{ask && <VisitFirst onClose={() => setAsk(false)} onBook={book} />}
  </View>;
}
export function ServiceReviews() {
  const { slug, name } = useRoute<RouteProp<Pages, 'ServiceReviews'>>().params, t = useT();
  return <ReviewList path={`/public/services/${slug}/reviews`} none="Nobody has reviewed this service yet." head={<Head title={t('Customer reviews')} sub={name} />} />;
}
