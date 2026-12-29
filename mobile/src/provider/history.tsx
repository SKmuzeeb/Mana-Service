import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { ago, date, inr } from '../lib/format';
import { useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Job, MyReview } from '../lib/types';
import { useGo } from '../shared/nav';
import { History as Clock, Star, StarFull } from '../ui/icons';
import { Avatar, Card, Chip, Empty, Failed, Head, Line, Loading, Notice, Stars, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { JobStatus, useProvider } from './bits';

const SHOW = { all: 'completed,cancelled', done: 'completed', off: 'cancelled' } as const;
/** Whom they worked for, when, for how much, and how it was rated. */
export function History() {
  const t = useT(), { me } = useProvider(), [show, setShow] = useState<keyof typeof SHOW>('all'), [pulling, setPulling] = useState(false), q = useEndless<Job>('/provider/bookings', { status: SHOW[show] });
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} over={t('Everything you worked on')} title={t('Job history')} sub={t('For whom, when, and for how much')}>
      {me && <View style={{ flexDirection: 'row', gap: 8 }}>{([['Jobs done', me.stats.completed], ['Cancelled', me.stats.cancelled], ['Rating', me.ratingCount ? Number(me.ratingAvg).toFixed(1) : '–']] as const).map(([a, b]) => <View key={a} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' }}>{a === 'Rating' && !!me.ratingCount ? <View style={[row, { gap: 4 }]}><T s="title" w="bold" color={C.white}>{b}</T><StarFull size={17} color={C.goldBright} /></View> : <T s="title" w="bold" color={C.white}>{b}</T>}<T s="tiny" w="semi" color={C.onNavy} fit>{t(a)}</T></View>)}</View>}</Head>
    <View style={[row, { gap: 8, padding: 16, paddingBottom: 0 }]}>{([['all', 'All'], ['done', 'Finished'], ['off', 'Cancelled']] as const).map(([k, name]) => <Chip key={k} on={show === k} onPress={() => setShow(k)}>{t(name)}</Chip>)}</View>
    {q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list || q.isPlaceholderData ? <View style={{ padding: 16 }}><Loading height={150} /></View>
      : <FlatList data={q.list} keyExtractor={(j) => j.id} renderItem={({ item }) => <Past j={item} />} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.navy]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.navy} /> : undefined} ListEmptyComponent={<Empty icon={Clock} title={t('No finished jobs yet')}>{t('Jobs you finish will be listed here.')}</Empty>} />}
  </View>;
}
function Past({ j }: { j: Job }) {
  const t = useT(), nav = useGo(), done = j.status === 'completed';
  return <Card label={`${j.serviceName}, ${j.customerName}`} onPress={() => nav.navigate('Job', { id: j.id })}>
    <View style={[row, { gap: 12 }]}><Avatar name={j.customerName} size={46} /><View style={{ flex: 1, gap: 2 }}><T s="tiny" color={C.soft}>{t('Work done for')}</T><T s="lead" w="semi" fit>{j.customerName}</T></View>{j.price != null && <T s="lead" w="bold" color={C.navy}>{inr(j.providerEarning ?? j.total)}</T>}</View>
    <Line style={{ marginVertical: 12 }} /><View style={{ gap: 10 }}><View style={{ gap: 2 }}><T w="semi" numberOfLines={2}>{j.serviceName}</T><T s="small" color={C.soft}>{[date(j.completedAt ?? j.scheduledDate), j.place?.split(', ')[0]].filter(Boolean).join(' • ')}</T></View><View style={[row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }]}><JobStatus value={j.status} delivery={j.delivery} />{done && (j.rating ? <Stars value={j.rating} size={16} /> : <T s="small" color={C.soft}>{t('Not rated yet')}</T>)}</View></View>
  </Card>;
}
export function Reviews() {
  const t = useT(), { me } = useProvider(), q = useEndless<MyReview>('/provider/reviews');
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head over={t('Account')} title={t('Your reviews')}>{me && me.ratingCount > 0 && <View style={[row, { gap: 16, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.l, padding: 16 }]}><T s="huge" w="bold" color={C.white} style={{ fontSize: 40, lineHeight: 46 }}>{Number(me.ratingAvg).toFixed(1)}</T><StarFull size={32} color={C.goldBright} /><View style={{ gap: 4, flex: 1 }}><Stars value={Math.round(me.ratingAvg)} size={20} /><T s="small" color={C.onNavy}>{t(me.ratingCount === 1 ? '1 review' : '{n} reviews', { n: me.ratingCount })}</T></View></View>}</Head>
    {q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <View style={{ padding: 16 }}><Loading height={110} /></View> : <FlatList data={q.list} keyExtractor={(r) => r.id} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }} onEndReached={q.more} renderItem={({ item: r }) => <Card style={{ gap: 8 }}><View style={[row, { gap: 12 }]}><Avatar name={r.customerName} size={40} /><View style={{ flex: 1 }}><T s="lead" w="semi">{r.customerName}</T><T s="small" color={C.soft}>{r.serviceName} • {ago(r.createdAt, t)}</T></View><Stars value={r.rating} size={16} /></View>{!!r.comment && <T>{r.comment}</T>}{!!r.adminResponse && <Notice tone="gray" title={t('Our office answered')}>{r.adminResponse}</Notice>}</Card>}
      ListEmptyComponent={<Empty icon={Star} title={t('No reviews yet')}>{t('Customers can rate you after each finished job.')}</Empty>} />}</View>;
}
