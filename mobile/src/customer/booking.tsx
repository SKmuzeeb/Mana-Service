import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Share, View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dateTime, inr, phoneText, qty, weekdayDate } from '../lib/format';
import { useAction, useConfig, useGet } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import { origin } from '../lib/phone';
import type { BookingDetail, InBasket, Service } from '../lib/types';
import { Breakdown } from '../shared/bill';
import { Messages } from '../shared/messages';
import { useGo, type Pages } from '../shared/nav';
import { Receipt, CalendarDays, BellRing, Chat, MapPin, Phone, SearchX, ShieldCheck, User, Wrench, type Icon } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Dot, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Pill, Screen, Sheet, Stars, Status, T } from '../ui/kit';
import { CodeCard } from '../ui/code';
import { C, row } from '../ui/theme';
import { Items } from '../shared/items';
import { useWeb } from '../shared/web';
import { WorkPhotos } from '../shared/work';
import { Fact, Trail, Warm, WarmCard } from '../ui/warm';
import { basket } from './basket';
import { SAYS, State, stepOf } from './bits';
import { useWaiting } from './mix';
import { Problem } from './tickets';
import { LiveMap } from './live';
import { OFTEN } from './repeats';
import { When } from './when';
import { Tap } from '../ui/motion';

const STEPS: [string, string][] = [['requested', 'Request sent'], ['confirmed', 'Confirmed'], ['provider_assigned', 'Someone accepted'], ['in_progress', 'Work started'], ['completed', 'Finished']];
/** Rings spread out from the bell while phones are ringing. */
function Ringing() {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1600, useNativeDriver: true })); a.start(); return () => a.stop(); }, [at]);
  return <View style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={{ position: 'absolute', width: 42, height: 42, borderRadius: 21, backgroundColor: C.mango, opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }} /><View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.mango, alignItems: 'center', justifyContent: 'center' }}><BellRing size={22} color={C.mangoInk} /></View></View>;
}
export function BookingPage() {
  const { id, fresh } = useRoute<RouteProp<Pages, 'Booking'>>().params, say = useT(), held = useWaiting(), nav = useGo(), web = useWeb(), c = useConfig(), [ask, setAsk] = useState<'cancel' | 'move' | 'problem' | null>(null), [every, setEvery] = useState(5000);
  const { data: b, error, refetch } = useGet<BookingDetail>(`/customer/bookings/${id}`, {}, { every });
  const t = spoken(say, 'customer', b?.delivery);
  useEffect(() => { setEvery(['requested', 'pending_confirmation', 'confirmed'].includes(b?.status ?? '') ? 5000 : b?.status === 'in_progress' ? 8000 : 20_000); }, [b?.status]);
  const cancel = useAction((reason: string) => api.post(`/customer/bookings/${id}/cancel`, { reason }), { success: b?.delivery ? 'Order cancelled' : 'Booking cancelled', done: () => setAsk(null) });
  if (error && !b) return <Screen head={<Head title={t('Booking')} />}>{error instanceof ApiError && error.status === 404 ? <Empty icon={SearchX} title={t('We could not find this booking')} action={t('My bookings')} onPress={() => nav.navigate('Tabs', { screen: 'Bookings' })}>{t('It may belong to a different account.')}</Empty> : <Failed error={error} retry={refetch} />}</Screen>;
  if (!b) return <Screen head={<Head title={t('Booking')} />}><Loading rows={3} height={160} /></Screen>;
  const ended = ['cancelled', 'rejected'].includes(b.status), at = stepOf(b.status), waiting = !b.provider && !ended && !b.advanceWaiting, when = (s: string) => b.history.findLast((h) => h.to === s && h.event !== 'rescheduled')?.at, left = (b.total ?? 0) - b.paid;
  const shop = b.stallAnswer === 'waiting' && ['requested', 'pending_confirmation', 'confirmed'].includes(b.status);
  const live = b.calling || shop || ['provider_assigned', 'in_progress'].includes(b.status), first = b.provider?.name.split(' ')[0], text = (label: string, on: () => void, I?: Icon, soft?: boolean) => <Tap accessibilityRole="button" hitSlop={10} onPress={on} style={[row, { gap: 5, minHeight: 40 }]}>{I && <I size={18} color={C.sage} />}<T s="small" w="semi" color={soft ? C.soft : C.sage}>{label}</T></Tap>;
  const ringing = !b.advanceWaiting && b.status !== 'provider_assigned' && (b.calling || shop), taken = b.status === 'provider_assigned' && b.provider;
  const says = b.advanceWaiting ? t('Pay {amount} to book', { amount: inr(b.payNow || b.advance) }) : taken ? t(b.onWayAt ? '{name} is on the way' : b.needsCodes ? 'Hurray! {name} accepted your booking' : '{name} will do this job.', { name: b.provider!.name }) : ringing ? t(shop ? 'Waiting for the shop to accept' : 'Calling people near you') : waiting ? t(fresh ? 'Your request is in.' : 'Request sent') : t(SAYS[b.status] ?? b.status, { name: b.provider?.name ?? t('Our professional') });
  const more = b.advanceWaiting ? `${t('Then we call the people near you at once.')} ${t('If it is not paid within 30 minutes, this booking is removed.')}` : taken ? '' : ringing ? t(shop ? 'Then we call a delivery person at once. You can close this page.' : 'We tell you as soon as someone accepts. You can close this page.') : waiting ? t('Our office has your request and is finding the right person for you. We tell you as soon as they are chosen.') : [b.cancelReason, ended && b.cancellationFee > 0 && t('Late cancellation fee: {fee}', { fee: inr(b.cancellationFee) })].filter(Boolean).join('. ');
  return <Screen head={<Head title={b.serviceName} sub={`#${b.code}`} right={live ? <Pill>{t('Live')}</Pill> : undefined} />} refresh={refetch} footer={b.payNow > 0 || b.due > 0 && b.wallet > 0 ? <Button kind="book" next onPress={() => nav.navigate('Pay', { id })}>{t(b.advanceWaiting ? 'Pay {amount} and book' : 'Pay {amount} now', { amount: inr(b.due) })}</Button> : undefined}>
    <View accessibilityLiveRegion="polite"><WarmCard top={<Warm high={206} src={b.service.thumbnailUrl} icon={b.service.icon} tags={<State b={b} />} price={b.price != null ? inr(b.total) : undefined} over={b.instant && !ended && b.status !== 'completed' ? t('It is coming to you right away.') : `${weekdayDate(b.scheduledDate)} • ${clock(b.startTime)} – ${clock(b.endTime)}`} title={says} />}>{(!!more || ringing) && <View style={[row, { gap: 12 }]}>{ringing && <Ringing />}<T color={ended ? C.badInk : C.soft} style={{ flex: 1 }}>{more}</T></View>}</WarmCard></View>
    {(b.status === 'provider_assigned' && !!b.onWayAt || b.status === 'in_progress' && b.instant) && <LiveMap id={id} />}
    {!!b.startCode && !!b.contactName && <Notice tone="amber">{t('Send this code to {name}, who will meet the person at the door.', { name: b.contactName })}</Notice>}
    {!!b.startCode && <CodeCard title={t('Your start code')} code={b.startCode}>{t('When {name} is at your door, tell them this code. The work can start only with it.', { name: first ?? t('Our professional') })}</CodeCard>}
    {!!b.finishCode && <CodeCard title={t('Your finish code')} code={b.finishCode}>{t('Paid. When the work is done and you are happy, tell {name} this code. Not before.', { name: first ?? t('Our professional') })}</CodeCard>}
    {b.status === 'in_progress' && b.needsCodes && !b.finishCode && b.payNow > 0 && <Card style={{ gap: 10, borderColor: '#F2DFBF', backgroundColor: C.sandLight }}><H>{t('Pay now, get your code')}</H><T color={C.soft}>{t('After you pay {amount}, a 4-digit code appears here and in your notifications. Give it to {name} only when you are happy with the work.', { amount: inr(b.payNow), name: first ?? t('Our professional') })}</T></Card>}
    {b.status !== 'in_progress' && !ended && b.status !== 'completed' && !b.advanceWaiting && b.price != null && left > 0 && <T s="small" color={C.soft} center>{t('You pay the rest after the work has started.')}</T>}
    {fresh && held[0] && <Notice tone="amber" title={t('Your basket still has {name}', { name: held.map((x) => x.name).join(', ') })}>{t('It was on hold. Order it when you are ready.')}</Notice>}
    {fresh && held[0] && <Button small kind="gold" onPress={() => nav.navigate('Basket', { group: held[0]!.id })}>{t('See basket')}</Button>}
    {b.provider && !ended && <Card style={[row, { gap: 14 }]}><Avatar name={b.provider.name} src={b.provider.photoUrl} size={60} /><View style={{ flex: 1 }}><T s="lead">{b.provider.name}</T><T s="small" color={C.soft}>{[b.provider.ratingAvg > 0 && `${Number(b.provider.ratingAvg).toFixed(1)} ★ (${b.provider.ratingCount})`, t(b.status === 'completed' ? 'Work done by' : 'Coming to you')].filter(Boolean).join(' • ')}</T></View>{b.provider.phone && <IconButton icon={Phone} size={50} bg={C.mango} color={C.mangoInk} label={`${t('Call')} ${b.provider.name}`} onPress={() => void Linking.openURL(`tel:+91${b.provider!.phone}`)} />}</Card>}
    <WorkPhotos list={b.photos} />
    {b.status === 'completed' && <Review b={b} />}
    <Redo b={b} />
    {!ended && <Card style={{ gap: 14 }}><H>{t(b.delivery ? 'Progress' : 'How your visit goes')}</H><Trail at={b.advanceWaiting ? 0 : b.status === 'completed' ? STEPS.length : at} steps={STEPS.map(([k, name], n) => ({ name: t(name), when: n <= at && !b.advanceWaiting && when(k) ? dateTime(when(k)) : undefined }))} /></Card>}
    <Card style={{ gap: 2 }}><H>{t('Bill')}</H>{b.price == null ? <T color={C.soft}>{t('We send you a price after seeing the details.')}</T> : <><Breakdown b={b} first={b.instant ? <Info name={t('Price')}>{inr(b.price)}</Info> : undefined} /><Info name={t('Total')}>{inr(b.total)}</Info>{b.paid > 0 && <Info bronze name={t(left > 0 ? 'Advance paid' : 'Paid')}>{`−${inr(b.paid)}`}</Info>}{!ended && <><Line style={{ marginVertical: 4 }} /><Info name={t('Left to pay')} strong>{inr(Math.max(0, left))}</Info></>}</>}{!!b.bill && <View style={{ gap: 8, marginTop: 10 }}><T s="small" color={C.soft}>{t('Bill number: {number}', { number: b.bill.number })}</T><View style={{ flexDirection: 'row', gap: 8 }}><Button small style={{ flex: 1 }} onPress={() => web(t('Bill'), billUrl(b.bill!.token), true)}>{t('See your bill')}</Button><Button small kind="line" style={{ flex: 1 }} onPress={() => void Share.share({ message: `${t('Bill')} ${b.bill!.number}: ${billUrl(b.bill!.token)}` })}>{t('Share')}</Button></View></View>}</Card>
    {(b.canReschedule && b.service.published || b.canCancel) && <View style={{ flexDirection: 'row', gap: 8 }}>{b.canReschedule && b.service.published && <Button small kind="line" style={{ flex: 1 }} onPress={() => setAsk('move')}>{t('Change time')}</Button>}{b.canCancel && <Button small kind="bad" style={{ flex: 1 }} onPress={() => setAsk('cancel')}>{t('Cancel booking')}</Button>}</View>}
    {!!b.repeats && <Card onPress={() => nav.navigate('Repeats')} style={[row, { gap: 14 }]}><Dot icon={CalendarDays} /><View style={{ flex: 1 }}><T s="lead">{t(OFTEN[b.repeats])}</T><T s="small" color={C.soft}>{t('This visit comes again by itself. Tap to skip, pause or stop.')}</T></View></Card>}
    <Card style={{ gap: 2 }}><View style={{ marginBottom: 4 }}><H>{t('Your visit')}</H></View><Fact icon={CalendarDays} name={t(b.instant ? 'Ordered at' : 'When')}>{`${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}`}</Fact>{!!(b.address || b.place) && <Fact icon={MapPin} name={t('Address')}>{[b.address, b.place].filter(Boolean).join(', ')}</Fact>}{!!b.contactName && <Fact icon={User} name={t('Booked for')}>{`${b.contactName}, ${phoneText(b.contactPhone)}`}</Fact>}{!b.contactName && !!b.contactPhone && <Fact icon={Phone} name={t('Phone number')}>{phoneText(b.contactPhone)}</Fact>}{!!b.quantity && !b.items?.length && <Info name={t('Quantity')} strong>{qty(b.quantity, b.unit, t)}</Info>}{!b.items?.length && b.details?.map((d) => <Info key={d.label} name={d.label}>{d.value}</Info>)}{!!b.customerNotes && <Fact icon={Chat} name={t('Your notes')}>{b.customerNotes}</Fact>}</Card>
    <Items list={b.items} title="What we bring" prices />
    <Messages id={b.id} list={b.messages} closed={ended || b.status === 'completed'} who={ended ? undefined : first} />
    {b.issues.length > 0 && <Card style={{ gap: 10 }}><H>{t('Reported problems')}</H>{b.issues.map((x) => <View key={x.id} style={{ gap: 4 }}><View style={[row, { gap: 10 }]}><T style={{ flex: 1 }}>{x.subject}</T><Status value={x.status} /></View>{!!x.resolution && <T s="small" color={C.soft}>{x.resolution}</T>}</View>)}</Card>}
    <View style={[row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>{c?.supportPhone && text(t('Call us'), () => void Linking.openURL(`tel:${c.supportPhone}`), Phone)}{text(t('Report a problem'), () => setAsk('problem'), undefined, true)}{(b.items && b.items.length > 1 ? b.items.some((x) => x.published) : b.service.published) && text(t(b.items?.length ? 'Order again' : 'Book again'), () => { const g = b.items?.length ? basket.again(b.items) : undefined; if (g) nav.navigate('Basket', { group: g }); else nav.navigate('Book', { slug: b.service.slug }); })}</View>
    <Confirm art={Receipt} open={ask === 'cancel'} onClose={() => setAsk(null)} title={t('Cancel this booking?')} body={b.cancelFee > 0 ? t(b.instant ? 'Somebody has already taken your order, so a cancellation fee of {fee} applies.' : 'It is close to the visit, so a late cancellation fee of {fee} applies.', { fee: inr(b.cancelFee) }) : t('There is no fee for cancelling now.')} reason="Why are you cancelling?" yes={t('Cancel booking')} no={t('Keep booking')} danger busy={cancel.isPending} onYes={(r) => cancel.mutate(r)} />
    {ask === 'move' && <Move b={b} close={() => setAsk(null)} />}{ask === 'problem' && <Problem id={id} close={() => setAsk(null)} />}
  </Screen>;
}
/** Opens inside the app, where it can also be saved as a PDF. */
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
/** Work that was not good is done again for free, if they tell us in time. */
function Redo({ b }: { b: BookingDetail }) {
  const t = useT(), [open, setOpen] = useState(false), [why, setWhy] = useState(''), [tried, setTried] = useState(false), save = useAction(() => api.post(`/customer/bookings/${b.id}/redo`, { reason: why.trim() }), { success: 'We got it. Our office will call you to fix a time.', done: () => setOpen(false) });
  if (!b.redoUntil && !b.redoAsked) return null;
  return <Card style={{ gap: 12 }}><View style={{ flexDirection: 'row', gap: 12 }}><Dot icon={ShieldCheck} /><View style={{ flex: 1, gap: 2 }}><T s="lead">{t(b.redoAsked ? 'Free redo asked' : 'Not happy with the work?')}</T><T s="small" color={C.soft}>{b.redoAsked ? t('Our office will call you to fix a time. You pay nothing for it.') : t('We come back and do it again for free. Tell us by {date}.', { date: weekdayDate(b.redoUntil!) })}</T></View></View>
    {!b.redoAsked && <Button small kind="line" onPress={() => setOpen(true)}>{t('Ask for a free redo')}</Button>}
    <Sheet art={Wrench} open={open} onClose={() => setOpen(false)} title={t('Ask for a free redo')} footer={<Button busy={save.isPending} onPress={() => { setTried(true); if (why.trim()) save.mutate(); }}>{t('Send')}</Button>}><View style={{ gap: 16 }}><T color={C.soft} center>{t('Tell us what is not good. Our office calls you to fix a time. You pay nothing for it.')}</T><Input name="What was not good?" need lines={4} maxLength={1000} value={why} onChangeText={setWhy} error={tried && !why.trim() ? 'This is required' : undefined} /></View></Sheet></Card>;
}
function Review({ b }: { b: BookingDetail }) {
  const t = useT(), [rating, setRating] = useState(0), [comment, setComment] = useState(''), save = useAction(() => api.post(`/customer/bookings/${b.id}/review`, { rating, comment: comment.trim() }), { success: 'Thank you for your review' });
  if (b.review) return <Card style={{ gap: 8 }}><H>{t('Your review')}</H><Stars value={b.review.rating} size={20} />{!!b.review.comment && <T>{b.review.comment}</T>}{!!b.review.adminResponse && <Notice tone="gray">{b.review.adminResponse}</Notice>}</Card>;
  return <Card style={{ gap: 14 }}><H>{t('How did it go?')}</H><Stars value={rating} size={36} onChange={setRating} />{rating > 0 && <><Input name="Anything to add? (optional)" lines={3} maxLength={2000} value={comment} onChangeText={setComment} /><Button busy={save.isPending} onPress={() => save.mutate()}>{t('Send review')}</Button></>}</Card>;
}
