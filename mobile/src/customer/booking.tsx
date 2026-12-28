import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Pressable, View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dateTime, inr, weekdayDate } from '../lib/format';
import { useAction, useConfig, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { BookingDetail, Service } from '../lib/types';
import { Messages } from '../shared/messages';
import { useGo, type Pages } from '../shared/nav';
import { BellRing, CircleCheck, CircleEmpty, PartyPopper, Phone, SearchX, ShieldCheck, type Icon } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Pill, Screen, Sheet, Stars, Status, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { Problem } from './tickets';
import { When } from './when';

const SAYS: Record<string, string> = { requested: 'We have your request and will confirm it soon.', pending_confirmation: 'We are checking the details and will confirm soon.', confirmed: 'Your visit is confirmed. We are choosing the right person for it.', provider_assigned: '{name} will do this job.', in_progress: 'The work is under way.', completed: 'This job is finished.', cancelled: 'This booking was cancelled.', rejected: 'We could not take this booking.' };
const STEPS: [string, string][] = [['requested', 'Request sent'], ['confirmed', 'Confirmed'], ['provider_assigned', 'Someone accepted'], ['in_progress', 'Work started'], ['completed', 'Finished']];
/** Rings spread out from the bell while phones are ringing. */
function Calling() {
  const t = useT(), at = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1600, useNativeDriver: true })); a.start(); return () => a.stop(); }, [at]);
  return <View accessibilityLiveRegion="polite" style={[row, { backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 14 }]}><View style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={{ position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }), transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }] }} /><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><BellRing size={22} color={C.goldInk} /></View></View><View style={{ flex: 1, gap: 2 }}><T s="title" w="bold" color={C.white}>{t('Calling people near you')}</T><T color={C.onNavy}>{t('We tell you as soon as someone accepts. You can close this page.')}</T></View></View>;
}
export function BookingPage() {
  const { id, fresh } = useRoute<RouteProp<Pages, 'Booking'>>().params, t = useT(), nav = useGo(), c = useConfig(), [ask, setAsk] = useState<'cancel' | 'move' | 'problem' | null>(null), [every, setEvery] = useState(5000);
  const { data: b, error, refetch } = useGet<BookingDetail>(`/customer/bookings/${id}`, {}, { every });
  useEffect(() => { setEvery(['requested', 'pending_confirmation', 'confirmed'].includes(b?.status ?? '') ? 5000 : b?.status === 'in_progress' ? 8000 : 20_000); }, [b?.status]);
  const cancel = useAction((reason: string) => api.post(`/customer/bookings/${id}/cancel`, { reason }), { success: 'Booking cancelled', done: () => setAsk(null) });
  if (error && !b) return <Screen head={<Head title={t('Booking')} />}>{error instanceof ApiError && error.status === 404 ? <Empty icon={SearchX} title={t('We could not find this booking')} action={t('My bookings')} onPress={() => nav.navigate('Tabs', { screen: 'Bookings' })}>{t('It may belong to a different account.')}</Empty> : <Failed error={error} retry={refetch} />}</Screen>;
  if (!b) return <Screen head={<Head title={t('Booking')} />}><Loading rows={3} height={160} /></Screen>;
  const ended = ['cancelled', 'rejected'].includes(b.status), at = STEPS.findIndex(([s]) => s === (b.status === 'pending_confirmation' ? 'requested' : b.status)), waiting = !b.provider && !ended && !b.advanceWaiting, when = (s: string) => b.history.findLast((h) => h.to === s && h.event !== 'rescheduled')?.at, left = (b.total ?? 0) - b.paid;
  const live = b.calling || ['provider_assigned', 'in_progress'].includes(b.status), first = b.provider?.name.split(' ')[0], text = (label: string, on: () => void, I?: Icon, soft?: boolean) => <Pressable accessibilityRole="button" hitSlop={10} onPress={on} style={[row, { gap: 5, minHeight: 40 }]}>{I && <I size={18} color={C.navy} />}<T s="small" w="semi" color={soft ? C.soft : C.navy}>{label}</T></Pressable>;
  return <Screen head={<Head title={b.serviceName} sub={`#${b.code}`} mono right={live ? <Pill>{t('Live')}</Pill> : undefined} />} refresh={refetch} footer={b.payNow > 0 ? <Button next onPress={() => nav.navigate('Pay', { id })}>{t(b.advanceWaiting ? 'Pay {amount} and book' : 'Pay {amount} now', { amount: inr(b.payNow) })}</Button> : undefined}>
    {b.advanceWaiting ? <Notice tone="amber" title={t('Pay {amount} to book', { amount: inr(b.payNow || b.advance) })}>{`${t('Then we call the people near you at once.')} ${t('If it is not paid within 30 minutes, this booking is removed.')}`}</Notice>
      : b.status === 'provider_assigned' && b.provider ? <View accessibilityLiveRegion="polite" style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 4 }}><View style={[row, { gap: 8 }]}><PartyPopper size={24} color={C.gold} /><T s="title" w="bold" color={C.white} style={{ flex: 1 }}>{t('Hurray! {name} accepted your booking', { name: b.provider.name })}</T></View><T color={C.onNavy}>{weekdayDate(b.scheduledDate)} • {clock(b.startTime)} – {clock(b.endTime)}</T></View>
      : b.calling ? <Calling /> : waiting ? <Notice tone="blue" icon={CircleCheck} title={t(fresh ? 'Your request is in.' : 'Request sent')}>{t('Nobody has accepted yet. Our office has your request and will find someone for you.')}</Notice>
      : <Notice tone={ended ? 'red' : 'blue'} title={t(SAYS[b.status] ?? b.status, { name: b.provider?.name ?? t('Our professional') })}>{[b.cancelReason, ended && b.cancellationFee > 0 && t('Late cancellation fee: {fee}', { fee: inr(b.cancellationFee) })].filter(Boolean).join('. ') || undefined}</Notice>}
    {!!b.finishCode && <FinishCode code={b.finishCode} name={first} />}
    {b.status === 'in_progress' && !b.finishCode && b.payNow > 0 && <Card style={{ gap: 10, borderColor: '#EADBCA', backgroundColor: C.sandLight }}><H>{t('Pay now, get your code')}</H><T color={C.soft}>{t('After you pay {amount}, a 4-digit code appears here and in your notifications. Give it to {name} only when you are happy with the work.', { amount: inr(b.payNow), name: first ?? t('Our professional') })}</T></Card>}
    {b.status !== 'in_progress' && !ended && b.status !== 'completed' && !b.advanceWaiting && b.price != null && left > 0 && <T s="small" color={C.soft} center>{t('You pay the rest after the work has started.')}</T>}
    {b.provider && !ended && <Card style={[row, { gap: 16 }]}><Avatar name={b.provider.name} src={b.provider.photoUrl} /><View style={{ flex: 1 }}><T s="lead" w="semi">{b.provider.name}</T><T s="small" color={C.soft}>{[b.provider.ratingAvg > 0 && `${Number(b.provider.ratingAvg).toFixed(1)} ★ (${b.provider.ratingCount})`, t(b.status === 'completed' ? 'Work done by' : 'Coming to you')].filter(Boolean).join(' • ')}</T></View>{b.provider.phone && <IconButton icon={Phone} bg={C.navy} color={C.white} label={`${t('Call')} ${b.provider.name}`} onPress={() => void Linking.openURL(`tel:+91${b.provider!.phone}`)} />}</Card>}
    {b.status === 'completed' && <Review b={b} />}
    {!ended && <Card style={{ gap: 8 }}><H>{t('Progress')}</H>{STEPS.map(([s, name], n) => { const done = n <= at && !b.advanceWaiting, I = done ? CircleCheck : CircleEmpty; return <View key={s} style={[row, { gap: 8 }]}><I size={20} color={done ? C.navy : C.soft} /><T s={done ? 'small' : 'body'} w={done ? 'semi' : 'regular'} color={done ? C.navy : C.soft} style={{ flex: 1 }}>{t(name)}</T>{done && !!when(s) && <T s="small" color={C.faint}>{dateTime(when(s))}</T>}</View>; })}</Card>}
    <Card style={{ gap: 2 }}><H>{t('Bill')}</H>{b.price == null ? <T color={C.soft}>{t('We send you a price after seeing the details.')}</T> : <>{b.discount > 0 && <><Info name={t('Price')}>{inr(b.price)}</Info><Info bronze name={t('Discount')}>{`−${inr(b.discount)}`}</Info></>}<Info name={t('Total')}>{inr(b.total)}</Info>{b.paid > 0 && <Info bronze name={t(left > 0 ? 'Advance paid' : 'Paid')}>{`−${inr(b.paid)}`}</Info>}{!ended && <><Line style={{ marginVertical: 4 }} /><Info name={t('Left to pay')} strong>{inr(Math.max(0, left))}</Info></>}</>}</Card>
    {(b.canReschedule && b.service.published || b.canCancel) && <View style={{ flexDirection: 'row', gap: 8 }}>{b.canReschedule && b.service.published && <Button small kind="line" style={{ flex: 1 }} onPress={() => setAsk('move')}>{t('Change time')}</Button>}{b.canCancel && <Button small kind="bad" style={{ flex: 1 }} onPress={() => setAsk('cancel')}>{t('Cancel booking')}</Button>}</View>}
    <Card style={{ gap: 2 }}><H>{t('Your visit')}</H><Info name={t('When')}>{`${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}`}</Info>{!!(b.address || b.place) && <Info name={t('Address')}>{[b.address, b.place].filter(Boolean).join(', ')}</Info>}{!!b.customerNotes && <Info name={t('Your notes')}>{b.customerNotes}</Info>}</Card>
    <Messages id={b.id} list={b.messages} who={ended ? undefined : first} />
    {b.issues.length > 0 && <Card style={{ gap: 10 }}><H>{t('Reported problems')}</H>{b.issues.map((x) => <View key={x.id} style={{ gap: 4 }}><View style={[row, { gap: 10 }]}><T style={{ flex: 1 }}>{x.subject}</T><Status value={x.status} /></View>{!!x.resolution && <T s="small" color={C.soft}>{x.resolution}</T>}</View>)}</Card>}
    <View style={[row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>{c?.supportPhone && text(t('Call us'), () => void Linking.openURL(`tel:${c.supportPhone}`), Phone)}{text(t('Report a problem'), () => setAsk('problem'), undefined, true)}{b.service.published && text(t('Book again'), () => nav.navigate('Book', { slug: b.service.slug }))}</View>
    <Confirm open={ask === 'cancel'} onClose={() => setAsk(null)} title={t('Cancel this booking?')} body={b.cancelFee > 0 ? t('It is close to the visit, so a late cancellation fee of {fee} applies.', { fee: inr(b.cancelFee) }) : t('There is no fee for cancelling now.')} reason="Why are you cancelling?" yes={t('Cancel booking')} no={t('Keep booking')} danger busy={cancel.isPending} onYes={(r) => cancel.mutate(r)} />
    {ask === 'move' && <Move b={b} close={() => setAsk(null)} />}{ask === 'problem' && <Problem id={id} close={() => setAsk(null)} />}
  </Screen>;
}
/** The code that closes the job. It comes only after paying. */
function FinishCode({ code, name }: { code: string; name?: string }) {
  const t = useT();
  return <View accessible accessibilityLabel={`${t('Your finish code')}: ${code.split('').join(' ')}`} style={{ backgroundColor: C.navy, borderRadius: R.l, padding: 20, gap: 14, borderWidth: 1, borderColor: C.goldBright }}><View style={[row, { gap: 8 }]}><ShieldCheck size={22} color={C.goldBright} /><T s="lead" w="semi" color={C.gold}>{t('Your finish code')}</T></View>
    <View style={{ flexDirection: 'row', gap: 10 }}>{code.split('').map((x, n) => <View key={n} style={{ flex: 1, height: 64, borderRadius: R.m, backgroundColor: C.glass, borderWidth: 1, borderColor: 'rgba(230,189,118,0.5)', alignItems: 'center', justifyContent: 'center' }}><T mono color={C.white} style={{ fontSize: 30, lineHeight: 38 }}>{x}</T></View>)}</View>
    <T color={C.onNavy}>{t('Paid. When the work is done and you are happy, tell {name} this code. Not before.', { name: name ?? t('Our professional') })}</T></View>;
}
function Move({ b, close }: { b: BookingDetail; close: () => void }) {
  const t = useT(), [day, setDay] = useState(''), [time, setTime] = useState(''), { data: s, error, refetch } = useGet<Service>(`/public/services/${b.service.slug}`), save = useAction(() => api.post(`/customer/bookings/${b.id}/reschedule`, { scheduledDate: day, startTime: time }), { success: 'Visit moved', done: close });
  return <Sheet open onClose={close} title={t('Change time')} footer={<Button disabled={!time} busy={save.isPending} onPress={() => save.mutate()}>{t('Move visit')}</Button>}><View style={{ gap: 16 }}><T color={C.soft}>{t('Now: {when}', { when: `${weekdayDate(b.scheduledDate)}, ${clock(b.startTime)}` })}</T>{error && !s ? <Failed error={error} retry={refetch} /> : !s ? <Loading rows={2} /> : <When s={s} day={day} time={time} onChange={(d, x) => { setDay(d); setTime(x); }} />}</View></Sheet>;
}
function Review({ b }: { b: BookingDetail }) {
  const t = useT(), [rating, setRating] = useState(0), [comment, setComment] = useState(''), save = useAction(() => api.post(`/customer/bookings/${b.id}/review`, { rating, comment: comment.trim() }), { success: 'Thank you for your review' });
  if (b.review) return <Card style={{ gap: 8 }}><H>{t('Your review')}</H><Stars value={b.review.rating} size={20} />{!!b.review.comment && <T>{b.review.comment}</T>}{!!b.review.adminResponse && <Notice tone="gray">{b.review.adminResponse}</Notice>}</Card>;
  return <Card style={{ gap: 14 }}><H>{t('How did it go?')}</H><Stars value={rating} size={36} onChange={setRating} />{rating > 0 && <><Input name="Anything to add? (optional)" lines={3} maxLength={2000} value={comment} onChangeText={setComment} /><Button busy={save.isPending} onPress={() => save.mutate()}>{t('Send review')}</Button></>}</Card>;
}
