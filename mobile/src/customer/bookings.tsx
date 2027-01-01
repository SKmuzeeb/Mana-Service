import { useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, View } from 'react-native';
import { date, dayName, inr, monthYear } from '../lib/format';
import { useEndless } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Booking } from '../lib/types';
import { useGo } from '../shared/nav';
import { CalendarDays, Receipt } from '../ui/icons';
import { Avatar, Badge, Card, Chip, Empty, Failed, Head, Line, Loading, Photo, Segments, Stars, Status, T } from '../ui/kit';
import { Tap } from '../ui/motion';
import { C, R, row } from '../ui/theme';
import { BookingCard, OPEN, VisitCard } from './bits';

const SHOW = { all: 'completed,cancelled,rejected', done: 'completed', off: 'cancelled,rejected' } as const;
type Group = { title: string; data: Booking[] };
/** One heading for each day to come, or for each month gone by. */
const grouped = (list: Booking[], title: (b: Booking) => string) => list.reduce<Group[]>((out, b) => { const k = title(b), last = out.at(-1); if (last?.title === k) last.data.push(b); else out.push({ title: k, data: [b] }); return out; }, []);

/** What is coming, and what was done before, on one page. */
export function Bookings() {
  const t = useT(), nav = useGo(), { user } = useSession(), [tab, setTab] = useState<'next' | 'past'>('next'), [show, setShow] = useState<keyof typeof SHOW>('all'), [pulling, setPulling] = useState(false), past = tab === 'past';
  const coming = useEndless<Booking>('/customer/bookings', { status: OPEN, sort: 'soonest' }, { on: !!user && !past, every: 15_000 }), gone = useEndless<Booking>('/customer/bookings', { status: SHOW[show] }, { on: !!user && past }), q = past ? gone : coming, ready = q.list && !q.isPlaceholderData;
  const find = () => nav.navigate('Tabs', { screen: 'Explore' }), sections = !ready ? [] : past ? grouped(q.list!, (b) => monthYear(b.scheduledDate)) : q.list!.length ? [{ title: '', data: [q.list![0]!] }, ...grouped(q.list!.slice(1), (b) => dayName(b.scheduledDate, t))] : [];
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head flat back={false} title={t('Bookings')}>{user ? <View style={{ gap: 12 }}><Segments value={tab} onChange={setTab} items={[{ value: 'next', label: t('Coming up') }, { value: 'past', label: t('Past') }]} />
      {past && <View style={[row, { gap: 8 }]}>{([['all', 'All'], ['done', 'Finished'], ['off', 'Cancelled']] as const).map(([k, name]) => <Chip key={k} sub on={show === k} onPress={() => setShow(k)}>{t(name)}</Chip>)}</View>}</View> : undefined}</Head>
    {!user ? <Empty icon={Receipt} title={t('Sign in to see your bookings')} action={t('Sign in')} onPress={() => nav.navigate('SignIn')} /> : q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !ready ? <View style={{ padding: 16 }}><Loading height={past ? 150 : 210} /></View>
      : <SectionList key={tab} sections={sections} keyExtractor={(b) => b.id} stickySectionHeadersEnabled={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24, flexGrow: 1 }} renderSectionHeader={({ section }) => (section.title ? <T s="title" w="bold" accessibilityRole="header" style={{ paddingTop: 10, paddingBottom: 10 }}>{section.title}</T> : null)}
        renderItem={({ item, section }) => <View style={{ paddingBottom: 12 }}>{past ? <Past b={item} /> : section.title ? <BookingCard b={item} /> : <VisitCard b={item} />}</View>} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.sage]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.sage} /> : undefined} ListEmptyComponent={past ? <Empty icon={Receipt} title={t('No past bookings')} action={t('Find a service')} onPress={find}>{t('Finished and cancelled bookings will be listed here.')}</Empty> : <Empty icon={Receipt} title={t('Nothing booked')} action={t('Find a service')} onPress={find}>{t('When you book a service, you can follow it here.')}</Empty>} />}
  </View>;
}
/** What was done, by whom, how it was, and the way to have it again. */
function Past({ b }: { b: Booking }) {
  const t = spoken(useT(), 'customer', b.delivery), nav = useGo(), done = b.status === 'completed';
  return <Card label={`${b.serviceName}, ${date(b.scheduledDate)}`} onPress={() => nav.navigate('Booking', { id: b.id })} style={{ padding: 12 }}>
    <View style={[row, { gap: 14 }]}><Photo src={b.service.thumbnailUrl} icon={b.service.icon} style={{ width: 92, height: 92, opacity: done ? 1 : 0.6 }} /><View style={{ flex: 1, gap: 4 }}><T s="lead" w="bold" numberOfLines={2}>{b.serviceName}</T><T s="small" color={C.soft}>{[date(b.scheduledDate), b.price != null && inr(b.total)].filter(Boolean).join(' • ')}</T><View style={{ marginTop: 2 }}><Status value={b.status} delivery={b.delivery} /></View></View></View>
    {(done || !!b.providerName) && <><Line style={{ marginVertical: 11 }} /><View style={[row, { flexWrap: 'wrap', gap: 10 }]}>{b.providerName ? <><Avatar name={b.providerName} size={36} /><View style={{ flexGrow: 1, flexBasis: 110 }}><T s="tiny" color={C.soft}>{t(done ? 'Work done by' : 'Was assigned to')}</T><T w="semi" numberOfLines={1}>{b.providerName}</T></View></> : <T s="small" color={C.soft} style={{ flex: 1 }}>{t('Done by our team')}</T>}
      {done && (b.rating ? <Stars value={b.rating} size={16} /> : <Badge tone="amber">{t('Rate this work')}</Badge>)}</View></>}
    {done && !b.delivery && b.service.published && <Tap accessibilityRole="button" onPress={() => nav.navigate('Book', { slug: b.service.slug })} style={[row, { justifyContent: 'center', gap: 7, marginTop: 12, minHeight: 42, borderRadius: R.s, backgroundColor: C.tint }]}><CalendarDays size={17} color={C.sage} /><T s="small" w="semi" color={C.sage}>{t('Book again')}</T></Tap>}
  </Card>;
}
