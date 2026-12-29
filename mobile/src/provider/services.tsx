import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, LayoutAnimation, Pressable, useWindowDimensions, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useCategories, useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Card as Service, Kind } from '../lib/types';
import { Check, ChevronRight, Clock, Plus, Search, SearchX } from '../ui/icons';
import { Button, Confirm, edge, Empty, Failed, Head, Input, Loading, Mark, markInk, Photo, Pill, Segments, T } from '../ui/kit';
import { C, R, row, shadow } from '../ui/theme';
import { toast } from '../ui/toast';
import { offGroups, useProvider } from './bits';

interface Group { id: string; name: string; icon: string; photo: string | null; all: Service[]; list: Service[] }
/** A picture of the work, its name, and in words whether they do it. */
const Offer = memo(function Offer({ s, on, state, press, wide }: { s: Service; on: boolean; state?: string; press: (id: string) => void; wide: number }) {
  const t = useT(), waiting = on && state === 'pending', refused = on && state === 'rejected';
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={s.name} onPress={() => press(s.id)} style={(p) => [{ width: wide, backgroundColor: C.white, borderRadius: R.m, borderWidth: 1.5, borderColor: on ? C.navy : C.line, overflow: 'hidden' }, p.pressed && { opacity: 0.8 }]}>
    <View><Photo src={s.thumbnailUrl} icon={s.categoryIcon} round={0} style={{ width: '100%', height: 92 }} />{on && <View style={{ position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: C.goldBright, alignItems: 'center', justifyContent: 'center' }}><Check size={19} color={C.navy} /></View>}</View>
    <View style={{ flex: 1, padding: 10, gap: 8 }}><T s="small" w="semi" numberOfLines={2} style={{ flex: 1 }}>{s.name}</T>
      <View style={[row, { justifyContent: 'center', gap: 5, minHeight: 34, borderRadius: R.s, paddingHorizontal: 6, backgroundColor: refused ? C.badSoft : waiting ? '#FDEFDA' : on ? '#E4F3E6' : '#E6EEFB' }]}>{waiting ? <Clock size={15} color="#D9820F" /> : on ? <Check size={15} color={refused ? C.bad : '#1F8A3B'} /> : <Plus size={15} color="#2468D2" />}<T s="tiny" w="semi" center numberOfLines={1} color={markInk(refused ? 'red' : waiting ? 'orange' : on ? 'green' : 'blue')} style={{ flexShrink: 1 }}>{t(refused ? 'Not approved' : waiting ? 'Pending' : on ? 'You do this' : 'Add this')}</T></View></View></Pressable>;
});

/** Each kind of work is a card with a photo. It opens to show the services in it, side by side to swipe through. They tap all they do, then save once. */
export function MyServices() {
  const t = useT(), { width } = useWindowDimensions(), { me, error, refetch } = useProvider(), q = useEndless<Service>('/public/services', { sort: 'name' }, { size: 100 }), [term, setTerm] = useState(''), [picked, setPicked] = useState<string[] | null>(null), [open, setOpen] = useState<string | null>(null), cats = useCategories(), covers = new Map((cats.data ?? []).map((c) => [c.id, c.coverUrl]));
  useEffect(() => { q.more(); }, [q.hasNextPage, q.isFetchingNextPage]); // eslint-disable-line -- the whole list is needed to group it
  const off = me ? offGroups(me) : [], mine = me?.services ?? [], ids = mine.map((s) => s.id).join(), now = picked ?? mine.map((s) => s.id), changed = !!picked && (picked.length !== mine.length || mine.some((s) => !picked.includes(s.id))), find = term.trim().toLowerCase();
  const save = useAction(() => api.put<{ added: number; waiting: number }>('/provider/services', { serviceIds: now }), { success: (r) => (r.waiting ? 'Saved. Our office approves new services before jobs ring.' : 'Changes saved'), done: () => { void refetch().then(() => setPicked(null)); } });
  // One person does service work or deliveries, never both. Choosing from the other tab asks first, and then starts a new list.
  const kindOf = new Map<string, Kind>([...mine.map((s) => [s.id, s.kind] as const), ...(q.list ?? []).map((s) => [s.id, s.kind ?? 'visit'] as const)]), doing = now.length ? kindOf.get(now[0]!) : undefined, [seen, setSeen] = useState<Kind | null>(null), tab = seen ?? doing ?? 'visit', [swap, setSwap] = useState<string | null>(null);
  const other = useRef(false); other.current = !!doing && doing !== tab;
  const press = useCallback((id: string) => { if (other.current) return setSwap(id); setPicked((o) => { const l = o ?? (ids ? ids.split(',') : []); return l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; }); }, [ids]);
  const groups = useMemo(() => {
    const out = new Map<string, Group>(), own = (s: Service) => mine.some((m) => m.id === s.id);
    for (const s of q.list ?? []) { if ((s.kind ?? 'visit') !== tab) continue; const g = out.get(s.categoryId) ?? { id: s.categoryId, name: s.categoryName, icon: s.categoryIcon, photo: null, all: [], list: [] }; g.photo ??= s.thumbnailUrl; g.all.push(s); if (!find || `${s.name} ${s.categoryName}`.toLowerCase().includes(find)) g.list.push(s); out.set(g.id, g); }
    return [...out.values()].filter((g) => g.list.length).sort((a, b) => Number(b.all.some(own)) - Number(a.all.some(own)) || a.name.localeCompare(b.name)); // what they already do comes first
  }, [q.list, find, ids, tab]); // eslint-disable-line
  const bad = error ?? q.error, list = useRef<FlatList<Group>>(null), toggle = (id: string, at: number) => { LayoutAnimation.configureNext(LayoutAnimation.create(200, 'easeInEaseOut', 'opacity')); setOpen(open === id ? null : id);
    if (open !== id) setTimeout(() => list.current?.scrollToIndex({ index: at, viewOffset: 12 }), 260); }; // an opened card moves up, so its services are in view
  const tile = (n: number) => (n > 2 ? Math.max(134, Math.round((width - 64) * 0.44)) : Math.round((width - 68) / 2));
  const card = ({ item: g, index }: { item: Group; index: number }) => {
    const on = !!find || open === g.id, chosen = g.all.filter((s) => now.includes(s.id)), state = (s: Service) => mine.find((m) => m.id === s.id)?.status, waiting = chosen.some((s) => state(s) === 'pending'), added = !chosen.some((s) => state(s) === 'approved');
    return <View style={[{ backgroundColor: C.white, borderRadius: R.l, overflow: 'hidden' }, edge, shadow, on && { borderColor: C.gold }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={g.name} accessibilityState={{ expanded: on }} disabled={!!find} onPress={() => toggle(g.id, index)} android_ripple={{ color: 'rgba(15,30,58,0.06)' }} style={[row, { gap: 12, padding: 12, paddingRight: 10 }]}>
        <Photo src={covers.get(g.id) ?? g.photo} icon={g.icon} round={R.m} style={{ width: Math.min(92, Math.round(width * 0.2)), height: 70 }} />
        {/* The name has the whole width to itself, on one line at every phone size, so its label goes under it. */}
        <View style={{ flex: 1, gap: 7 }}><T s="lead" w="bold" color={C.navy} {...(width < 350 && g.name.length > 22 ? { numberOfLines: 2 } : { fit: true })}>{g.name}</T>
        <Mark tone={!chosen.length ? 'blue' : waiting ? 'orange' : added ? 'blue' : 'green'}>{t(!chosen.length ? 'Select' : waiting ? 'Pending' : added ? 'New' : 'Approved')}</Mark></View>
        {!find && <View style={{ transform: [{ rotate: on ? '90deg' : '0deg' }] }}><ChevronRight size={22} color={C.navy} /></View>}</Pressable>
      {on && <View style={{ backgroundColor: C.sandLight, borderTopWidth: 1, borderColor: C.line, padding: 12, gap: 10 }}><View style={{ gap: 7 }}><View style={[row, { justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 10 }]}><T s="small" w="semi" color={C.navy}>{t('Tap the work you do')}</T><T s="small" w="bold" color={C.navy}>{t('{n} of {all} chosen', { n: chosen.length, all: g.all.length })}</T></View><View style={{ height: 6, borderRadius: 3, backgroundColor: C.white, overflow: 'hidden' }}><View style={{ width: `${Math.round((chosen.length / g.all.length) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: '#1F8A3B' }} /></View></View><FlatList horizontal data={g.list} keyExtractor={(s) => s.id} extraData={[now, mine]} renderItem={({ item }) => <Offer s={item} on={now.includes(item.id)} state={state(item)} press={press} wide={tile(g.list.length)} />} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" decelerationRate="fast" snapToAlignment="start" snapToInterval={g.list.length > 2 ? tile(g.list.length) + 10 : undefined} style={{ marginHorizontal: -12 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 12 }} /></View>}</View>;
  };
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} title={t('Services you offer')} right={me ? <Pill>{t('{n} chosen', { n: now.length })}</Pill> : undefined}><Input plain round icon={Search} placeholder={t('Search services')} value={term} onChangeText={setTerm} /></Head>
    {me && q.list && <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}><Segments value={tab} onChange={(k) => { setSeen(k); setOpen(null); }} items={[{ value: 'visit', label: t('Service work') }, { value: 'goods', label: t('Deliveries') }]} /><T s="small" color={C.soft} center>{t(!doing ? 'Choose one of the two. One person cannot do both.' : doing === tab ? (doing === 'goods' ? 'You do deliveries.' : 'You do service work.') : doing === 'goods' ? 'You do deliveries, so you cannot do service work as well.' : 'You do service work, so you cannot deliver as well.')}</T></View>}
    {bad && (!me || !q.list) ? <Failed error={bad} retry={() => Promise.all([refetch(), q.refetch()])} /> : !me || !q.list ? <View style={{ padding: 16 }}><Loading rows={5} height={108} /></View>
      : <FlatList ref={list} onScrollToIndexFailed={() => {}} data={groups} keyExtractor={(g) => g.id} extraData={[now, mine, open]} renderItem={card} keyboardShouldPersistTaps="handled" initialNumToRender={6} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
        ListHeaderComponent={off.length && !find && tab === doing ? <View style={{ gap: 8 }}>{off.map(([g, list]) => <View key={g} style={[{ backgroundColor: C.low, borderRadius: R.l, padding: 14, gap: 6 }, edge]}><View style={[row, { gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }]}><T s="lead" w="bold" color={C.soft}>{g}</T><Mark tone="gray">{t('Switched off for now')}</Mark></View><T s="small" color={C.soft}>{list.join(', ')}</T><T s="small" color={C.soft}>{t('You keep these services. Jobs ring again when our office switches this on.')}</T></View>)}</View> : undefined}
        ListFooterComponent={groups.length ? <T s="small" color={C.soft} center style={{ paddingVertical: 4 }}>{t('Our office approves each service before sending you jobs for it.')}</T> : undefined}
        ListEmptyComponent={<Empty icon={SearchX} title={t('No matches')} />} />}
    {me && q.list && <View style={[row, { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 8 }]}>{changed && <Button kind="line" disabled={save.isPending} onPress={() => { setPicked(null); setSeen(null); }}>{t('Undo')}</Button>}<Button style={{ flex: 1 }} busy={save.isPending} onPress={() => (changed ? save.mutate() : toast('Nothing has changed yet'))}>{t('Save changes')}</Button></View>}
    <Confirm open={!!swap} onClose={() => setSwap(null)} title={t(tab === 'goods' ? 'Change to deliveries?' : 'Change to service work?')} body={t('One person cannot do both. The {n} you chose before are removed when you save, and our office approves the new ones.', { n: now.length })} yes={t('Yes, change')} no={t('Keep as it is')} busy={false} onYes={() => { setPicked([swap!]); setSwap(null); }} />
  </View>;
}
