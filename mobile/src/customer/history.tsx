import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { date, inr } from '../lib/format';
import { useEndless, useGet } from '../lib/hooks';
import { spoken, useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Booking, Ticket } from '../lib/types';
import { useGo } from '../shared/nav';
import { History as Clock, Ticket as TicketIcon } from '../ui/icons';
import { Avatar, Badge, Card, Chip, Empty, Failed, Head, Line, Loading, Photo, Screen, Stars, Status, T } from '../ui/kit';
import { C, row } from '../ui/theme';
import { KINDS } from './tickets';

const SHOW = { all: 'completed,cancelled,rejected', done: 'completed', off: 'cancelled,rejected' } as const;
/** What they booked before, and who did the work. */
export function History() {
  const t = useT(), nav = useGo(), { user } = useSession(), [show, setShow] = useState<keyof typeof SHOW>('all'), [pulling, setPulling] = useState(false);
  const q = useEndless<Booking>('/customer/bookings', { status: SHOW[show] }, { on: !!user });
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} over={t('Everything you booked')} title={t('History')} sub={t('What was done, when, and by whom')} />
    {!user ? <Empty icon={Clock} title={t('Sign in to see your bookings')} action={t('Sign in')} onPress={() => nav.navigate('SignIn')} /> : <>
      <View style={[row, { gap: 8, padding: 16, paddingBottom: 0 }]}>{([['all', 'All'], ['done', 'Finished'], ['off', 'Cancelled']] as const).map(([k, name]) => <Chip key={k} on={show === k} onPress={() => setShow(k)}>{t(name)}</Chip>)}</View>
      {q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list || q.isPlaceholderData ? <View style={{ padding: 16 }}><Loading height={150} /></View>
        : <FlatList data={q.list} keyExtractor={(b) => b.id} renderItem={({ item }) => <Past b={item} />} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.navy]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.navy} /> : undefined} ListEmptyComponent={<Empty icon={Clock} title={t('No past bookings')} action={t('Find a service')} onPress={() => nav.navigate('Tabs', { screen: 'Explore' })}>{t('Finished and cancelled bookings will be listed here.')}</Empty>} />}</>}
  </View>;
}
function Past({ b }: { b: Booking }) {
  const t = spoken(useT(), 'customer', b.delivery), nav = useGo(), done = b.status === 'completed';
  return <Card label={`${b.serviceName}, ${date(b.scheduledDate)}`} onPress={() => nav.navigate('Booking', { id: b.id })}>
    <View style={[row, { gap: 14 }]}><Photo src={b.service.thumbnailUrl} icon={b.service.icon} style={{ width: 64, height: 64 }} /><View style={{ flex: 1, gap: 3 }}><T s="lead" w="semi" numberOfLines={2}>{b.serviceName}</T><T s="small" color={C.soft}>{date(b.completedAt ?? b.scheduledDate)}</T><View style={[row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginTop: 3 }]}><Status value={b.status} delivery={b.delivery} />{b.price != null && <T s="lead" w="bold" color={C.navy}>{inr(b.total)}</T>}</View></View></View>
    {(done || !!b.providerName) && <><Line style={{ marginVertical: 12 }} /><View style={[row, { flexWrap: 'wrap', gap: 10 }]}>{b.providerName ? <><Avatar name={b.providerName} size={34} /><View style={{ flexGrow: 1, flexBasis: 130 }}><T s="tiny" color={C.soft}>{t(done ? 'Work done by' : 'Was assigned to')}</T><T w="semi" numberOfLines={1}>{b.providerName}</T></View></> : <T s="small" color={C.soft} style={{ flex: 1 }}>{t('Done by our team')}</T>}
      {done && (b.rating ? <Stars value={b.rating} size={16} /> : <Badge tone="amber">{t('Rate this work')}</Badge>)}</View></>}
  </Card>;
}
/** What they reported, and what we answered. */
export function Tickets() {
  const t = useT(), nav = useGo(), q = useGet<Ticket[]>('/customer/issues');
  return <Screen gap={12} head={<Head over={t('Help')} title={t('Your tickets')} sub={t('Problems you reported, and our answers')} />} refresh={q.refetch}>{q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading height={110} /> : !q.data.length ? <Empty icon={TicketIcon} title={t('No tickets')}>{t('If something goes wrong, open the booking and tap “Report a problem”.')}</Empty>
    : q.data.map((x) => <Card key={x.id} onPress={x.bookingId ? () => nav.navigate('Booking', { id: x.bookingId! }) : undefined} style={{ gap: 8 }}><View style={{ gap: 6 }}><T s="small" w="semi" color={C.bronze}>{t(KINDS.find(([k]) => k === x.kind)?.[1] ?? 'Something else')}</T><Status value={x.status === 'in_progress' ? 'looking' : x.status} /></View><T s="lead" w="semi">{x.subject}</T><T s="small" color={C.soft}>{[x.serviceName, x.bookingCode && `#${x.bookingCode}`, date(x.createdAt)].filter(Boolean).join(' • ')}</T>{!!x.resolution && <><Line style={{ marginVertical: 2 }} /><T s="small" w="semi" color={C.navy}>{t('Our answer')}</T><T>{x.resolution}</T></>}</Card>)}</Screen>;
}
