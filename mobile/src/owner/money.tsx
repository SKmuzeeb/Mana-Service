import { View } from 'react-native';
import { date, inr } from '../lib/format';
import { useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Takings } from '../lib/types';
import { Payments } from '../ui/icons';
import { Card, Empty, Failed, H, Head, Info, Loading, Screen, T } from '../ui/kit';
import { C, R } from '../ui/theme';
import { AddStall, useOwn } from './bits';

export function Money() {
  const t = useT(), { me, stall: x } = useOwn(), { data: m, error, refetch } = useGet<Takings>('/owner/money', {}, { every: 30_000, on: !!x });
  return <Screen refresh={x ? refetch : undefined} head={<Head back={false} over={x?.name ?? 'StallResto'} title={t('Your money')}>{x && m && <View style={{ gap: 16 }}><View><T s="small" color={C.onNavy}>{t('We owe you')}</T><T w="bold" color={C.gold} style={{ fontSize: 42, lineHeight: 52 }}>{inr(m.owed)}</T><T s="small" color={C.onNavy}>{t(m.owed > 0 ? 'Our office pays you by cash or UPI, and it appears below.' : 'Everything is paid.')}</T></View>
    <View style={{ flexDirection: 'row', gap: 8 }}>{([['Today', m.todaySales, m.todayOrders], ['This month', m.monthSales, m.monthOrders]] as const).map(([a, b, n]) => <View key={a} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, padding: 12 }}><T s="small" color={C.onNavy}>{t(a)}</T><T s="title" w="bold" color={C.white} fit>{inr(b)}</T><T s="small" color={C.gold}>{t(n === 1 ? '{n} order' : '{n} orders', { n })}</T></View>)}</View></View>}</Head>}>
    {me && !x ? <AddStall /> : !m ? error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} /> : <><Card><H>{t('How it is counted')}</H><T s="small" color={C.soft} style={{ marginBottom: 6 }}>{t('Homiwell keeps {n}% of what you sell.', { n: m.commissionPercent })}</T><Info name={t('Your share so far')}>{inr(m.earned)}</Info><Info name={t('Paid to you')}>{inr(m.earned - m.owed)}</Info><Info name={t('We owe you')} strong>{inr(m.owed)}</Info></Card>
      <Card style={{ gap: 4 }}><H>{t('Payments you received')}</H>{m.payments.length ? m.payments.map((y) => <Info key={y.id} name={[date(y.createdAt), y.reference].filter(Boolean).join(' • ')}>{inr(y.amount)}</Info>) : <Empty icon={Payments} title={t('Nothing here yet')}>{t('When our office pays you, it appears here.')}</Empty>}</Card></>}
  </Screen>;
}
