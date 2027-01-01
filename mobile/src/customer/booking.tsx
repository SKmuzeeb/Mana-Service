import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Pressable, Share, View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dateTime, inr, phoneText, qty, weekdayDate } from '../lib/format';
import { useAction, useConfig, useGet } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import { origin } from '../lib/phone';
import type { BookingDetail, InBasket, Service } from '../lib/types';
import { Breakdown } from '../shared/bill';
import { Messages } from '../shared/messages';
import { useGo, type Pages } from '../shared/nav';
import { Receipt, CalendarDays, BellRing, CircleCheck, CircleEmpty, PartyPopper, Phone, SearchX, type Icon } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Pill, Screen, Sheet, Stars, Status, T } from '../ui/kit';
import { CodeCard } from '../ui/code';
import { C, R, row } from '../ui/theme';
import { Items } from '../shared/items';
import { basket } from './basket';
import { useWaiting } from './mix';
import { Problem } from './tickets';
import { When } from './when';

const SAYS: Record<string, string> = { requested: 'We have your request and will confirm it soon.', pending_confirmation: 'We are checking the details and will confirm soon.', confirmed: 'Your visit is confirmed. We are choosing the right person for it.', provider_assigned: '{name} will do this job.', in_progress: 'The work is under way.', completed: 'This job is finished.', cancelled: 'This booking was cancelled.', rejected: 'We could not take this booking.' };
const STEPS: [string, string][] = [['requested', 'Request sent'], ['confirmed', 'Confirmed'], ['provider_assigned', 'Someone accepted'], ['in_progress', 'Work started'], ['completed', 'Finished']];
/** Rings spread out from the bell while phones are ringing. */
function Calling({ shop }: { shop?: boolean }) {
  const t = useT(), at = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1600, useNativeDriver: true })); a.start(); return () => a.stop(); }, [at]);
  return <View accessibilityLiveRegion="polite" style={[row, { backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 14 }]}><View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={{ position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }} /><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><BellRing size={22} color={C.goldInk} /></View></View><View style={{ flex: 1, gap: 2 }}><T s="title" w="bold" color={C.white}>{t(shop ? 'Waiting for the shop to accept' : 'Calling people near you')}</T><T color={C.onNavy}>{t(shop ? 'Then we call a delivery person at once. You can close this page.' : 'We tell you as soon as someone accepts. You can close this page.')}</T></View></View>;
}
export function BookingPage() {
  const { id, fresh, ask: begin } = useRoute<RouteProp<Pages, 'Booking'>>().params, say = useT(), held = useWaiting(), nav = useGo(), c = useConfig(), [ask, setAsk] = useState<'cancel' | 'move' | 'problem' | null>(begin ?? null), [every, setEvery] = useState(5000);
  const { data: b, error, refetch } = useGet<BookingDetail>(`/customer/bookings/${id}`, {}, { every });
  const t = spoken(say, 'customer', b?.delivery);
  useEffect(() => { setEvery(['requested', 'pending_confirmation', 'confirmed'].includes(b?.status ?? '') ? 5000 : b?.status === 'in_progress' ? 8000 : 20_000); }, [b?.status]);
  const cancel = useAction((reason: string) => api.post(`/customer/bookings/${id}/cancel`, { reason }), { success: b?.delivery ? 'Order cancelled' : 'Booking cancelled', done: () => setAsk(null) });
  if (error && !b) return <Screen head={<Head title={t('Booking')} />}>{error instanceof ApiError && error.status === 404 ? <Empty icon={SearchX} title={t('We could not find this booking')} action={t('My bookings')} onPress={() => nav.navigate('Tabs', { screen: 'Bookings' })}>{t('It may belong to a different account.')}</Empty> : <Failed error={error} retry={refetch} />}</Screen>;
  if (!b) return <Screen head={<Head title={t('Booking')} />}><Loading rows={3} height={160} /></Screen>;
  const ended = ['cancelled', 'rejected'].includes(b.status), at = STEPS.findIndex(([s]) => s === (b.status === 'pending_confirmation' ? 'requested' : b.status)), waiting = !b.provider && !ended && !b.advanceWaiting, when = (s: string) => b.history.findLast((h) => h.to === s && h.event !== 'rescheduled')?.at, left = (b.total ?? 0) - b.paid;
  const shop = b.stallAnswer === 'waiting' && ['requested', 'pending_confirmation', 'confirmed'].includes(b.status);
  const live = b.calling || shop || ['provider_assigned', 'in_progress'].includes(b.status), first = b.provider?.name.split(' ')[0], text = (label: string, on: () => void, I?: Icon, soft?: boolean) => <Pressable accessibilityRole="button" hitSlop={10} onPress={on} style={[row, { gap: 5, minHeight: 40 }]}>{I && <I size={18} color={C.navy} />}<T s="small" w="semi" color={soft ? C.soft : C.navy}>{label}</T></Pressable>;
  return <Screen head={<Head title={b.serviceName} sub={`#${b.code}`} mono right={live ? <Pill>{t('Live')}</Pill> : undefined} />} refresh={refetch} footer={b.payNow > 0 ? <Button next onPress={() => nav.navigate('Pay', { id })}>{t(b.advanceWaiting ? 'Pay {amount} and book' : 'Pay {amount} now', { amount: inr(b.payNow) })}</Button> : undefined}>
    {b.advanceWaiting ? <Notice tone="amber" title={t('Pay {amount} to book', { amount: inr(b.payNow || b.advance) })}>{`${t('Then we call the people near you at once.')} ${t('If it is not paid within 30 minutes, this booking is removed.')}`}</Notice>
      : b.status === 'provider_assigned' && b.provider ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 4 }}><View style={[row, { gap: 8 }]}><PartyPopper size={24} color={C.gold} /><T s="title" w="bold" color={C.white} style={{ flex: 1 }}>{b.onWayAt ? t('{name} is on the way', { name: b.provider.name }) : t(b.needsCodes ? 'Hurray! {name} accepted your booking' : '{name} will do this job.', { name: b.provider.name })}</T></View><T color={C.onNavy}>{b.instant ? t('It is coming to you right away.') : `${weekdayDate(b.scheduledDate)} • ${clock(b.startTime)} – ${clock(b.endTime)}`}</T></View>
      : b.calling || shop ? <Calling shop={shop} /> : waiting ? <Notice tone="blue" icon={CircleCheck} title={t(fresh ? 'Your request is in.' : 'Request sent')}>{t('Our office has your request and is finding the right person for you. We tell you as soon as they are chosen.')}</Notice>
      : <Notice tone={ended ? 'red' : 'blue'} title={t(SAYS[b.status] ?? b.status, { name: b.provider?.name ?? t('Our professional') })}>{[b.cancelReason, ended && b.cancellationFee > 0 && t('Late cancellation fee: {fee}', { fee: inr(b.cancellationFee) })].filter(Boolean).join('. ') || undefined}</Notice>}
    {!!b.startCode && !!b.contactName && <Notice tone="amber">{t('Send this code to {name}, who will meet the person at the door.', { name: b.contactName })}</Notice>}
    {!!b.startCode && <CodeCard title={t('Your start code')} code={b.startCode}>{t('When {name} is at your door, tell them this code. The work can start only with it.', { name: first ?? t('Our professional') })}</CodeCard>}
    {!!b.finishCode && <CodeCard title={t('Your finish code')} code={b.finishCode}>{t('Paid. When the work is done and you are happy, tell {name} this code. Not before.', { name: first ?? t('Our professional') })}</CodeCard>}
    {b.status === 'in_progress' && b.needsCodes && !b.finishCode && b.payNow > 0 && <Card style={{ gap: 10, borderColor: '#F2DFBF', backgroundColor: C.sandLight }}><H>{t('Pay now, get your code')}</H><T color={C.soft}>{t('After you pay {amount}, a 4-digit code appears here and in your notifications. Give it to {name} only when you are happy with the work.', { amount: inr(b.payNow), name: first ?? t('Our professional') })}</T></Card>}
    {b.status !== 'in_progress' && !ended && b.status !== 'completed' && !b.advanceWaiting && b.price != null && left > 0 && <T s="small" color={C.soft} center>{t('You pay the rest after the work has started.')}</T>}
    {fresh && held[0] && <Notice tone="amber" title={t('Your basket still has {name}', { name: held.map((x) => x.name).join(', ') })}>{t('It was on hold. Order it when you are ready.')}</Notice>}
    {fresh && held[0] && <Button small kind="gold" onPress={() => nav.navigate('Basket', { group: held[0]!.id })}>{t('See basket')}</Button>}
    {b.provider && !ended && <Card style={[row, { gap: 16 }]}><Avatar name={b.provider.name} src={b.provider.photoUrl} /><View style={{ flex: 1 }}><T s="lead" w="semi">{b.provider.name}</T><T s="small" color={C.soft}>{[b.provider.ratingAvg > 0 && `${Number(b.provider.ratingAvg).toFixed(1)} ★ (${b.provider.ratingCount})`, t(b.status === 'completed' ? 'Work done by' : 'Coming to you')].filter(Boolean).join(' • ')}</T></View>{b.provider.phone && <IconButton icon={Phone} bg={C.navy} color={C.white} label={`${t('Call')} ${b.provider.name}`} onPress={() => void Linking.openURL(`tel:+91${b.provider!.phone}`)} />}</Card>}
    {b.status === 'completed' && <Review b={b} />}
    {!ended && <Card style={{ gap: 8 }}><H>{t('Progress')}</H>{STEPS.map(([s, name], n) => { const done = n <= at && !b.advanceWaiting, I = done ? CircleCheck : CircleEmpty; return <View key={s} style={[row, { gap: 8 }]}><I size={20} color={done ? C.navy : C.soft} /><T s={done ? 'small' : 'body'} w={done ? 'semi' : 'regular'} color={done ? C.navy : C.soft} style={{ flex: 1 }}>{t(name)}</T>{done && !!when(s) && <T s="small" color={C.faint}>{dateTime(when(s))}</T>}</View>; })}</Card>}
    <Card style={{ gap: 2 }}><H>{t('Bill')}</H>{b.price == null ? <T color={C.soft}>{t('We send you a price after seeing the details.')}</T> : <><Breakdown b={b} first={b.instant ? <Info name={t('Price')}>{inr(b.price)}</Info> : undefined} /><Info name={t('Total')}>{inr(b.total)}</Info>{b.paid > 0 && <Info bronze name={t(left > 0 ? 'Advance paid' : 'Paid')}>{`−${inr(b.paid)}`}</Info>}{!ended && <><Line style={{ marginVertical: 4 }} /><Info name={t('Left to pay')} strong>{inr(Math.max(0, left))}</Info></>}</>}{!!b.bill && <View style={{ gap: 8, marginTop: 10 }}><T s="small" color={C.soft}>{t('Bill number: {number}', { number: b.bill.number })}</T><View style={{ flexDirection: 'row', gap: 8 }}><Button small style={{ flex: 1 }} onPress={() => void Linking.openURL(billUrl(b.bill!.token))}>{t('See your bill')}</Button><Button small kind="line" style={{ flex: 1 }} onPress={() => void Share.share({ message: `${t('Bill')} ${b.bill!.number}: ${billUrl(b.bill!.token)}` })}>{t('Share')}</Button></View></View>}</Card>
    {(b.canReschedule && b.service.published || b.canCancel) && <View style={{ flexDirection: 'row', gap: 8 }}>{b.canReschedule && b.service.published && <Button small kind="line" style={{ flex: 1 }} onPress={() => setAsk('move')}>{t('Change time')}</Button>}{b.canCancel && <Button small kind="bad" style={{ flex: 1 }} onPress={() => setAsk('cancel')}>{t('Cancel booking')}</Button>}</View>}
    <Card style={{ gap: 2 }}><H>{t('Your visit')}</H><Info name={t(b.instant ? 'Ordered at' : 'When')}>{`${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}`}</Info>{!!(b.address || b.place) && <Info name={t('Address')}>{[b.address, b.place].filter(Boolean).join(', ')}</Info>}{!!b.contactName && <Info name={t('Booked for')}>{`${b.contactName}, ${phoneText(b.contactPhone)}`}</Info>}{!b.contactName && !!b.contactPhone && <Info name={t('Phone number')}>{phoneText(b.contactPhone)}</Info>}{!!b.quantity && !b.items?.length && <Info name={t('Quantity')} strong>{qty(b.quantity, b.unit, t)}</Info>}{!b.items?.length && b.details?.map((d) => <Info key={d.label} name={d.label}>{d.value}</Info>)}{!!b.customerNotes && <Info name={t('Your notes')}>{b.customerNotes}</Info>}</Card>
    <Items list={b.items} title="What we bring" prices />
    <Messages id={b.id} list={b.messages} closed={ended || b.status === 'completed'} who={ended ? undefined : first} />
    {b.issues.length > 0 && <Card style={{ gap: 10 }}><H>{t('Reported problems')}</H>{b.issues.map((x) => <View key={x.id} style={{ gap: 4 }}><View style={[row, { gap: 10 }]}><T style={{ flex: 1 }}>{x.subject}</T><Status value={x.status} /></View>{!!x.resolution && <T s="small" color={C.soft}>{x.resolution}</T>}</View>)}</Card>}
    <View style={[row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>{c?.supportPhone && text(t('Call us'), () => void Linking.openURL(`tel:${c.supportPhone}`), Phone)}{text(t('Report a problem'), () => setAsk('problem'), undefined, true)}{(b.items && b.items.length > 1 ? b.items.some((x) => x.published) : b.service.published) && text(t(b.items?.length ? 'Order again' : 'Book again'), () => { const g = b.items?.length ? basket.again(b.items) : undefined; if (g) nav.navigate('Basket', { group: g }); else nav.navigate('Book', { slug: b.service.slug }); })}</View>
    <Confirm art={Receipt} open={ask === 'cancel' && b.canCancel} onClose={() => setAsk(null)} title={t('Cancel this booking?')} body={b.cancelFee > 0 ? t(b.instant ? 'Somebody has already taken your order, so a cancellation fee of {fee} applies.' : 'It is close to the visit, so a late cancellation fee of {fee} applies.', { fee: inr(b.cancelFee) }) : t('There is no fee for cancelling now.')} reason="Why are you cancelling?" yes={t('Cancel booking')} no={t('Keep booking')} danger busy={cancel.isPending} onYes={(r) => cancel.mutate(r)} />
    {ask === 'move' && b.canReschedule && <Move b={b} close={() => setAsk(null)} />}{ask === 'problem' && <Problem id={id} close={() => setAsk(null)} />}
  </Screen>;
}
/** Opens in the phone's browser, which can also save it as a PDF. */
const billUrl = (token: string) => `${origin}/bill/${token}`;
/** The times that suit all of the order. */
function useSlugs(b: BookingDetail) {
  const slugs = b.items?.map((x) => x.slug).join(',') ?? '', many = (b.items?.length ?? 0) > 1, one = useGet<Service>(`/public/services/${b.service.slug}`, {}, { on: !many }), all = useGet<InBasket>('/public/basket', { slugs }, { on: many });
  return many ? { ...all, data: all.data && { slug: slugs, rules: all.data.rules, availability: all.data.availability } } : one;
}
function Move({ b, close }: { b: BookingDetail; close: () => void }) {
  const t = useT(), [day, setDay] = useState(''), [time, setTime] = useState(''), { data: s, error, refetch } = useSlugs(b), save = useAction(() => api.post(`/customer/bookings/${b.id}/reschedule`, { scheduledDate: day, startTime: time }), { success: b.delivery ? 'Time changed' : 'Visit moved', done: close });
  return <Sheet art={CalendarDays} open onClose={close} title={t('Change time')} footer={<Button disabled={!time} busy={save.isPending} onPress={() => save.mutate()}>{t(b.delivery ? 'Change time' : 'Move visit')}</Button>}><View style={{ gap: 16 }}><T color={C.soft}>{t('Now: {when}', { when: `${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}` })}</T>{error && !s ? <Failed error={error} retry={refetch} /> : !s ? <Loading rows={2} /> : <When s={s} booking={b.id} day={day} time={time} onChange={(d, x) => { setDay(d); setTime(x); }} />}</View></Sheet>;
}
function Review({ b }: { b: BookingDetail }) {
  const t = useT(), [rating, setRating] = useState(0), [comment, setComment] = useState(''), save = useAction(() => api.post(`/customer/bookings/${b.id}/review`, { rating, comment: comment.trim() }), { success: 'Thank you for your review' });
  if (b.review) return <Card style={{ gap: 8 }}><H>{t('Your review')}</H><Stars value={b.review.rating} size={20} />{!!b.review.comment && <T>{b.review.comment}</T>}{!!b.review.adminResponse && <Notice tone="gray">{b.review.adminResponse}</Notice>}</Card>;
  return <Card style={{ gap: 14 }}><H>{t('How did it go?')}</H><Stars value={rating} size={36} onChange={setRating} />{rating > 0 && <><Input name="Anything to add? (optional)" lines={3} maxLength={2000} value={comment} onChangeText={setComment} /><Button busy={save.isPending} onPress={() => save.mutate()}>{t('Send review')}</Button></>}</Card>;
}
