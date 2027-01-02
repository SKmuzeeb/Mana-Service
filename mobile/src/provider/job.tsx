import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dateTime, dayName, inr, phoneText, qty, today, weekdayDate } from '../lib/format';
import { useAction, useGet } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import { locate } from '../lib/phone';
import { orderMessage } from '../lib/shop';
import type { JobDetail } from '../lib/types';
import { Breakdown } from '../shared/bill';
import { Messages } from '../shared/messages';
import { useGo, type Pages } from '../shared/nav';
import { Wrench, Password, PartyPopper, IndianRupee, CircleAlert, Chat, CircleCheck, MapPin, Payments, Phone, SearchX } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Photo, Screen, Sheet, Stars, Status, T } from '../ui/kit';
import { C, row, SIZE } from '../ui/theme';
import { JobStatus, useProvider } from './bits';
import { Items } from '../shared/items';
import { Report } from './report';
import { WorkPhotos } from '../shared/work';
import { Trail, Warm, WarmCard } from '../ui/warm';

export function JobPage() {
  const { id } = useRoute<RouteProp<Pages, 'Job'>>().params, say = useT(), nav = useGo(), { me } = useProvider(), [code, setCode] = useState(''), [wrong, setWrong] = useState(''), [ask, setAsk] = useState<'start' | 'code' | 'done' | 'over' | 'back' | 'cash' | null>(null), { data: j, error, refetch } = useGet<JobDetail>(`/provider/bookings/${id}`, {}, { every: 8000 }), close = () => setAsk(null);
  const start = useAction((c: string | undefined) => api.post(`/provider/bookings/${id}/start`, c ? { code: c } : {}), { success: 'Job started', done: close, failed: (e) => { if (ask !== 'code') return false; setWrong(e.fields.code ?? e.message); return true; } }), leave = useAction(() => api.post(`/provider/bookings/${id}/on-way`), { success: 'We told the customer that you are coming' }), finish = useAction(() => api.post(`/provider/bookings/${id}/complete`, { code }), { success: 'Job done. Thank you.', done: close, failed: (e) => { if (ask !== 'done') return false; setWrong(e.fields.code ?? e.message); return true; } }), decline = useAction((reason: string) => api.post(`/provider/bookings/${id}/decline`, { reason }), { success: 'Job given back to the office', done: () => { close(); nav.navigate('Tabs'); } });
  const cash = useAction((amount: number) => api.post(`/provider/bookings/${id}/cash`, { amount }), { success: 'Cash noted. The customer now has the finish code.', done: () => { close(); void refetch(); } });
  const t = spoken(say, 'provider', j?.delivery);
  if (error instanceof ApiError && error.status === 404) return <Screen head={<Head title={t('Job')} />}><Empty icon={SearchX} title={t('This job is not on your list')} action={t('Your jobs')} onPress={() => nav.navigate('Tabs')}>{t('Our office may have given it to someone else.')}</Empty></Screen>;
  if (!j) return <Screen head={<Head title={t('Job')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading rows={3} height={160} />}</Screen>;
  const todo = j.status === 'provider_assigned', busy = j.status === 'in_progress', open = todo || busy, can = !me || ['approved', 'active', 'inactive'].includes(me.status), where = [j.address, j.place].filter(Boolean).join(', '), at = (s: string) => j.history.findLast((h) => h.to === s && h.event === 'status_changed')?.at, left = Math.max(0, (j.total ?? 0) - j.paid);
  const begin = () => { if (!j.startNeedsCode) return start.mutate(undefined); setCode(''); setWrong(''); setAsk('code'); };
  return <Screen head={<Head title={j.serviceName} sub={`#${j.code}`} />} refresh={refetch} footer={!open || !can ? undefined : todo ? <Button kind="book" next busy={start.isPending} onPress={() => (j.instant || j.scheduledDate === today() ? begin() : setAsk('start'))}>{t('Work started')}</Button> : j.finishReady ? <Button kind="book" icon={CircleCheck} onPress={() => { setCode(''); setWrong(''); setAsk(j.finishNeedsCode ? 'done' : 'over'); }}>{t('Finish job')}</Button> : j.salaried && left > 0 ? <Button kind="gold" icon={Payments} onPress={() => setAsk('cash')}>{t('I got {amount} in cash', { amount: inr(left) })}</Button> : undefined}>
    <WarmCard top={<Warm high={196} src={j.service.thumbnailUrl} icon={j.service.icon} tags={<JobStatus value={j.status} delivery={j.delivery} />} price={j.providerEarning != null ? t('You earn {amount}', { amount: inr(j.providerEarning) }) : undefined} over={j.instant ? `${t('Ordered at')} ${clock(j.startTime)}` : dayName(j.scheduledDate, t) !== weekdayDate(j.scheduledDate) ? weekdayDate(j.scheduledDate) : undefined} title={j.instant && open ? t('Bring it now') : j.instant ? dayName(j.scheduledDate, t) : `${dayName(j.scheduledDate, t)}, ${clock(j.startTime)}`} sub={j.instant ? undefined : `${clock(j.startTime)} – ${clock(j.endTime)}`} />} />
    {can && j.canLeave && <Button kind="book" icon={MapPin} busy={leave.isPending} onPress={() => { void locate().catch(() => null); leave.mutate(); }}>{t('I am on the way')}</Button>}
    {todo && !!j.onWayAt && <Notice tone="blue" icon={CircleCheck} title={t('You are on the way')}>{t('The customer sees you on a map until the work starts. Keep this app open on the way.')}</Notice>}
    {open && <Steps j={j} />}
    {!j.delivery && <WorkPhotos list={j.photos} job={j.id} add={!can ? [] : todo && (!!j.onWayAt || j.scheduledDate <= today()) ? ['before'] : busy ? ['before', 'after'] : []} />}
    {j.review && <Card style={{ gap: 8 }}><H>{t('The customer rated you')}</H><Stars value={j.review.rating} size={20} />{!!j.review.comment && <T>{j.review.comment}</T>}</Card>}
    {open && j.price == null && <Notice tone="amber">{t('Our office must set the final price before the customer can pay. Send them a message below.')}</Notice>}
    {!!j.stall && <Collect j={j} />}
    <Items list={j.items} title="What to bring" />
    {!j.items?.length && (!!j.quantity || !!j.details?.length) && <Card style={{ gap: 2 }}><H>{t(j.quantity ? 'What to bring' : 'What the customer chose')}</H>{!!j.quantity && <Info name={j.serviceName} strong>{qty(j.quantity, j.unit, t)}</Info>}{j.details?.map((d) => <Info key={d.label} name={d.label}>{d.value}</Info>)}</Card>}
    <Card><View style={[row, { gap: 16 }]}><Avatar name={j.customer.name} /><View style={{ flex: 1 }}><T s="lead">{j.customer.name}</T>{open && !!j.customer.phone && <T w="semi" color={C.sage}>{phoneText(j.customer.phone)}</T>}<T s="small" color={C.soft}>{where || t('Customer')}</T>{!!j.customer.bookedBy && <T s="small" w="semi" color={C.bronze}>{t('Booked and paid by {name}', { name: j.customer.bookedBy })}</T>}</View>{open && j.customer.phone && <IconButton icon={Phone} size={50} bg={C.mango} color={C.mangoInk} label={`${t('Call')} ${j.customer.name}`} onPress={() => void Linking.openURL(`tel:+91${j.customer.phone}`)} />}</View>
      {open ? (!!j.address || j.latitude != null) && <Button small kind="line" icon={MapPin} style={{ marginTop: 14 }} onPress={() => void Linking.openURL(mapOf(j, where))}>{t('Open in Maps')}</Button> : <T s="small" color={C.faint} style={{ marginTop: 10 }}>{t('The address and phone number are hidden once a job is over.')}</T>}
      {!!j.customerNotes && <><Line /><T s="small" color={C.faint}>{t('What the customer told us')}</T><T style={{ marginTop: 3 }}>{j.customerNotes}</T></>}{!!j.cancelReason && <><Line /><T s="small" color={C.faint}>{t('Why it was cancelled')}</T><T style={{ marginTop: 3 }}>{j.cancelReason}</T></>}</Card>
    <Card><H>{t('Bill')}</H>{j.price == null ? <T color={C.soft}>{t('Not set yet')}</T> : <><Breakdown b={j} first={j.instant ? <Info name={t('Price')}>{inr(j.price)}</Info> : undefined} /><Info name={t(j.paid > 0 ? 'Total' : 'Customer pays')} strong={j.paid <= 0}>{inr(j.total)}</Info>{j.paid > 0 && <><Info bronze name={t(j.salaried ? 'Already paid' : 'Already paid online')}>{`−${inr(j.paid)}`}</Info><Line /><Info name={t(j.salaried ? 'Customer still pays' : 'Customer still pays in the app')} strong>{inr(left)}</Info></>}{j.providerEarning != null && <><Line />{!!j.gst && <Info bronze name={t('GST ({n}%)', { n: j.gstPercent ?? 0 })}>{`−${inr(j.gst)}`}</Info>}<Info bronze name={t('Shaan fee')}>{`−${inr((j.total ?? 0) - (j.gst ?? 0) - j.providerEarning)}`}</Info><Info name={t('You earn')} strong>{inr(j.providerEarning)}</Info></>}<Info name={t('Payment')}><Status value={j.paymentStatus} /></Info></>}{at('in_progress') && <Info name={t('Started')}>{dateTime(at('in_progress'))}</Info>}{at('completed') && <Info name={t('Done')}>{dateTime(at('completed'))}</Info>}</Card>
    <Messages id={j.id} list={j.messages} closed={['completed', 'cancelled', 'rejected'].includes(j.status)} who={j.customer.name.split(' ')[0]} />
    <Report j={j} />
    {todo && can && <Button kind="bad" onPress={() => setAsk('back')}>{t('I cannot do this job')}</Button>}
    <Confirm art={Wrench} open={ask === 'start'} onClose={close} title={t('Start this job now?')} body={t('This visit is planned for {when}.', { when: `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}` })} yes={t('Work started')} no={t('Not yet')} busy={start.isPending} onYes={begin} />
    <Sheet art={Password} open={ask === 'code'} onClose={close} title={t('Start the work')} footer={<Button kind="gold" icon={CircleCheck} disabled={code.length < 4} busy={start.isPending} onPress={() => start.mutate(code)}>{t('Start work')}</Button>}><View style={{ gap: 16 }}><T color={C.soft}>{t('Ask {name} for the start code on their booking. It shows that you are at the right door.', { name: j.customer.name.split(' ')[0]! })}</T>
      <Input name="Start code" autoFocus keyboardType="number-pad" autoComplete="one-time-code" maxLength={4} value={code} onChangeText={(x) => { setCode(x.replace(/\D/g, '')); setWrong(''); }} error={wrong || undefined} style={{ fontSize: SIZE.huge[0], letterSpacing: 18, textAlign: 'center', paddingVertical: 12 }} /></View></Sheet>
    <Sheet art={PartyPopper} open={ask === 'done'} onClose={close} title={t('Finish job')} footer={<Button kind="gold" icon={CircleCheck} disabled={code.length < 4} busy={finish.isPending} onPress={() => finish.mutate()}>{t('Finish job')}</Button>}><View style={{ gap: 16 }}><T color={C.soft}>{t('Ask {name} for the 4-digit code in their Shaan app. It is on their booking and in their notifications.', { name: j.customer.name.split(' ')[0]! })}</T>
      <Input name="Finish code" autoFocus keyboardType="number-pad" autoComplete="one-time-code" maxLength={4} value={code} onChangeText={(x) => { setCode(x.replace(/\D/g, '')); setWrong(''); }} error={wrong || undefined} style={{ fontSize: SIZE.huge[0], letterSpacing: 18, textAlign: 'center', paddingVertical: 12 }} /></View></Sheet>
    <Confirm art={CircleCheck} open={ask === 'over'} onClose={close} title={t('Is all the work done?')} body={t('The customer has paid. This closes the job.')} yes={t('Finish job')} no={t('Not yet')} busy={finish.isPending} onYes={() => finish.mutate()} />
    <Confirm art={IndianRupee} open={ask === 'cash'} onClose={close} title={t('Did you get {amount} in cash?', { amount: inr(left) })} body={t('Count it first. You give this cash to our office later. The customer then gets a code for you.')} yes={t('Yes, I have it')} no={t('Not yet')} busy={cash.isPending} onYes={() => cash.mutate(left)} />
    <Confirm art={CircleAlert} open={ask === 'back'} onClose={close} title={t('Give this job back?')} body={t('Our office will find someone else. You will no longer see this job.')} reason="Why can you not do it?" yes={t('Give back')} no={t('Keep job')} danger busy={decline.isPending} onYes={(r) => decline.mutate(r)} />
  </Screen>;
}
/** The shop that packs the order: what to collect, and ways to reach it. */
function Collect({ j }: { j: JobDetail }) {
  const t = useT(), s = j.stall!, where = [s.address, s.place].filter(Boolean).join(', ');
  return <Card style={{ gap: 14 }}><H>{t('Collect from')}</H><View style={[row, { gap: 14 }]}><Photo src={s.photoUrl} icon={j.service.icon} style={{ width: 60, height: 60 }} /><View style={{ flex: 1 }}><T s="lead">{s.name}</T>{!!where && <T s="small" color={C.soft}>{where}</T>}{j.readyAt && <T s="small" w="semi" color="#17602A">{t('It is packed and ready')}</T>}</View>{!!s.phone && <IconButton icon={Phone} size={50} bg={C.mango} color={C.mangoInk} label={`${t('Call')} ${s.name}`} onPress={() => void Linking.openURL(`tel:+91${s.phone}`)} />}</View>
    {!!s.phone && !!j.items?.length && <Button small icon={Chat} onPress={() => void Linking.openURL(orderMessage(j))}>{t('Send the order on WhatsApp')}</Button>}{!!where && <Button small kind="line" icon={MapPin} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.name}, ${where}`)}`)}>{t('Open in Maps')}</Button>}</Card>;
}
/** The way to the exact spot, or to the address when the customer did not share one. */
const mapOf = (j: JobDetail, where: string) => (j.latitude != null && j.longitude != null ? `https://www.google.com/maps/dir/?api=1&destination=${j.latitude},${j.longitude}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`);
/** Where this job stands: started, paid, finished. */
function Steps({ j }: { j: JobDetail }) {
  const t = spoken(useT(), 'provider', j.delivery), on = j.status === 'in_progress', at = !on ? 0 : j.finishReady ? 2 : 1;
  const all: [string, string][] = [['Work started', j.startNeedsCode ? 'At the door, ask for the start code and tap the button below. The customer can then pay.' : 'Tap the button below when you begin. The customer can then pay.'], ['Customer pays', j.price == null ? 'Waiting for the final price.' : j.salaried ? 'They pay in their app, or give you cash. If you get cash, tap the button below.' : 'Waiting for the customer to pay in their app. This page updates by itself.'], ['Finish job', j.finishNeedsCode ? 'The customer has paid. When you are done, ask for their 4-digit code.' : 'The customer has paid. Tap the button below when you are done.']];
  return <Card style={{ gap: 14 }}><H>{t('How this job goes')}</H><Trail at={at} steps={all.map(([a, b], n) => ({ name: t(a), text: n === at ? t(b) : undefined }))} /></Card>;
}
