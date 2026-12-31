import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inr } from '../lib/format';
import { useCategories, useEndless, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { kept, phone } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Booking, Card as Service, Category, Promotion } from '../lib/types';
import { useNotices } from '../shared/account';
import { useGo } from '../shared/nav';
import { useStory } from '../shared/story';
import { Bell, ChevronDown, ChevronRight, Search } from '../ui/icons';
import { Card, edge, Failed, Heading, IconButton, Photo, Skeleton, T } from '../ui/kit';
import { Banners } from '../ui/banners';
import { LogoSmall } from '../ui/logo';
import { Slides } from '../ui/slides';
import { C, lift, R, row, shadow } from '../ui/theme';
import { BasketBar, useBaskets } from './basket';
import { labelOf, underOf, WhereSheet } from './address';
import { OPEN, ServiceTile, State, when } from './bits';
import { Glow, GroupTabs } from './group-tabs';
import { ComingSoon, usePlace } from './place';
import { StallCard, useStalls } from './stall';

export const countIn = (all: Category[], c: Category): number => c.serviceCount + all.filter((x) => x.parentId === c.id).reduce((n, x) => n + countIn(all, x), 0);
export function Home() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), { width } = useWindowDimensions(), { user } = useSession(), { place, address, soon, lookAround } = usePlace(), [choose, setChoose] = useState(false), [pulling, setPulling] = useState(false), [picked, setPicked] = useState(kept.group ?? '');
  useEffect(lookAround, [lookAround]);
  const cats = useCategories(place?.id), home = useGet<{ promotions: Promotion[] }>('/public/home'), mine = useEndless<Booking>('/customer/bookings', { status: OPEN, sort: 'soonest' }, { on: !!user, every: 20_000, size: 5 }), notices = useNotices(!!user), story = useStory();
  const here = useEndless<Service>('/public/services', { locationId: place?.id }, { on: !!place, size: 1 }), away = soon ?? (place && here.list && !here.isPlaceholderData && !here.total ? { name: place.name, nearest: null } : null);
  const all = cats.data ?? [], tops = all.filter((c) => !c.parentId), full = tops.filter((c) => countIn(all, c) > 0), groups = full.length ? full : tops, group = groups.find((g) => g.id === picked) ?? groups[0];
  const baskets = useBaskets(), next = user ? mine.list?.[0] : undefined, promos = (home.data?.promotions ?? []).filter((p) => p.type !== 'banner' || p.bannerUrl);
  const slides = <View style={{ paddingHorizontal: 16 }}><Slides items={story} height={Math.round((width - 32) * 0.54)} style={[{ borderRadius: R.l }, lift]} /></View>;
  const pull = () => { setPulling(true); void Promise.all([cats.refetch(), home.refetch(), user ? mine.refetch() : null]).finally(() => setPulling(false)); };
  const pick = (id: string) => { setPicked(id); kept.group = id; phone.keep('group', id); }, title = address ? labelOf(address, t) : place?.name ?? t('Choose your place'), line = address ? underOf(address) : t(place ? 'Add your full address' : 'To see what we do near you');
  return <View style={{ flex: 1, backgroundColor: C.bg }}><View style={{ backgroundColor: C.navy, paddingTop: i.top + 10 }}>
      <View style={[row, { paddingHorizontal: 16, gap: 12, paddingBottom: 12 }]}><LogoSmall />
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('Your place')}: ${title}, ${line}`} hitSlop={6} onPress={() => setChoose(true)} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}><View style={[row, { gap: 2 }]}><T s="lead" w="bold" color={C.white} numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T><ChevronDown size={22} color={C.goldBright} /></View><T s="small" color={C.onNavy} numberOfLines={1}>{line}</T></Pressable>
        <IconButton icon={Bell} label={t('Notifications')} bg={C.glass} color={C.white} dot={!!user && notices.data?.some((n) => !n.readAt)} onPress={() => nav.navigate(user ? 'Notices' : 'SignIn')} /></View>
      {group ? <GroupTabs list={groups} value={group.id} onChange={pick} /> : <View style={{ height: 94 }} />}</View>
    <View><Glow /><View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 }}><Pressable accessibilityRole="search" accessibilityLabel={t('Search services')} onPress={() => nav.navigate('Services', { search: true })} style={[row, { minHeight: 50, borderRadius: R.m, backgroundColor: C.white, paddingHorizontal: 16, gap: 10 }, edge, shadow]}><Search size={21} color={C.navy} /><T color={C.soft} numberOfLines={1} style={{ flex: 1 }}>{group ? t('Search in {name} and more', { name: group.name }) : t('Search services')}</T></Pressable></View></View>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8, gap: 24, paddingBottom: Object.keys(baskets).length ? 96 : 32 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[C.navy]} />}>
      {next && <View style={{ paddingHorizontal: 16 }}><Card label={`${t(next.delivery ? 'Your next delivery' : 'Your next visit')}: ${next.serviceName}, ${when(next)}`} onPress={() => nav.navigate('Booking', { id: next.id })} style={[row, { gap: 14, borderLeftWidth: 4, borderLeftColor: C.bronze, paddingVertical: 12 }]}><View style={{ flex: 1, gap: 4 }}><View style={[row, { gap: 8, flexWrap: 'wrap' }]}><State b={next} /><T s="small" color={C.soft}>{next.instant ? t('Coming right away') : when(next)}</T></View><T s="lead" w="semi" numberOfLines={1}>{next.serviceName}</T>{next.price != null && next.advance > 0 && !next.advanceWaiting && <T s="small" w="semi" color={C.bronze}>{`${inr(next.total)} • ${t('{amount} advance paid', { amount: inr(next.advance) })}`}</T>}</View><ChevronRight size={22} color={C.navy} /></Card></View>}
      {away && <View style={{ paddingHorizontal: 16 }}><ComingSoon key={away.name ?? 'x'} soon={away} /></View>}
      {promos.length > 0 && <Banners list={promos} width={width - 32} onOpen={(p) => nav.navigate('Services', { ids: p.allServices ? undefined : p.serviceIds.join(','), name: p.name })} />}
      {cats.error && !cats.data ? <Failed error={cats.error} retry={cats.refetch} /> : !group ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>{[1, 2, 3, 4].map((n) => <Skeleton key={n} style={{ width: (width - 40) / 2, height: 172, borderRadius: R.l }} />)}</View> : group.kind === 'goods' ? <Shops key={group.id} g={group} /> : <Inside key={group.id} g={group} all={all} place={place?.id} width={width} />}
      {(promos.length > 0 || !away) && slides}
    </ScrollView>
    <BasketBar />
    <WhereSheet open={choose} onClose={() => setChoose(false)} />
  </View>;
}
/** The shops of a delivery group. */
function Shops({ g }: { g: Category }) {
  const t = useT(), q = useStalls(g.id), list = q.data;
  return <View style={{ paddingHorizontal: 16, gap: 12 }}><Heading>{t(list?.length === 1 ? '{n} shop near you' : '{n} shops near you', { n: list?.length ?? '' })}</Heading>{q.error && !list ? <Failed error={q.error} retry={q.refetch} /> : !list ? [1, 2].map((n) => <Skeleton key={n} style={{ height: 230, borderRadius: R.l }} />) : list.map((x) => <StallCard key={x.id} x={x} />)}</View>;
}
/** What the chosen group holds: its kinds of work first, then what people book most, or simply everything it sells. */
function Inside({ g, all, place, width }: { g: Category; all: Category[]; place?: string; width: number }) {
  const t = useT(), nav = useGo(), kids = all.filter((c) => c.parentId === g.id && countIn(all, c) > 0), cols = kids.length === 2 || kids.length === 4 ? 2 : 3, third = Math.floor((width - 32 - 8 * (cols - 1)) / cols);
  const q = useEndless<Service>('/public/services', { categoryId: g.id, locationId: place }, { size: 20 }), list = q.isPlaceholderData ? undefined : q.list, seeAll = () => nav.navigate('Services', { categoryId: g.id, name: g.name });
  const show = (list ?? []).slice(0, !kids.length ? 8 : 6), grid = kids.length < 2;
  return <>
    {kids.length > 1 && <View style={{ paddingHorizontal: 16 }}><Heading action={t('See all')} onPress={seeAll}>{g.name}</Heading><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{kids.slice(0, 6).map((x) => <Pressable key={x.id} accessibilityRole="button" onPress={() => nav.navigate('Services', { categoryId: x.id, name: x.name })} style={({ pressed }) => [{ width: third, backgroundColor: C.white, borderRadius: R.l, padding: 4, opacity: pressed ? 0.8 : 1 }, edge, shadow]}><Photo src={x.coverUrl} icon={x.icon} style={{ width: '100%', height: cols === 2 ? 104 : 80 }} /><View style={{ flex: 1, minHeight: 30, justifyContent: 'center', paddingVertical: 4 }}><T s="small" w="semi" center {...(x.name.includes(' ') ? { numberOfLines: 2 } : { fit: true })} style={{ lineHeight: 17 }}>{x.name}</T></View></Pressable>)}</View></View>}
    {q.error && !list ? <Failed error={q.error} retry={q.refetch} /> : !list || show.length > 0 ? <View><View style={{ paddingHorizontal: 16 }}><Heading action={grid && q.total > show.length ? t('See all') : undefined} onPress={seeAll}>{kids.length > 1 ? t('Often booked') : g.name}</Heading></View>
      {!list ? <View style={[row, { gap: 8, paddingHorizontal: 16 }]}><Skeleton style={{ flex: 1, height: 172, borderRadius: R.l }} /><Skeleton style={{ flex: 1, height: 172, borderRadius: R.l }} /></View>
        : grid ? <View style={{ paddingHorizontal: 16, gap: 8 }}>{Array.from({ length: Math.ceil(show.length / 2) }, (_, r) => <View key={r} style={{ flexDirection: 'row', gap: 8 }}><ServiceTile s={show[r * 2]!} />{show[r * 2 + 1] ? <ServiceTile s={show[r * 2 + 1]!} /> : <View style={{ flex: 1 }} />}</View>)}</View>
        : <FlatList horizontal data={list} keyExtractor={(s) => s.id} renderItem={({ item }) => <ServiceTile s={item} width={202} />} onEndReached={q.more} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6, gap: 8 }} />}</View> : null}
  </>;
}
