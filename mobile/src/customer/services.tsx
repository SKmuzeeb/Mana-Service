import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCategories, useDebounced, useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Card as Service } from '../lib/types';
import type { Pages } from '../shared/nav';
import { ArrowLeft, Search, SearchX, X } from '../ui/icons';
import { Button, Chip, Empty, Failed, Head, Input, Skeleton, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { WhereSheet } from './address';
import { BasketBar, useBaskets } from './basket';
import { ServiceTile } from './bits';
import { countIn } from './home';
import { ComingSoon, usePlace } from './place';
import { StallCard, useStalls } from './stall';

/** One row of choices. The chosen one slides to the middle. */
function Chips({ on, items, back, onPick }: { on?: string; items: { id?: string; name: string }[]; /** Show a way back to all groups first. */ back?: boolean; onPick: (id?: string) => void }) {
  const { width } = useWindowDimensions(), list = useRef<ScrollViewInstance>(null), spots = useRef<Record<string, number>>({});
  const centre = (animated = true) => { const x = spots.current[on ?? '']; if (x !== undefined) list.current?.scrollTo({ x: Math.max(0, x - width / 2), animated }); };
  useEffect(() => centre(), [on, width]);
  return <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }} onContentSizeChange={() => centre(false)}>
    {items.map((c) => <View key={c.id ?? 'all'} onLayout={({ nativeEvent: { layout: l } }) => { spots.current[c.id ?? ''] = l.x + l.width / 2; if (c.id === on) centre(false); }}><Chip icon={back && !c.id ? ArrowLeft : undefined} on={c.id === on} onPress={() => onPick(c.id)}>{c.name}</Chip></View>)}</ScrollView>;
}
/** All services, two in a row. More come by themselves while scrolling. */
export function Services({ tab }: { tab?: boolean }) {
  const p = useRoute<RouteProp<Pages, 'Services'>>().params, t = useT(), i = useSafeAreaInsets(), { place, setPlace, soon } = usePlace(), cats = useCategories(place?.id);
  const [term, setTerm] = useState(p?.term ?? ''), [cat, setCat] = useState(p?.categoryId), [pulling, setPulling] = useState(false), [choose, setChoose] = useState(false), search = useDebounced(term.trim());
  const all = cats.data ?? [], current = all.find((c) => c.id === cat), root = current?.parentId ?? current?.id, full = (parent: string | null) => all.filter((c) => c.parentId === parent && countIn(all, c) > 0), roots = full(null), kids = root ? full(root) : [];
  // A delivery group shows its shops. Without a search, "All" shows the work we do: things from shops are found inside their shop.
  const shops = !search && !p?.ids && current?.kind === 'goods', visits = all.some((c) => c.kind !== 'goods' && c.serviceCount > 0), stalls = useStalls(root, shops);
  const q = useEndless<Service>('/public/services', { search, categoryId: search ? undefined : cat, ids: p?.ids, locationId: place?.id, kind: !search && !cat && !p?.ids && visits ? 'visit' : undefined }, { on: !shops });
  const filled = Object.keys(useBaskets()).length > 0, list = q.list ?? [], pairs = list.length % 2 ? [...list, null] : list;
  // Nothing at all in their place, rather than nothing for this search.
  const away = soon ?? (place && q.list && !q.isPlaceholderData && !q.total && !search && !cat && !p?.ids ? { name: place.name, nearest: null } : null);
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={!tab} title={p?.ids ? p.name : t('Services')} right={<View style={[row, { backgroundColor: C.gold, borderRadius: R.pill, paddingLeft: 14, paddingRight: 4, minHeight: 34 }]}><Pressable accessibilityRole="button" accessibilityLabel={`${t('Your place')}: ${place?.name ?? t('All places')}`} onPress={() => setChoose(true)} style={{ minHeight: 34, justifyContent: 'center', paddingRight: place ? 2 : 10 }}><T s="small" w="semi" color={C.goldInk}>{place?.name ?? t('All places')}</T></Pressable>{place && <Pressable accessibilityRole="button" accessibilityLabel={t('Remove')} hitSlop={8} onPress={() => setPlace(null)} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}><X size={16} color={C.goldInk} /></Pressable>}</View>}>
      <Input plain icon={Search} placeholder={t('Search plumber, AC, milk, chicken…')} autoFocus={p?.search} returnKeyType="search" value={term} onChangeText={setTerm} /></Head>
    {/* Only one row: the groups, and once inside a group what it holds. */}
    {!p?.ids && roots.length > 0 && !search && <View style={{ paddingTop: 16 }}>{kids.length > 1 && !shops ? <Chips back key={root} on={cat} onPick={setCat} items={[{ name: t('All') }, all.find((c) => c.id === root)!, ...kids]} /> : <Chips key="all" on={root} onPick={setCat} items={[{ name: t('All') }, ...roots]} />}</View>}
    {shops ? stalls.error && !stalls.data ? <Failed error={stalls.error} retry={stalls.refetch} /> : <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: (tab ? 0 : i.bottom) + (filled ? 96 : 24) }}>{!stalls.data ? [1, 2, 3].map((n) => <Skeleton key={n} style={{ height: 230, borderRadius: R.l }} />) : stalls.data.length ? stalls.data.map((x) => <StallCard key={x.id} x={x} />) : <Empty icon={SearchX} title={t('No shops here yet')} />}</ScrollView> : away ? <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: i.bottom + 24 }}><ComingSoon key={away.name ?? 'x'} soon={away} /><Button kind="plain" onPress={() => setPlace(null)} style={{ marginTop: 8 }}>{t('See all services')}</Button></ScrollView> : q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 16 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} style={{ width: '48.5%', height: 172, borderRadius: R.l }} />)}</View>
      : <FlatList data={pairs} numColumns={2} keyExtractor={(s, n) => s?.id ?? `gap-${n}`} renderItem={({ item }) => (item ? <ServiceTile s={item} /> : <View style={{ flex: 1 }} />)} columnWrapperStyle={{ gap: 8 }} contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: (tab ? 0 : i.bottom) + (filled ? 96 : 24), flexGrow: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
        onEndReached={q.more} onEndReachedThreshold={0.8} initialNumToRender={8} windowSize={9} style={{ opacity: q.isPlaceholderData ? 0.5 : 1 }} refreshControl={<RefreshControl refreshing={pulling} colors={[C.navy]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
        ListFooterComponent={!list.length ? undefined : q.isFetchingNextPage ? <ActivityIndicator color={C.navy} style={{ padding: 18 }} /> : <T s="small" center color={C.soft} style={{ paddingVertical: 16 }}>{q.hasNextPage ? t('Showing {n} of {total} services • Scroll for more', { n: list.length, total: q.total }) : t(q.total === 1 ? '{n} service' : '{n} services', { n: q.total })}</T>}
        ListEmptyComponent={<Empty icon={SearchX} title={t('No services match')} action={t('Clear filters')} onPress={() => { setTerm(''); setCat(undefined); setPlace(null); }}>{t('Try a different word, or remove a filter.')}</Empty>} />}
    <BasketBar bottom={tab ? 0 : i.bottom} />
    <WhereSheet open={choose} onClose={() => setChoose(false)} />
  </View>;
}
