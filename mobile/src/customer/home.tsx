import { useEffect, useState } from 'react';
import { FlatList, Image, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inr } from '../lib/format';
import { useCategories, useConfig, useEndless, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Booking, Card as Service, Category, Promotion } from '../lib/types';
import { useNotices } from '../shared/account';
import { useGo } from '../shared/nav';
import { Bell, ChevronDown, ChevronRight, IndianRupee, Password, Search, ShieldCheck, type Icon } from '../ui/icons';
import { Card, edge, Failed, Heading, IconButton, Photo, PhoneBar, Skeleton, T, WASH } from '../ui/kit';
import { Banners } from '../ui/banners';
import { LogoSmall } from '../ui/logo';
import { photos } from '../ui/photos';
import { welcome } from '../ui/pictures';
import { C, lift, R, row, shadow } from '../ui/theme';
import { BasketBar, useBaskets } from './basket';
import { labelOf, underOf, WhereSheet } from './address';
import { OPEN, ServiceTile, State, when } from './bits';
import { ComingSoon, usePlace } from './place';
import { Tap } from '../ui/motion';

export const countIn = (all: Category[], c: Category): number => c.serviceCount + all.filter((x) => x.parentId === c.id).reduce((n, x) => n + countIn(all, x), 0);
export function Home() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), { width } = useWindowDimensions(), { user } = useSession(), { place, address, soon, lookAround } = usePlace(), [choose, setChoose] = useState(false), [pulling, setPulling] = useState(false);
  useEffect(lookAround, [lookAround]);
  const cats = useCategories(place?.id), home = useGet<{ promotions: Promotion[] }>('/public/home'), mine = useEndless<Booking>('/customer/bookings', { status: OPEN, sort: 'soonest' }, { on: !!user, every: 20_000, size: 5 }), notices = useNotices(!!user);
  const here = useEndless<Service>('/public/services', { locationId: place?.id }, { on: !!place, size: 1 }), away = soon ?? (place && here.list && !here.isPlaceholderData && !here.total ? { name: place.name, nearest: null } : null);
  const often = useEndless<Service>('/public/services', { kind: 'visit', locationId: place?.id }, { size: 12 }), picks = often.isPlaceholderData ? undefined : often.list;
  const all = cats.data ?? [], tops = all.filter((c) => !c.parentId), full = tops.filter((c) => countIn(all, c) > 0), groups = full.length ? full : tops;
  // Kinds of work are shown at once. A group without kinds stands for itself.
  const help = groups.filter((g) => g.kind !== 'goods').flatMap((g) => { const kids = all.filter((c) => c.parentId === g.id && countIn(all, c) > 0); return kids.length > 1 ? kids : [g]; }), bring = groups.filter((g) => g.kind === 'goods');
  const c = useConfig(), baskets = useBaskets(), next = user ? mine.list?.[0] : undefined, promos = (home.data?.promotions ?? []).filter((p) => p.type !== 'banner' || p.bannerUrl), third = Math.floor((width - 32 - 20) / 3);
  const pull = () => { setPulling(true); void Promise.all([cats.refetch(), home.refetch(), often.refetch(), user ? mine.refetch() : null]).finally(() => setPulling(false)); };
  const title = address ? labelOf(address, t) : place?.name ?? t('Choose your place'), line = address ? underOf(address) : t(place ? 'Add your full address' : 'To see what we do near you');
  return <View style={[{ flex: 1 }, WASH]}><PhoneBar />
    <View style={[row, { paddingTop: i.top + 10, paddingHorizontal: 16, gap: 12, paddingBottom: 10 }]}><LogoSmall />
      <Tap accessibilityRole="button" accessibilityLabel={`${t('Your place')}: ${title}, ${line}`} hitSlop={6} onPress={() => setChoose(true)} style={{ flex: 1 }}><View style={[row, { gap: 2 }]}><T s="lead" numberOfLines={1} style={{ flexShrink: 1 }}>{title}</T><ChevronDown size={20} color={C.sage} /></View><T s="small" color={C.soft} numberOfLines={1}>{line}</T></Tap>
      <IconButton icon={Bell} label={t('Notifications')} bg={C.white} dot={!!user && notices.data?.some((n) => !n.readAt)} onPress={() => nav.navigate(user ? 'Notices' : 'SignIn')} /></View>
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 2, gap: 22, paddingBottom: Object.keys(baskets).length ? 96 : 32 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[C.sage]} />}>
      <Welcome name={user?.fullName} width={width} />
      {promos.length > 0 && <Banners list={promos} width={width - 32} onOpen={(p) => nav.navigate('Services', { ids: p.allServices ? undefined : p.serviceIds.join(','), name: p.name })} />}
      {!!c?.inviteReward && <InviteStrip amount={c.inviteReward} onPress={() => nav.navigate(user ? 'Invite' : 'SignUp')} />}
      {next && <View style={{ paddingHorizontal: 16 }}><Card label={`${t(next.delivery ? 'Your next delivery' : 'Your next visit')}: ${next.serviceName}, ${when(next)}`} onPress={() => nav.navigate('Booking', { id: next.id })} style={[row, { gap: 14, padding: 12 }]}><Photo src={next.service.thumbnailUrl} icon={next.service.icon} style={{ width: 64, height: 64 }} /><View style={{ flex: 1, gap: 4 }}><View style={[row, { gap: 8, flexWrap: 'wrap' }]}><State b={next} /><T s="small" color={C.soft}>{next.instant ? t('Coming right away') : when(next)}</T></View><T s="lead" numberOfLines={1}>{next.serviceName}</T>{next.price != null && next.advance > 0 && !next.advanceWaiting && <T s="small" w="semi" color={C.bronze}>{`${inr(next.total)} • ${t('{amount} advance paid', { amount: inr(next.advance) })}`}</T>}</View><ChevronRight size={22} color={C.sage} /></Card></View>}
      {away && <View style={{ paddingHorizontal: 16 }}><ComingSoon key={away.name ?? 'x'} soon={away} /></View>}
      {cats.error && !cats.data ? <Failed error={cats.error} retry={cats.refetch} /> : !groups.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 }}>{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} style={{ width: third, height: 116, borderRadius: R.l }} />)}</View> : <>
        {help.length > 0 && <View style={{ paddingHorizontal: 16 }}><Heading action={t('See all')} onPress={() => nav.navigate('Tabs', { screen: 'Explore' })}>{t('Help at home')}</Heading><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{help.slice(0, 9).map((c) => <Kind key={c.id} c={c} width={third} onPress={() => nav.navigate('Services', { categoryId: c.id, name: c.name })} />)}</View></View>}
        {bring.length > 0 && <View style={{ paddingHorizontal: 16 }}><Heading>{t('Bring to my home')}</Heading><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{bring.map((c) => <Kind key={c.id} c={c} width={bring.length === 2 || bring.length === 4 ? Math.floor((width - 42) / 2) : third} onPress={() => nav.navigate('Shops', { id: c.id, name: c.name })} />)}</View></View>}</>}
      {!!picks?.length && <View><View style={{ paddingHorizontal: 16 }}><Heading>{t('Often booked')}</Heading></View><FlatList horizontal data={picks} keyExtractor={(s) => s.id} renderItem={({ item }) => <ServiceTile s={item} width={202} />} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6, gap: 10 }} /></View>}
      {help.length > 0 && <Promises />}
    </ScrollView>
    <BasketBar />
    <WhereSheet open={choose} onClose={() => setChoose(false)} />
  </View>;
}
/** A warm home in the light of our lamp, a kind word, and the search. */
function Welcome({ name, width }: { name?: string; width: number }) {
  const t = useT(), nav = useGo(), h = new Date().getHours(), hello = t(h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'), high = Math.round((width - 32) * 0.68), arch = Math.round((width - 32) * 0.38);
  return <View style={{ paddingHorizontal: 16 }}><View style={[{ height: high, borderTopLeftRadius: arch, borderTopRightRadius: arch, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', backgroundColor: C.mid }, lift]}><Image source={welcome} fadeDuration={0} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(255,205,120,0.38), rgba(255,205,120,0) 42%), linear-gradient(to bottom, rgba(11,42,28,0.16) 20%, rgba(11,42,28,0.92) 88%)' }} />
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 42, alignItems: 'center', gap: 2 }}><T s="lead" center color="#FFD08A" numberOfLines={1} style={{ textShadowColor: 'rgba(11,42,28,0.7)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } }}>{name ? `${hello}, ${name.split(' ')[0]}` : hello}</T><T s="huge" center color={C.white} accessibilityRole="header">{t('You rest.\nWe’ll do the rest.')}</T></View></View>
    <Tap accessibilityRole="search" accessibilityLabel={t('Search services')} onPress={() => nav.navigate('Services', { search: true })} style={[row, { marginTop: -30, marginHorizontal: 14, minHeight: 60, borderRadius: 30, backgroundColor: C.white, borderWidth: 2, borderColor: C.sage, paddingLeft: 20, paddingRight: 6, gap: 12 }, lift]}><T s="lead" numberOfLines={1} style={{ flex: 1 }}>{t('What do you need help with?')}</T><View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.mango, alignItems: 'center', justifyContent: 'center' }}><Search size={23} color={C.mangoInk} /></View></Tap></View>;
}
/** One simple button: a photo and a name. */
const Kind = ({ c, width, onPress }: { c: Category; width: number; onPress: () => void }) => <Tap accessibilityRole="button" accessibilityLabel={c.name} onPress={onPress} style={[{ width, backgroundColor: C.white, borderRadius: R.l, padding: 5 }, edge, shadow]}><Photo src={c.coverUrl} icon={c.icon} style={{ width: '100%', height: Math.min(112, Math.round(width * 0.68)) }} /><View style={{ flex: 1, minHeight: 36, justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 2 }}><T s="small" w="semi" center {...(c.name.includes(' ') ? { numberOfLines: 3 } : { fit: true })}>{c.name}</T></View></Tap>;
/** Money for bringing a friend: the amount is the largest word. */
const InviteStrip = ({ amount, onPress }: { amount: number; onPress: () => void }) => { const t = useT(); return <View style={{ paddingHorizontal: 16 }}><Card label={t('Invite a friend, get {amount}', { amount: inr(amount) })} onPress={onPress} style={[row, { gap: 14, padding: 12, backgroundColor: C.sandLight, borderColor: '#F2DFBF' }]}><Image source={photos.party} fadeDuration={0} style={{ width: 72, height: 72, borderRadius: R.m }} /><View style={{ flex: 1 }}><T s="title" color={C.ink}>{t('Invite a friend, get {amount}', { amount: inr(amount) })}</T><T s="small" color={C.soft}>{t('It comes to your wallet for your next booking.')}</T></View><ChevronRight size={22} color={C.sage} /></Card></View>; };
/** What we promise with every visit. */
function Promises() {
  const t = useT(), c = useConfig(), list: [Icon, string][] = [[IndianRupee, t('See the price before you book')], [Password, t('Work starts only with your code')]];
  if (c?.redoDays) list.unshift([ShieldCheck, t('Free redo for {n} days', { n: c.redoDays })]);
  return <View style={{ marginHorizontal: 16, backgroundColor: C.white, borderRadius: R.l, paddingVertical: 16, paddingHorizontal: 8, flexDirection: 'row' }}>{list.map(([I, text], n) => <View key={text} style={{ flex: 1, alignItems: 'center', gap: 8, paddingHorizontal: 8, borderLeftWidth: n ? 1 : 0, borderColor: 'rgba(47,122,90,0.18)' }}><I size={26} color={C.sage} /><T s="small" w="semi" center color={C.tintInk}>{text}</T></View>)}</View>;
}
