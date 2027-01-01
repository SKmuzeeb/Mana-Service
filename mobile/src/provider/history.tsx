import { useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, View } from 'react-native';
import { date, inr, monthYear } from '../lib/format';
import { useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Job } from '../lib/types';
import { useGo } from '../shared/nav';
import { History as Clock, StarFull } from '../ui/icons';
import { Avatar, Card, Chip, Empty, Failed, Head, Line, Loading, Photo, Stars, T } from '../ui/kit';
import { ReviewList } from '../ui/reviews';
import { C, R, row } from '../ui/theme';
import { JobStatus, useProvider } from './bits';

const SHOW = { all: 'completed,cancelled', done: 'completed', off: 'cancelled' } as const;
/** One heading for each month. */
const months = (list: Job[]) => list.reduce<{ title: string; data: Job[] }[]>((out, j) => { const k = monthYear(j.scheduledDate), last = out.at(-1); if (last?.title === k) last.data.push(j); else out.push({ title: k, data: [j] }); return out; }, []);
/** Whom they worked for, when, for how much, and how it was rated. */
export function History() {
  const t = useT(), { me } = useProvider(), [show, setShow] = useState<keyof typeof SHOW>('all'), [pulling, setPulling] = useState(false), q = useEndless<Job>('/provider/bookings', { status: SHOW[show] });
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} title={t('Job history')} sub={t('For whom, when, and for how much')}>
      {me && <View style={{ flexDirection: 'row', gap: 8 }}>{([['Jobs done', me.stats.completed], ['Cancelled', me.stats.cancelled], ['Rating', me.ratingCount ? Number(me.ratingAvg).toFixed(1) : '–']] as const).map(([a, b]) => <View key={a} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' }}>{a === 'Rating' && !!me.ratingCount ? <View style={[row, { gap: 4 }]}><T s="title" w="bold" color={C.white}>{b}</T><StarFull size={17} color={C.goldBright} /></View> : <T s="title" w="bold" color={C.white}>{b}</T>}<T s="tiny" w="semi" color={C.onDeep} fit>{t(a)}</T></View>)}</View>}</Head>
    <View style={[row, { gap: 8, padding: 16, paddingBottom: 0 }]}>{([['all', 'All'], ['done', 'Finished'], ['off', 'Cancelled']] as const).map(([k, name]) => <Chip key={k} on={show === k} onPress={() => setShow(k)}>{t(name)}</Chip>)}</View>
    {q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list || q.isPlaceholderData ? <View style={{ padding: 16 }}><Loading height={150} /></View>
      : <SectionList sections={months(q.list)} keyExtractor={(j) => j.id} stickySectionHeadersEnabled={false} renderSectionHeader={({ section }) => <T s="title" w="bold" accessibilityRole="header" style={{ paddingVertical: 10 }}>{section.title}</T>} renderItem={({ item }) => <View style={{ paddingBottom: 12 }}><Past j={item} /></View>} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, paddingTop: 6, flexGrow: 1 }} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.sage]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.sage} /> : undefined} ListEmptyComponent={<Empty icon={Clock} title={t('No finished jobs yet')}>{t('Jobs you finish will be listed here.')}</Empty>} />}
  </View>;
}
function Past({ j }: { j: Job }) {
  const t = useT(), nav = useGo(), done = j.status === 'completed';
  return <Card label={`${j.serviceName}, ${j.customerName}`} onPress={() => nav.navigate('Job', { id: j.id })} style={{ padding: 12 }}>
    <View style={[row, { gap: 14 }]}><Photo src={j.service.thumbnailUrl} icon={j.service.icon} style={{ width: 92, height: 92, opacity: done ? 1 : 0.6 }} /><View style={{ flex: 1, gap: 4 }}><View style={[row, { gap: 8, alignItems: 'flex-start' }]}><T s="lead" w="bold" numberOfLines={2} style={{ flex: 1 }}>{j.serviceName}</T>{j.price != null && <T s="lead" w="bold" color={C.sage}>{inr(j.providerEarning ?? j.total)}</T>}</View><T s="small" color={C.soft}>{[date(j.scheduledDate), j.place?.split(', ')[0]].filter(Boolean).join(' • ')}</T><View style={{ marginTop: 2 }}><JobStatus value={j.status} delivery={j.delivery} /></View></View></View>
    <Line style={{ marginVertical: 11 }} /><View style={[row, { gap: 10 }]}><Avatar name={j.customerName} size={36} /><View style={{ flex: 1 }}><T s="tiny" color={C.soft}>{t('Work done for')}</T><T w="semi" numberOfLines={1}>{j.customerName}</T></View>{done && (j.rating ? <Stars value={j.rating} size={16} /> : <T s="small" color={C.soft}>{t('Not rated yet')}</T>)}</View>
  </Card>;
}
export function Reviews() {
  const t = useT(), { me } = useProvider();
  return <ReviewList path="/provider/reviews" none="Customers can rate you after each finished job." head={<Head title={t('Your reviews')}>{me && me.ratingCount > 0 && <View style={[row, { gap: 16, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.l, padding: 16 }]}><T s="huge" w="bold" color={C.white} style={{ fontSize: 40, lineHeight: 46 }}>{Number(me.ratingAvg).toFixed(1)}</T><StarFull size={32} color={C.goldBright} /><View style={{ gap: 4, flex: 1 }}><Stars value={Math.round(me.ratingAvg)} size={20} /><T s="small" color={C.onDeep}>{t(me.ratingCount === 1 ? '1 review' : '{n} reviews', { n: me.ratingCount })}</T></View></View>}</Head>} />;
}
