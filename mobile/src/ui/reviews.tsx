import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, View } from 'react-native';
import { ago } from '../lib/format';
import { useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { Star } from './icons';
import { Avatar, Card, Empty, Failed, H, Loading, Notice, Stars, T } from './kit';
import { C, row } from './theme';
import { Tap } from './motion';

export interface Said { id?: string; rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string; serviceName?: string }
const STAY = 4500;
const Top = ({ r }: { r: Said }) => { const t = useT(); return <View style={[row, { gap: 12 }]}><Avatar name={r.customerName} size={40} /><View style={{ flex: 1 }}><T s="lead" w="semi" numberOfLines={1}>{r.customerName}</T><T s="small" color={C.soft} numberOfLines={1}>{[r.serviceName, ago(r.createdAt, t)].filter(Boolean).join(' • ')}</T></View><Stars value={r.rating} size={16} /></View>; };
/** One review at a time. It moves on by itself until somebody touches it, and can be swiped. */
export function ReviewCard({ title, list, count, onAll }: { title: string; list: Said[]; count: number; onAll: () => void }) {
  const t = useT(), [width, setWidth] = useState(0), [at, setAt] = useState(0), [still, setStill] = useState(false), box = useRef<FlatList<Said>>(null), n = Math.min(list.length, 10), now = Math.min(at, n - 1);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((x) => x && setStill(true)); }, []);
  useEffect(() => { if (still || n < 2 || !width) return; const h = setTimeout(() => { const next = (now + 1) % n; box.current?.scrollToOffset({ offset: next * width, animated: true }); setAt(next); }, STAY); return () => clearTimeout(h); }, [now, n, width, still]);
  if (!n) return null;
  return <Card style={{ gap: 12 }}><View style={[row, { justifyContent: 'space-between', gap: 12 }]}><View style={{ flex: 1 }}><H>{title}</H></View>{count > 1 && <Tap accessibilityRole="button" hitSlop={12} onPress={onAll}><T s="small" w="semi" color={C.sage}>{t('View all')} ({count})</T></Tap>}</View>
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>{width > 0 && <FlatList ref={box} horizontal pagingEnabled nestedScrollEnabled data={list.slice(0, n)} extraData={width} keyExtractor={(r, i) => r.id ?? String(i)} showsHorizontalScrollIndicator={false} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })} onScrollBeginDrag={() => setStill(true)} onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
      renderItem={({ item: r }) => <View style={{ width, gap: 8 }}><Top r={r} />{!!r.comment && <T color={C.soft} numberOfLines={4}>{r.comment}</T>}</View>} />}</View>
    {n > 1 && <View accessible accessibilityLabel={`${now + 1} / ${n}`} style={[row, { gap: 6, justifyContent: 'center' }]}>{list.slice(0, n).map((_, i) => <View key={i} style={{ width: i === now ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: i === now ? C.sage : C.line }} />)}</View>}</Card>;
}
/** Every review, a part at a time. */
export function ReviewList({ path, head, none }: { path: string; head: ReactNode; none: string }) {
  const t = useT(), q = useEndless<Said & { id: string }>(path);
  return <View style={{ flex: 1, backgroundColor: C.bg }}>{head}
    {q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <View style={{ padding: 16 }}><Loading height={110} /></View> : <FlatList data={q.list} keyExtractor={(r) => r.id} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }} onEndReached={q.more} onEndReachedThreshold={0.6} ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.sage} /> : undefined} renderItem={({ item: r }) => <Card style={{ gap: 8 }}><Top r={r} />{!!r.comment && <T>{r.comment}</T>}{!!r.adminResponse && <Notice tone="gray" title={t('Our office answered')}>{r.adminResponse}</Notice>}</Card>}
      ListEmptyComponent={<Empty icon={Star} title={t('No reviews yet')}>{t(none)}</Empty>} />}</View>;
}
