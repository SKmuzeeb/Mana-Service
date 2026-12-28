import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { inr } from '../lib/format';
import { useCategories, useEndless, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Booking, Card as Service, Category, Promotion } from '../lib/types';
import { useNotices } from '../shared/account';
import { useGo } from '../shared/nav';
import { useStory } from '../shared/story';
import { Bell, ChevronDown, ChevronRight, MapPin, Search } from '../ui/icons';
import { Card, edge, Failed, Head, Heading, IconButton, Photo, Skeleton, T } from '../ui/kit';
import { PlaceSheet } from '../ui/place';
import { LogoSmall } from '../ui/logo';
import { Slides } from '../ui/slides';
import { C, lift, R, row, shadow } from '../ui/theme';
import { OPEN, ServiceTile, State, when } from './bits';
import { usePlace } from './place';

export const countIn = (all: Category[], c: Category): number => c.serviceCount + all.filter((x) => x.parentId === c.id).reduce((n, x) => n + countIn(all, x), 0);
/** Six kinds of work for the first page: one from every group first, then the next ones. */
function six(all: Category[]) {
  const kids = all.filter((c) => !c.parentId).map((r) => { const k = all.filter((c) => c.parentId === r.id && countIn(all, c) > 0); return k.length ? k : countIn(all, r) > 0 ? [r] : []; }), out: Category[] = [];
  for (let n = 0; out.length < 6 && kids.some((k) => k[n]); n++) for (const k of kids) if (k[n] && out.length < 6) out.push(k[n]!);
  return out;
}
export function Home() {
  const t = useT(), nav = useGo(), { width } = useWindowDimensions(), { user } = useSession(), { place, setPlace } = usePlace(), [choose, setChoose] = useState(false), [pulling, setPulling] = useState(false);
  const cats = useCategories(), home = useGet<{ promotions: Promotion[] }>('/public/home'), popular = useEndless<Service>('/public/services', { popular: true, locationId: place?.id }, { size: 10 }), mine = useEndless<Booking>('/customer/bookings', { status: OPEN, sort: 'soonest' }, { on: !!user, every: 20_000, size: 5 }), notices = useNotices(!!user), story = useStory();
  const third = (width - 32 - 16) / 3, next = user ? mine.list?.[0] : undefined, promos = home.data?.promotions ?? [], wide = Math.min(260, width - 60);
  const pull = () => { setPulling(true); void Promise.all([cats.refetch(), home.refetch(), popular.refetch(), user ? mine.refetch() : null]).finally(() => setPulling(false)); };
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head big>
      <View style={[row, { justifyContent: 'space-between', gap: 12 }]}><LogoSmall /><View style={{ flex: 1, alignItems: 'flex-start' }}><Pressable accessibilityRole="button" accessibilityLabel={`${t('Your place')}: ${place?.name ?? t('Choose your place')}`} hitSlop={6} onPress={() => setChoose(true)} style={[row, { gap: 5, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.pill, paddingHorizontal: 16, minHeight: 38, flexShrink: 1 }]}><MapPin size={18} color={C.gold} /><T s="small" w="semi" color={C.white} numberOfLines={1} style={{ flexShrink: 1 }}>{place?.name ?? t('Choose your place')}</T><ChevronDown size={18} color={C.white} /></Pressable></View>
        <IconButton icon={Bell} label={t('Notifications')} bg={C.glass} color={C.white} dot={!!user && notices.data?.some((n) => !n.readAt)} onPress={() => nav.navigate(user ? 'Notices' : 'SignIn')} /></View>
      <View><T color={C.gold}>{user ? t('Hello, {name}', { name: user.fullName.split(' ')[0]! }) : t('Welcome to Homiwell')}</T><T s="big" w="bold" color={C.white} accessibilityRole="header">{t('What do you need done?')}</T></View>
      <Pressable accessibilityRole="search" accessibilityLabel={t('Search services')} onPress={() => nav.navigate('Services', { search: true })} style={[row, { minHeight: 48, borderRadius: R.m, backgroundColor: C.white, paddingHorizontal: 16, gap: 8 }]}><Search size={20} color={C.navy} /><T color={C.soft} style={{ flex: 1 }}>{t('Search cleaning, plumber, AC…')}</T></Pressable>
    </Head>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 16, gap: 24, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[C.navy]} />}>
      {next && <View style={{ paddingHorizontal: 16 }}><Heading action={t('All bookings')} onPress={() => nav.navigate('Tabs', { screen: 'Bookings' })}>{t('Your next visit')}</Heading>
        <Card label={`${next.serviceName}, ${when(next)}`} onPress={() => nav.navigate('Booking', { id: next.id })} style={[row, { gap: 16, borderLeftWidth: 4, borderLeftColor: C.bronze }]}><View style={{ flex: 1, gap: 4 }}><View style={[row, { gap: 8, flexWrap: 'wrap' }]}><State b={next} /><T s="small" color={C.soft}>{when(next)}</T></View><T s="lead" w="semi">{next.serviceName}</T>{next.price != null && <T s="small" w="semi" color={C.bronze}>{inr(next.total)}{next.advance > 0 && !next.advanceWaiting ? ` • ${t('{amount} advance paid', { amount: inr(next.advance) })}` : ''}</T>}</View><View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.low, alignItems: 'center', justifyContent: 'center' }}><ChevronRight size={20} color={C.navy} /></View></Card></View>}
      <View style={{ paddingHorizontal: 16 }}><Slides items={story} height={Math.round((width - 32) * 0.54)} style={[{ borderRadius: R.l }, lift]} /></View>
      <View style={{ paddingHorizontal: 16 }}><Heading action={t('See all')} onPress={() => nav.navigate('Tabs', { screen: 'Explore' })}>{t('Services')}</Heading>
        {cats.error && !cats.data ? <Failed error={cats.error} retry={cats.refetch} /> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{!cats.data ? [1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} style={{ width: third, height: 116, borderRadius: R.l }} />)
          : six(cats.data).map((x) => <Pressable key={x.id} accessibilityRole="button" onPress={() => nav.navigate('Services', { categoryId: x.id, name: x.name })} style={({ pressed }) => [{ width: third, backgroundColor: C.white, borderRadius: R.l, padding: 4, opacity: pressed ? 0.8 : 1 }, edge, shadow]}><Photo src={x.coverUrl} icon={x.icon} style={{ width: '100%', height: 80 }} /><View style={{ flex: 1, minHeight: 30, justifyContent: 'center', paddingVertical: 4 }}><T s="small" w="semi" center numberOfLines={2} style={{ lineHeight: 17 }}>{x.name}</T></View></Pressable>)}</View>}</View>
      {promos.length > 0 && <View><View style={{ paddingHorizontal: 16 }}><Heading>{t('Offers right now')}</Heading></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 4 }}>{promos.map((p, n) => { const dark = n % 2 === 0, off = p.discountValue != null; return <Pressable key={p.id} accessibilityRole="button" onPress={() => nav.navigate('Services', { ids: p.allServices ? undefined : p.serviceIds.join(','), name: p.name })} style={({ pressed }) => [{ width: wide, minHeight: 104, justifyContent: 'space-between', gap: 10, backgroundColor: dark ? C.navy : C.sand, borderRadius: R.l, padding: 16, borderWidth: 1, borderColor: dark ? C.navy : C.line, opacity: pressed ? 0.85 : 1 }]}>
        {off && <View style={{ alignSelf: 'flex-start', backgroundColor: dark ? C.gold : C.bronze, borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4 }}><T s="tiny" w="semi" color={dark ? C.goldInk : C.white}>{t('Save {amount}', { amount: p.discountType === 'percent' ? `${p.discountValue}%` : inr(p.discountValue) })}</T></View>}<View><T s="lead" w="semi" color={dark ? C.white : C.goldInk}>{p.name}</T><T s="small" color={dark ? C.onNavy : C.goldInk} numberOfLines={2}>{p.minOrder > 0 ? t('On bookings of {amount} or more', { amount: inr(p.minOrder) }) : p.description}</T></View></Pressable>; })}</ScrollView></View>}
      {(!popular.list || popular.list.length > 0) && !popular.error && <View><View style={{ paddingHorizontal: 16 }}><Heading>{place ? t('Often booked in {place}', { place: place.name }) : t('Often booked')}</Heading></View>
        {!popular.list ? <View style={[row, { gap: 8, paddingHorizontal: 16 }]}><Skeleton style={{ width: 200, height: 172, borderRadius: R.l }} /><Skeleton style={{ width: 200, height: 172, borderRadius: R.l }} /></View> : <FlatList horizontal data={popular.list} keyExtractor={(s) => s.id} renderItem={({ item }) => <ServiceTile s={item} width={202} />} onEndReached={popular.more} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6, gap: 8 }} />}</View>}
    </ScrollView>
    <PlaceSheet open={choose} onClose={() => setChoose(false)} value={place} onPick={setPlace} />
  </View>;
}
