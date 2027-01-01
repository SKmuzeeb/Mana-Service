import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../lib/api';
import { clock, inr, price } from '../lib/format';
import { useEndless, useGet } from '../lib/hooks';
import { useT, type T as Say } from '../lib/i18n';
import type { Card as Service, Stall } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { ArrowLeft, Clock, Search, SearchX, Store, Zap } from '../ui/icons';
import { edge, Empty, Failed, Head, IconButton, Input, Loading, Mark, Notice, PhoneBar, Photo, Screen, Skeleton, T, TopShade } from '../ui/kit';
import { C, R, row, shadow } from '../ui/theme';
import { BasketBar, inBasket, Step, useBaskets } from './basket';
import { usePlace } from './place';
import { DAYS } from './service';
import { Tap } from '../ui/motion';

export const useStalls = (categoryId: string | undefined, on = true) => { const { place } = usePlace(); return useGet<Stall[]>('/public/stalls', { categoryId, locationId: place?.id }, { on: on && !!categoryId, every: 60_000 }); };
/** What the customer should know about its hours, in a few words. */
const stuck = (x: Stall) => (x.brings === 'area' ? 'Does not deliver here yet' : x.brings === 'nobody' ? 'No delivery at this hour' : null);
const hours = (x: Stall, t: Say) => (!x.isOpen ? t('Closed for now') : x.openNow && stuck(x) ? t(stuck(x)!) : x.openNow ? t('Open until {time}', { time: clock(x.closesAt) }) : t('Opens at {time}', { time: clock(x.opensAt) }));
const State = ({ x }: { x: Stall }) => { const t = useT(); return <Mark tone={x.openNow && !stuck(x) ? 'green' : x.isOpen ? 'orange' : 'gray'}>{hours(x, t)}</Mark>; };

/** A shop with its photo, a few of the things it sells, and whether it is open. */
export function StallCard({ x }: { x: Stall }) {
  const t = useT(), nav = useGo();
  return <Tap accessibilityRole="button" accessibilityLabel={`${x.name}, ${hours(x, t)}`} onPress={() => nav.navigate('Stall', { id: x.id, name: x.name })} style={[{ backgroundColor: C.white, borderRadius: R.l, overflow: 'hidden' }, edge, shadow]}>
    <View><Photo src={x.photoUrl} icon={x.categoryIcon} round={0} style={{ width: '100%', height: 148, opacity: x.isOpen ? 1 : 0.55 }} /><View style={{ position: 'absolute', left: 10, bottom: 10 }}><State x={x} /></View></View>
    <View style={{ padding: 14, gap: 3 }}><T s="title" w="bold" numberOfLines={2}>{x.name}</T><T color={C.soft} numberOfLines={1}>{x.names.join(', ')}</T><T s="small" w="semi" color={C.bronze}>{[t(x.itemCount === 1 ? '{n} item' : '{n} items', { n: x.itemCount }), x.minOrder > 0 && t('Orders from {amount}', { amount: inr(x.minOrder) })].filter(Boolean).join(' • ')}</T></View></Tap>;
}
/** One thing on the shelf: what it is and costs on the left, its photo and the button on the right. */
const Shelf = memo(function Shelf({ s, open }: { s: Service; open: boolean }) {
  const t = useT(), nav = useGo(), sold = s.inStock === false;
  return <View style={[row, { gap: 14, marginHorizontal: 16, backgroundColor: C.white, borderRadius: R.l, padding: 12, alignItems: 'flex-start' }, edge]}>
    <Tap accessibilityRole="button" accessibilityLabel={`${s.name}, ${price(s.pricing, t)}`} onPress={() => nav.navigate('Service', { slug: s.slug, name: s.name })} style={{ flex: 1, gap: 4, paddingTop: 2 }}><T s="lead" w="semi" numberOfLines={3}>{s.name}</T><T w="bold" color={C.sage}>{price(s.pricing, t)}</T>{!!s.shortDescription && s.shortDescription !== s.name && <T s="small" color={C.soft} numberOfLines={2}>{s.shortDescription}</T>}</Tap>
    <View style={{ width: 118, gap: 8 }}><Photo src={s.thumbnailUrl} icon={s.categoryIcon} style={{ width: 118, height: 88, opacity: sold ? 0.5 : 1 }} />{open && inBasket(s) && <Step s={s} />}</View></View>;
});
export function StallPage() {
  const { id, name } = useRoute<RouteProp<Pages, 'Stall'>>().params, t = useT(), nav = useGo(), i = useSafeAreaInsets(), { place } = usePlace(), filled = Object.keys(useBaskets()).length > 0, [term, setTerm] = useState(''), find = term.trim().toLowerCase();
  const { data: x, error, refetch } = useGet<Stall>(`/public/stalls/${id}`, { locationId: place?.id }, { every: 60_000 }), q = useEndless<Service>('/public/services', { stallId: id, locationId: place?.id, sort: 'name' }, { size: 100 });
  useEffect(() => { q.more(); }, [q.hasNextPage, q.isFetchingNextPage]); // eslint-disable-line -- the whole shelf, so that searching finds everything
  const list = useMemo(() => [...(q.list ?? [])].filter((s) => !find || s.name.toLowerCase().includes(find)).sort((a, b) => Number(a.inStock === false) - Number(b.inStock === false)), [q.list, find]);
  if (error && !x) return <View style={{ flex: 1, backgroundColor: C.bg }}><Head title={name ?? ''} />{error instanceof ApiError && error.status === 404 ? <Empty icon={Store} title={t('This shop does not deliver to you now')} action={t('Back')} onPress={() => nav.goBack()} /> : <Failed error={error} retry={refetch} />}</View>;
  const off = x?.daysOff.map((d) => t(DAYS[d]!)).join(', ');
  const top = <View style={{ gap: 14, paddingBottom: 2 }}><View><Photo src={x?.photoUrl} icon={x?.categoryIcon} round={0} style={{ width: '100%', height: 210 + i.top * 0.5 }} /><TopShade high={i.top + 50} /></View>
    <View style={[{ marginTop: -44, marginHorizontal: 16, backgroundColor: C.white, borderRadius: R.l, padding: 16, gap: 8 }, edge, shadow]}>{!x ? <Skeleton style={{ height: 90 }} /> : <><T s="big" w="bold" accessibilityRole="header">{x.name}</T>{!!x.description && <T color={C.soft}>{x.description}</T>}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}><State x={x} />{x.openNow && !stuck(x) && <View style={[row, { gap: 4 }]}><Zap size={16} color={C.bronze} /><T s="small" w="semi" color={C.bronze}>{t('Instant delivery')}</T></View>}</View><View style={[row, { gap: 6, flexWrap: 'wrap' }]}><Clock size={17} color={C.soft} /><T s="small" color={C.soft}>{`${clock(x.opensAt)} – ${clock(x.closesAt)}`}{off ? ` • ${t('Closed on {days}', { days: off })}` : ''}</T></View>{x.minOrder > 0 && <T s="small" w="semi" color={C.bronze}>{t('Orders from {amount}', { amount: inr(x.minOrder) })}</T>}</>}</View>
    {x && !x.isOpen ? <View style={{ paddingHorizontal: 16 }}><Notice tone="red" title={t('This shop is closed for now')}>{t('You can look around. Please order when it opens again.')}</Notice></View> : x && !x.openNow && <View style={{ paddingHorizontal: 16 }}><Notice tone="amber">{t('It is closed now. You can fill your basket and order when it opens.')}</Notice></View>}
    {x?.openNow && stuck(x) && <View style={{ paddingHorizontal: 16 }}><Notice tone="amber" title={t(stuck(x)!)}>{t('You can look around, but we cannot bring an order to you right now.')}</Notice></View>}
    {(q.list?.length ?? 0) > 6 && <View style={{ paddingHorizontal: 16 }}><Input plain icon={Search} placeholder={t('Search in this shop')} value={term} onChangeText={setTerm} /></View>}</View>;
  return <View style={{ flex: 1, backgroundColor: C.bg }}><PhoneBar light /><FlatList data={list} keyExtractor={(s) => s.id} renderItem={({ item }) => <Shelf s={item} open={!!x?.isOpen} />} extraData={x?.isOpen} ListHeaderComponent={top} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: i.bottom + (filled ? 96 : 24) }}
      ListEmptyComponent={q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <View style={{ paddingHorizontal: 16 }}><Loading rows={4} height={120} /></View> : <Empty icon={SearchX} title={t('No matches')} />} />
    <View style={{ position: 'absolute', top: i.top + 8, left: 16 }}><IconButton icon={ArrowLeft} label={t('Back')} bg={C.white} onPress={() => nav.goBack()} /></View><BasketBar group={id} bottom={i.bottom} /></View>;
}
/** The shops of one delivery group. */
export function Shops() {
  const { id, name } = useRoute<RouteProp<Pages, 'Shops'>>().params, t = useT(), i = useSafeAreaInsets(), q = useStalls(id), list = q.data, filled = Object.keys(useBaskets()).length > 0;
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Screen head={<Head title={name} sub={list?.length ? t(list.length === 1 ? '{n} shop near you' : '{n} shops near you', { n: list.length }) : undefined} />} refresh={q.refetch}>{q.error && !list ? <Failed error={q.error} retry={q.refetch} /> : !list ? <Loading rows={2} height={230} /> : list.length ? list.map((x) => <StallCard key={x.id} x={x} />) : <Empty icon={Store} title={t('No shop delivers here yet')} />}{filled && <View style={{ height: 70 }} />}</Screen><BasketBar bottom={i.bottom} /></View>;
}
