import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Booking } from '../lib/types';
import { useGo } from '../shared/nav';
import { Receipt } from '../ui/icons';
import { Empty, Failed, Head, Loading } from '../ui/kit';
import { C } from '../ui/theme';
import { BookingCard, OPEN } from './bits';

export function Bookings() {
  const t = useT(), nav = useGo(), { user } = useSession(), [pulling, setPulling] = useState(false);
  const q = useEndless<Booking>('/customer/bookings', { status: OPEN, sort: 'soonest' }, { on: !!user, every: 15_000 });
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} over={t('Your schedule')} title={t('Bookings')} sub={t('Follow your visits and deliveries')} />
    {!user ? <Empty icon={Receipt} title={t('Sign in to see your bookings')} action={t('Sign in')} onPress={() => nav.navigate('SignIn')} /> : q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !q.list || q.isPlaceholderData ? <View style={{ padding: 16 }}><Loading height={112} /></View>
      : <FlatList data={q.list} keyExtractor={(b) => b.id} renderItem={({ item }) => <BookingCard b={item} />} contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.navy]} onRefresh={() => { setPulling(true); void q.refetch().finally(() => setPulling(false)); }} />}
        ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.navy} /> : undefined} ListEmptyComponent={<Empty icon={Receipt} title={t('Nothing booked')} action={t('Find a service')} onPress={() => nav.navigate('Tabs', { screen: 'Explore' })}>{t('When you book a service, you can follow it here.')}</Empty>} />}
  </View>;
}
