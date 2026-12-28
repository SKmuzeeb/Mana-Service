import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dateTime, dayName, inr, today, weekdayDate } from '../lib/format';
import { useAction, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { JobDetail } from '../lib/types';
import { Messages } from '../shared/messages';
import { useGo, type Pages } from '../shared/nav';
import { Check, CircleCheck, MapPin, Phone, SearchX } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Pill, Screen, Sheet, Stars, Status, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { JobStatus, useProvider } from './bits';

export function JobPage() {
  const { id } = useRoute<RouteProp<Pages, 'Job'>>().params, t = useT(), nav = useGo(), { me } = useProvider(), [code, setCode] = useState(''), [wrong, setWrong] = useState(''), [ask, setAsk] = useState<'start' | 'done' | 'back' | null>(null), { data: j, error, refetch } = useGet<JobDetail>(`/provider/bookings/${id}`, {}, { every: 8000 }), close = () => setAsk(null);
  const start = useAction(() => api.post(`/provider/bookings/${id}/start`), { success: 'Job started', done: close }), finish = useAction(() => api.post(`/provider/bookings/${id}/complete`, { code }), { success: 'Job done. Thank you.', done: close, failed: (e) => { setWrong(e.fields.code ?? e.message); return true; } }), decline = useAction((reason: string) => api.post(`/provider/bookings/${id}/decline`, { reason }), { success: 'Job given back to the office', done: () => { close(); nav.navigate('Tabs'); } });
  if (error instanceof ApiError && error.status === 404) return <Screen head={<Head title={t('Job')} />}><Empty icon={SearchX} title={t('This job is not on your list')} action={t('Your jobs')} onPress={() => nav.navigate('Tabs')}>{t('Our office may have given it to someone else.')}</Empty></Screen>;
  if (!j) return <Screen head={<Head title={t('Job')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading rows={3} height={160} />}</Screen>;
  const todo = j.status === 'provider_assigned', busy = j.status === 'in_progress', open = todo || busy, can = !me || ['approved', 'active', 'inactive'].includes(me.status), where = [j.address, j.place].filter(Boolean).join(', '), at = (s: string) => j.history.findLast((h) => h.to === s && h.event === 'status_changed')?.at, left = Math.max(0, (j.total ?? 0) - j.paid);
  return <Screen head={<Head title={j.serviceName} sub={`#${j.code}`} mono right={busy ? <Pill>{t('Started')}</Pill> : undefined} />} refresh={refetch} footer={!open || !can ? undefined : todo ? <Button next busy={start.isPending} onPress={() => (j.scheduledDate === today() ? start.mutate() : setAsk('start'))}>{t('Work started')}</Button> : j.finishReady ? <Button kind="gold" icon={CircleCheck} onPress={() => { setCode(''); setWrong(''); setAsk('done'); }}>{t('Finish job')}</Button> : undefined}>
    <View style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 6 }}><JobStatus value={j.status} /><T s="title" w="bold" color={C.white}>{dayName(j.scheduledDate, t)}</T><T color={C.onNavy}>{dayName(j.scheduledDate, t) !== weekdayDate(j.scheduledDate) && `${weekdayDate(j.scheduledDate)} • `}{clock(j.startTime)} – {clock(j.endTime)}</T></View>
    {open && <Steps j={j} />}
    {j.review && <Card style={{ gap: 8 }}><H>{t('The customer rated you')}</H><Stars value={j.review.rating} size={20} />{!!j.review.comment && <T>{j.review.comment}</T>}</Card>}
    {open && j.price == null && <Notice tone="amber">{t('Our office must set the final price before the customer can pay. Send them a message below.')}</Notice>}
    <Card><View style={[row, { gap: 16 }]}><Avatar name={j.customer.name} /><View style={{ flex: 1 }}><T s="lead" w="semi">{j.customer.name}</T><T s="small" color={C.soft}>{where || t('Customer')}</T></View>{open && j.customer.phone && <IconButton icon={Phone} bg={C.navy} color={C.white} label={`${t('Call')} ${j.customer.name}`} onPress={() => void Linking.openURL(`tel:+91${j.customer.phone}`)} />}</View>
      {open ? !!j.address && <Button small kind="line" icon={MapPin} style={{ marginTop: 14 }} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`)}>{t('Open in Maps')}</Button> : <T s="small" color={C.faint} style={{ marginTop: 10 }}>{t('The address and phone number are hidden once a job is over.')}</T>}
      {!!j.customerNotes && <><Line /><T s="small" color={C.faint}>{t('What the customer told us')}</T><T style={{ marginTop: 3 }}>{j.customerNotes}</T></>}{!!j.cancelReason && <><Line /><T s="small" color={C.faint}>{t('Why it was cancelled')}</T><T style={{ marginTop: 3 }}>{j.cancelReason}</T></>}</Card>
    <Card><H>{t('Bill')}</H>{j.price == null ? <T color={C.soft}>{t('Not set yet')}</T> : <>{j.discount > 0 && <><Info name={t('Price')}>{inr(j.price)}</Info><Info bronze name={t('Discount')}>{`−${inr(j.discount)}`}</Info></>}<Info name={t(j.paid > 0 ? 'Total' : 'Customer pays')} strong={j.paid <= 0}>{inr(j.total)}</Info>{j.paid > 0 && <><Info bronze name={t('Already paid online')}>{`−${inr(j.paid)}`}</Info><Line /><Info name={t('Customer still pays in the app')} strong>{inr(left)}</Info></>}<Info name={t('Payment')}><Status value={j.paymentStatus} /></Info></>}{at('in_progress') && <Info name={t('Started')}>{dateTime(at('in_progress'))}</Info>}{at('completed') && <Info name={t('Done')}>{dateTime(at('completed'))}</Info>}</Card>
    <Messages id={j.id} list={j.messages} who={j.customer.name.split(' ')[0]} />
    {todo && can && <Button kind="bad" onPress={() => setAsk('back')}>{t('I cannot do this job')}</Button>}
    <Confirm open={ask === 'start'} onClose={close} title={t('Start this job now?')} body={t('This visit is planned for {when}.', { when: `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}` })} yes={t('Work started')} no={t('Not yet')} busy={start.isPending} onYes={() => start.mutate()} />
    <Sheet open={ask === 'done'} onClose={close} title={t('Finish job')} footer={<Button kind="gold" icon={CircleCheck} disabled={code.length < 4} busy={finish.isPending} onPress={() => finish.mutate()}>{t('Finish job')}</Button>}><View style={{ gap: 16 }}><T color={C.soft}>{t('Ask {name} for the 4-digit code in their Homiwell app. It is on their booking and in their notifications.', { name: j.customer.name.split(' ')[0]! })}</T>
      <Input name="Finish code" mono autoFocus keyboardType="number-pad" autoComplete="one-time-code" maxLength={4} value={code} onChangeText={(x) => { setCode(x.replace(/\D/g, '')); setWrong(''); }} error={wrong || undefined} style={{ fontSize: 28, letterSpacing: 18, textAlign: 'center', paddingVertical: 12 }} /></View></Sheet>
    <Confirm open={ask === 'back'} onClose={close} title={t('Give this job back?')} body={t('Our office will find someone else. You will no longer see this job.')} reason="Why can you not do it?" yes={t('Give back')} no={t('Keep job')} danger busy={decline.isPending} onYes={(r) => decline.mutate(r)} />
  </Screen>;
}
/** Where this job stands: started, paid, finished. */
function Steps({ j }: { j: JobDetail }) {
  const t = useT(), on = j.status === 'in_progress', at = !on ? 0 : j.finishReady ? 2 : 1;
  const all: [string, string][] = [['Work started', 'Tap the button below when you begin. The customer can then pay.'], ['Customer pays', j.price == null ? 'Waiting for the final price.' : 'Waiting for the customer to pay in their app. This page updates by itself.'], ['Finish job', 'The customer has paid. When you are done, ask for their 4-digit code.']];
  return <Card style={{ gap: 0 }}>{all.map(([a, b], n) => { const done = n < at, now = n === at; return <View key={a} style={{ flexDirection: 'row', gap: 14 }}><View style={{ alignItems: 'center' }}><View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? C.navy : now ? C.goldBright : C.mid }}>{done ? <Check size={18} color={C.goldBright} /> : <T s="small" w="bold" color={now ? C.goldInk : C.soft}>{n + 1}</T>}</View>{n < 2 && <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: done ? C.navy : C.mid }} />}</View><View style={{ flex: 1, paddingBottom: n < 2 ? 16 : 0, paddingTop: 4 }}><T w="semi" color={done || now ? C.ink : C.soft}>{t(a)}</T>{now && <T s="small" color={C.soft} style={{ marginTop: 2 }}>{t(b)}</T>}</View></View>; })}</Card>;
}
