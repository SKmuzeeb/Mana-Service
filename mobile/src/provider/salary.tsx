import { Pressable, View } from 'react-native';
import { inr, monthYear } from '../lib/format';
import { useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useGo } from '../shared/nav';
import { ChevronRight, Payments, Truck } from '../ui/icons';
import { Card, Dot, Empty, Failed, H, Head, Info, Loading, Screen, T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';
import { useProvider } from './bits';
import { Wallet } from '../shared/wallet';

interface Pay { today: number; month: number; total: number; cash: number; salary: { id: string; month: string; amount: number; createdAt: string }[] }
const usePay = (every: number) => useGet<Pay>('/provider/delivery', {}, { every });
/** Service work earns into a wallet. Deliveries are paid with a salary. */
export function Money() { const { me } = useProvider(); return !me ? <View style={{ flex: 1, backgroundColor: C.bg }} /> : me.kind === 'goods' ? <Salary /> : <Wallet />; }
function Salary() {
  const t = useT(), { data: p, error, refetch } = usePay(20_000);
  return <Screen refresh={refetch} head={<Head back={false} over={t('Your money')} title={t('Salary')}>{p && <View style={{ gap: 16 }}><View><T s="small" color={C.onNavy}>{t('Cash to give our office')}</T><T w="bold" color={C.gold} style={{ fontSize: 42, lineHeight: 52 }}>{inr(p.cash)}</T><T s="small" color={C.onNavy}>{t(p.cash ? 'You collected this from customers. It goes down when our office receives it.' : 'You have no cash to hand in.')}</T></View>
      <View style={{ flexDirection: 'row', gap: 8 }}>{([['Today', p.today], ['This month', p.month], ['Total', p.total]] as const).map(([a, b]) => <View key={a} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}><T s="title" w="bold" color={C.white}>{String(b)}</T><T s="tiny" w="semi" color={C.onNavy} fit>{t(a)}</T></View>)}</View><T s="tiny" center color={C.onNavy} style={{ marginTop: -8 }}>{t('Orders delivered')}</T></View>}</Head>}>
    {!p ? error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} /> : <Card style={{ gap: 4 }}><H>{t('Salary received')}</H>{p.salary.length ? p.salary.map((x) => <Info key={x.id} name={monthYear(x.month)} strong>{inr(x.amount)}</Info>) : <Empty icon={Payments} title={t('Nothing here yet')}>{t('When our office pays your salary, it appears here.')}</Empty>}</Card>}</Screen>;
}
/** The same at a glance, on the first page. */
export function SalaryStrip() {
  const t = useT(), nav = useGo(), p = usePay(60_000).data;
  if (!p) return null;
  return <Pressable accessibilityRole="button" onPress={() => nav.navigate('Tabs', { screen: 'Wallet' })} style={({ pressed }) => [row, { gap: 14, backgroundColor: C.white, borderRadius: R.l, padding: 16, borderWidth: 1, borderColor: '#F2DFBF', opacity: pressed ? 0.85 : 1 }, lift]}><Dot icon={Truck} size={46} tone="amber" /><View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 6 }}><View><T s="small" color={C.soft}>{t('Delivered today')}</T><T s="title" w="bold" color={C.navy}>{String(p.today)}</T></View><View><T s="small" color={C.soft}>{t('Cash to give our office')}</T><T s="lead" w="semi" color={C.bronze}>{inr(p.cash)}</T></View></View><ChevronRight size={22} color={C.soft} /></Pressable>;
}
