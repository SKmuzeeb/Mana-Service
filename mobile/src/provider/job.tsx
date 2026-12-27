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
import { MapPin, Phone, SearchX } from '../ui/icons';
import { Avatar, Button, Card, Confirm, Empty, Failed, H, Head, IconButton, Info, Line, Loading, Notice, Pill, Screen, Status, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { JobStatus, useProvider } from './bits';

export function JobPage() {
  const { id } = useRoute<RouteProp<Pages, 'Job'>>().params, t = useT(), nav = useGo(), { me } = useProvider(), [ask, setAsk] = useState<'start' | 'done' | 'back' | null>(null), { data: j, error, refetch } = useGet<JobDetail>(`/provider/bookings/${id}`, {}, { every: 15_000 }), close = () => setAsk(null);
  const start = useAction(() => api.post(`/provider/bookings/${id}/start`), { success: 'Job started', done: close }), finish = useAction(() => api.post(`/provider/bookings/${id}/complete`), { success: 'Job done. Thank you.', done: close }), decline = useAction((reason: string) => api.post(`/provider/bookings/${id}/decline`, { reason }), { success: 'Job given back to the office', done: () => { close(); nav.navigate('Tabs'); } });
  if (error instanceof ApiError && error.status === 404) return <Screen head={<Head title={t('Job')} />}><Empty icon={SearchX} title={t('This job is not on your list')} action={t('Your jobs')} onPress={() => nav.navigate('Tabs')}>{t('Our office may have given it to someone else.')}</Empty></Screen>;
  if (!j) return <Screen head={<Head title={t('Job')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading rows={3} height={160} />}</Screen>;
  const todo = j.status === 'provider_assigned', busy = j.status === 'in_progress', open = todo || busy, can = !me || ['approved', 'active', 'inactive'].includes(me.status), where = [j.address, j.place].filter(Boolean).join(', '), at = (s: string) => j.history.findLast((h) => h.to === s && h.event === 'status_changed')?.at, left = Math.max(0, (j.total ?? 0) - j.paid);
  return <Screen head={<Head title={j.serviceName} sub={`#${j.code}`} mono right={busy ? <Pill>{t('Started')}</Pill> : undefined} />} refresh={refetch} footer={!open || !can ? undefined : todo ? <Button next busy={start.isPending} onPress={() => (j.scheduledDate === today() ? start.mutate() : setAsk('start'))}>{t('Start job')}</Button> : <Button disabled={j.price == null} onPress={() => setAsk('done')}>{t('Mark as done')}</Button>}>
    <View style={{ backgroundColor: C.slate, borderRadius: R.l, padding: 16, gap: 6 }}><JobStatus value={j.status} /><T s="title" w="bold" color={C.white}>{dayName(j.scheduledDate, t)}</T><T color={C.onNavy}>{dayName(j.scheduledDate, t) !== weekdayDate(j.scheduledDate) && `${weekdayDate(j.scheduledDate)} • `}{clock(j.startTime)} – {clock(j.endTime)}</T></View>
    {open && j.price == null && <Notice tone="amber">{t('Our office must set the final price before you can mark this job as done. Send them a message below.')}</Notice>}
    <Card><View style={[row, { gap: 16 }]}><Avatar name={j.customer.name} /><View style={{ flex: 1 }}><T s="lead" w="semi">{j.customer.name}</T><T s="small" color={C.soft}>{where || t('Customer')}</T></View>{open && j.customer.phone && <IconButton icon={Phone} bg={C.navy} color={C.white} label={`${t('Call')} ${j.customer.name}`} onPress={() => void Linking.openURL(`tel:+91${j.customer.phone}`)} />}</View>
      {open ? !!j.address && <Button small kind="line" icon={MapPin} style={{ marginTop: 14 }} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`)}>{t('Open in Maps')}</Button> : <T s="small" color={C.faint} style={{ marginTop: 10 }}>{t('The address and phone number are hidden once a job is over.')}</T>}
      {!!j.customerNotes && <><Line /><T s="small" color={C.faint}>{t('What the customer told us')}</T><T style={{ marginTop: 3 }}>{j.customerNotes}</T></>}{!!j.cancelReason && <><Line /><T s="small" color={C.faint}>{t('Why it was cancelled')}</T><T style={{ marginTop: 3 }}>{j.cancelReason}</T></>}</Card>
    <Card><H>{t('Bill')}</H>{j.price == null ? <T color={C.soft}>{t('Not set yet')}</T> : <>{j.discount > 0 && <><Info name={t('Price')}>{inr(j.price)}</Info><Info bronze name={t('Discount')}>{`−${inr(j.discount)}`}</Info></>}<Info name={t(j.paid > 0 ? 'Total' : 'Customer pays')} strong={j.paid <= 0}>{inr(j.total)}</Info>{j.paid > 0 && <><Info bronze name={t('Already paid online')}>{`−${inr(j.paid)}`}</Info><Line /><Info name={t('Collect from the customer')} strong>{inr(left)}</Info></>}<Info name={t('Payment')}><Status value={j.paymentStatus} /></Info></>}{at('in_progress') && <Info name={t('Started')}>{dateTime(at('in_progress'))}</Info>}{at('completed') && <Info name={t('Done')}>{dateTime(at('completed'))}</Info>}</Card>
    <Messages id={j.id} list={j.messages} who={j.customer.name.split(' ')[0]} />
    {todo && can && <Button kind="bad" onPress={() => setAsk('back')}>{t('I cannot do this job')}</Button>}
    <Confirm open={ask === 'start'} onClose={close} title={t('Start this job now?')} body={t('This visit is planned for {when}.', { when: `${weekdayDate(j.scheduledDate)}, ${clock(j.startTime)}` })} yes={t('Start job')} no={t('Not yet')} busy={start.isPending} onYes={() => start.mutate()} />
    <Confirm open={ask === 'done'} onClose={close} title={t('Is this job finished?')} body={`${left > 0 ? `${t('Collect from the customer')}: ${inr(left)}. ` : ''}${t('The customer will be told that the work is done. You cannot undo this.')}`} yes={t('Yes, it is done')} no={t('Not yet')} busy={finish.isPending} onYes={() => finish.mutate()} />
    <Confirm open={ask === 'back'} onClose={close} title={t('Give this job back?')} body={t('Our office will find someone else. You will no longer see this job.')} reason="Why can you not do it?" yes={t('Give back')} no={t('Keep job')} danger busy={decline.isPending} onYes={(r) => decline.mutate(r)} />
  </Screen>;
}
