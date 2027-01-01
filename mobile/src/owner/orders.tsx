import { useState } from 'react';
import { Linking, View } from 'react-native';
import { dateTime, inr } from '../lib/format';
import { useEndless, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { StallOrder, Takings } from '../lib/types';
import { useNotices } from '../shared/account';
import { useGo } from '../shared/nav';
import { Bell, Phone, Receipt } from '../ui/icons';
import { Button, Card, Deep, Empty, Failed, H, Head, IconButton, Info, Line, Loading, Mark, Notice, Screen, Segments, T } from '../ui/kit';
import { LogoSmall } from '../ui/logo';
import { C, R, row } from '../ui/theme';
import { AddStall, AlertsHelp, Answer, NewOrder, OpenSwitch, OrderCard, orderStep, Ready, StallNotice, Things, useOwn, useRinging } from './bits';
import { Tap } from '../ui/motion';

export function Orders() {
  const t = useT(), nav = useGo(), { me, stall: x, error, refetch } = useOwn(), notices = useNotices(), [which, setWhich] = useState<'open' | 'done'>('open'), live = x?.state === 'live';
  const ringing = useRinging(live, x?.photoUrl), q = useEndless<StallOrder>('/owner/orders', { which }, { every: which === 'open' ? 10_000 : 60_000, on: !!x }), purse = useGet<{ balance: number }>('/owner/wallet', {}, { every: 30_000, on: live }).data, m = useGet<Takings>('/owner/money', {}, { every: 15_000, on: live }).data, list = q.isPlaceholderData ? undefined : q.list?.filter((o) => which === 'done' || !ringing.some((r) => r.id === o.id));
  return <Screen refresh={() => Promise.all([refetch(), x && q.refetch()])} head={<Head>
    <View style={[row, { gap: 12 }]}><LogoSmall /><View style={{ flex: 1 }}><T s="small" w="semi" color={C.sage} numberOfLines={1}>{me ? t('Hello, {name}', { name: me.fullName.split(' ')[0]! }) : 'StallResto'}</T><T s="big" w="bold" numberOfLines={1} accessibilityRole="header">{x?.name ?? t('Welcome')}</T></View><IconButton icon={Bell} label={t('Notifications')} bg={C.white} dot={notices.data?.some((n) => !n.readAt)} onPress={() => nav.navigate('Notices')} /></View>
    {live && <Deep style={{ borderRadius: R.xl, padding: 14, gap: 12 }}><OpenSwitch x={x} />
    {!!m && <View style={{ flexDirection: 'row', gap: 8 }}>{([['Delivered', String(m.todayOrders)], ['Sold today', inr(m.todaySales)], ['In your wallet', inr(purse?.balance ?? m.owed)]] as const).map(([a, b], n) => <Tap key={a} disabled={n < 2} accessibilityRole={n < 2 ? undefined : 'button'} onPress={() => nav.navigate('Tabs', { screen: 'Takings' })} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center' }}><T s="title" w="bold" color={C.white} fit>{b}</T><T s="tiny" w="semi" color={C.onDeep} fit>{t(a)}</T></Tap>)}</View>}</Deep>}</Head>}>
    {!me ? error ? <Failed error={error} retry={refetch} /> : <Loading /> : !x ? <><AddStall /><AlertsHelp /></> : <>
      {ringing.map((o) => <NewOrder key={o.id} o={o} />)}<StallNotice x={x} />{live && <AlertsHelp />}
      {(live || !!list?.length) && <><Segments value={which} onChange={setWhich} items={[{ value: 'open', label: t('Now') }, { value: 'done', label: t('Finished') }]} />
        {q.error && !list ? <Failed error={q.error} retry={q.refetch} /> : !list ? <Loading rows={2} height={150} /> : list.length ? <>{list.map((o) => (o.stallAnswer === 'waiting' && which === 'open' ? <NewOrder key={o.id} o={o} /> : <OrderCard key={o.id} o={o} />))}{q.hasNextPage && <Button kind="line" busy={q.isFetchingNextPage} onPress={q.more}>{t('Show more')}</Button>}</> : !ringing.length && <Empty icon={Receipt} title={t(which === 'open' ? 'No orders right now' : 'Nothing here yet')}>{t(which === 'open' ? 'Your phone rings when a customer orders.' : 'Delivered and cancelled orders appear here.')}</Empty>}</>}</>}
  </Screen>;
}
export function OrderPage({ route }: { route: { params: { id: string } } }) {
  const t = useT(), { data: o, error, refetch } = useGet<StallOrder>(`/owner/orders/${route.params.id}`, {}, { every: 10_000 });
  if (!o) return <Screen head={<Head title={t('Order')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>;
  const [tone, text] = orderStep(o), cancelled = ['cancelled', 'rejected'].includes(o.status), packing = o.stallAnswer !== 'waiting' && !cancelled && !['completed', 'in_progress'].includes(o.status);
  return <Screen refresh={refetch} head={<Head title={o.code} sub={dateTime(o.createdAt)} right={<Mark tone={tone}>{t(text)}</Mark>}>{o.ringing && <Answer o={o} />}</Head>} footer={packing && !o.readyAt ? <Ready o={o} /> : undefined}>
    {cancelled && <Notice tone="red" title={t('This order was cancelled')}>{o.cancelReason ?? ''}</Notice>}
    <Card style={{ gap: 14 }}><H>{t('What to prepare')}</H><Things o={o} />{!!o.customerNotes && <Notice tone="amber" title={t('The customer wrote')}>{o.customerNotes}</Notice>}</Card>
    {!cancelled && o.stallAnswer !== 'waiting' && <Card style={{ gap: 12 }}><H>{t('Delivery')}</H>{o.rider ? <><T>{t(o.status === 'completed' ? '{name} delivered it' : '{name} brings it to the customer', { name: o.rider.name })}</T>{!!o.rider.phone && <Button kind="line" icon={Phone} onPress={() => void Linking.openURL(`tel:${o.rider!.phone}`)}>{t('Call {name}', { name: o.rider.name.split(' ')[0]! })}</Button>}</> : <T color={C.soft}>{t('We are calling a delivery person. You see the name here.')}</T>}</Card>}
    <Card><H>{t('Money')}</H><Info name={t('Price of the items')}>{inr(o.price)}</Info>{o.share != null && o.price != null && <><Info name={t('Shaan keeps')}>{inr(o.price - o.share)}</Info><Line /><Info name={t('You get')} strong>{inr(o.share)}</Info></>}</Card>
    <Card><Info name={t('Customer')}>{o.customerName}</Info>{!!o.place && <Info name={t('Place')}>{o.place}</Info>}</Card>
  </Screen>;
}
