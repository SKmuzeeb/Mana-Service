import { useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { dayName, today } from '../lib/format';
import { useAction, useEndless } from '../lib/hooks';
import { useT, type T as Say } from '../lib/i18n';
import { useSession } from '../lib/session';
import type { Job, Provider } from '../lib/types';
import { useNotices } from '../shared/account';
import { useGo } from '../shared/nav';
import { useStory } from '../shared/story';
import { Bell, Briefcase, StarFull } from '../ui/icons';
import { Deep, Empty, Failed, Head, IconButton, Loading, T } from '../ui/kit';
import { LogoSmall } from '../ui/logo';
import { Slides } from '../ui/slides';
import { C, R, row } from '../ui/theme';
import { SalaryStrip } from './salary';
import { WalletStrip } from '../shared/wallet';
import { AccountNotice, AlertSetup, JobCard, OfferCard, OffNotice, useOffers, usePosition, useProvider } from './bits';

/** Started jobs first, then missed ones, then one group per day. */
function groups(list: Job[], t: Say) {
  const out = new Map<string, Job[]>(), put = (k: string, j: Job) => out.set(k, [...(out.get(k) ?? []), j]);
  for (const j of list) if (j.status === 'in_progress') put(t('Working on now'), j);
  for (const j of list) if (j.status !== 'in_progress') put(j.scheduledDate < today() ? t('Not started yet') : dayName(j.scheduledDate, t), j);
  return [...out].map(([title, data]) => ({ title, data }));
}
function Taking({ me }: { me: Provider }) {
  const t = useT(), save = useAction((active: boolean) => api.post('/provider/me/activity', { active }), { success: (_r, on) => (on ? 'You are taking new jobs' : 'New jobs are paused') }), on = save.isPending ? !!save.variables : me.status !== 'inactive';
  return <View style={[row, { gap: 14, backgroundColor: on ? C.gold : C.glass, borderWidth: 1, borderColor: on ? C.gold : C.glassLine, borderRadius: R.l, paddingHorizontal: 16, paddingVertical: 12 }]}><View style={{ flex: 1 }}><T s="lead" w="semi" color={on ? C.goldInk : C.white}>{t(on ? 'You are taking new jobs' : 'New jobs are paused')}</T><T s="small" color={on ? C.goldInk : C.onDeep}>{t(on ? 'This phone rings when a job near you comes in.' : 'Turn this on to get jobs again.')}</T></View><Switch accessibilityLabel={t('Take new jobs')} value={on} disabled={save.isPending} onValueChange={(x) => save.mutate(x)} trackColor={{ true: C.sage, false: '#7C8C84' }} thumbColor={C.white} style={{ transform: [{ scale: 1.15 }] }} /></View>;
}
export function Jobs() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), { user } = useSession(), { me, error, refetch } = useProvider(), [pulling, setPulling] = useState(false), notices = useNotices(), story = useStory();
  const can = !!me && ['approved', 'active'].includes(me.status), offers = useOffers(can), near = usePosition(can);
  const q = useEndless<Job>('/provider/bookings', { status: 'provider_assigned,in_progress', sort: 'soonest' }, { every: 20_000 }), ready = q.list && !q.isPlaceholderData;
  return <View style={{ flex: 1, backgroundColor: C.bg }}><SectionList sections={!ready ? [] : groups(q.list!, t)} keyExtractor={(j) => j.id} stickySectionHeadersEnabled={false} renderItem={({ item }) => <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}><JobCard j={item} big={item.status === 'in_progress' || item.id === q.list?.[0]?.id} /></View>} renderSectionHeader={({ section }) => (section.title ? <T s="title" w="bold" style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>{section.title}</T> : null)}
    contentContainerStyle={{ paddingBottom: 30, flexGrow: 1 }} showsVerticalScrollIndicator={false} onEndReached={q.more} onEndReachedThreshold={0.6} refreshControl={<RefreshControl refreshing={pulling} colors={[C.sage]} progressViewOffset={i.top} onRefresh={() => { setPulling(true); void Promise.all([q.refetch(), refetch()]).finally(() => setPulling(false)); }} />}
    ListHeaderComponent={<View style={{ gap: 16, marginBottom: 12 }}><Head>
        <View style={[row, { gap: 12 }]}><LogoSmall /><View style={{ flex: 1 }}><T w="semi" color={C.sage}>{t('Hello, {name}', { name: (me?.fullName ?? user!.fullName).split(' ')[0]! })}</T><T s="big" w="bold" accessibilityRole="header">{t(me?.kind === 'goods' ? 'Your deliveries' : 'Your jobs')}</T></View><IconButton icon={Bell} label={t('Notifications')} bg={C.white} dot={notices.data?.some((n) => !n.readAt)} onPress={() => nav.navigate('Notices')} /></View>
        {me && <Deep style={{ borderRadius: R.xl, padding: 14, gap: 12 }}>{['approved', 'active', 'inactive'].includes(me.status) && <Taking me={me} />}
        <View style={{ flexDirection: 'row', gap: 8 }}>{([['To do', me.stats.upcoming], ['Done', me.stats.completed], ['Rating', me.ratingCount ? Number(me.ratingAvg).toFixed(1) : '–']] as const).map(([a, b]) => <View key={a} style={{ flex: 1, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.m, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' }}>{a === 'Rating' && !!me.ratingCount ? <View style={[row, { gap: 4 }]}><T s="title" w="bold" color={C.white}>{b}</T><StarFull size={17} color={C.goldBright} /></View> : <T s="title" w="bold" color={C.white}>{b}</T>}<T s="tiny" w="semi" color={C.onDeep} fit>{t(a)}</T></View>)}</View></Deep>}</Head>
      <View style={{ paddingHorizontal: 16, gap: 16 }}>{error && !me ? <Failed error={error} retry={refetch} /> : <>{offers.map((o) => <OfferCard key={o.id} o={o} />)}{me && ['approved', 'active', 'inactive'].includes(me.status) && (me.kind === 'goods' ? <SalaryStrip /> : <WalletStrip />)}{me && <AccountNotice me={me} />}{me && <OffNotice me={me} />}{can && <AlertSetup near={near} />}</>}</View></View>}
    ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.sage} /> : undefined}
    ListEmptyComponent={q.error && !q.list ? <Failed error={q.error} retry={q.refetch} /> : !ready ? <View style={{ paddingHorizontal: 16 }}><Loading rows={2} height={120} /></View> : <View style={{ paddingHorizontal: 16, gap: 8 }}><Slides items={story} height={230} style={{ borderRadius: R.l }} /><Empty icon={Briefcase} title={t(me?.kind === 'goods' ? 'No orders right now' : 'No jobs right now')}>{t(me?.kind === 'goods' ? 'Orders you accept, and orders our office gives you, appear here.' : 'Jobs you accept, and jobs our office gives you, appear here.')}</Empty></View>} /><View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: i.top, backgroundColor: C.wash }} /></View>;
}
