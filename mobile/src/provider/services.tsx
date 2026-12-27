import { useEffect, useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useEndless } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Card as Service } from '../lib/types';
import { Search, SearchX } from '../ui/icons';
import { Button, Empty, Failed, Head, Input, Loading, Pill, Status, T, Tick } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { useProvider } from './bits';

/** Tick everything you do, then save once. Nothing is added by a single tap. */
export function MyServices() {
  const t = useT(), { me, error, refetch } = useProvider(), q = useEndless<Service>('/public/services', { sort: 'name' }, { size: 100 }), [term, setTerm] = useState(''), [ticked, setTicked] = useState<string[] | null>(null);
  useEffect(() => { q.more(); }, [q.hasNextPage, q.isFetchingNextPage]); // eslint-disable-line -- the whole list is needed to group it
  const mine = me?.services ?? [], now = ticked ?? mine.map((s) => s.id), changed = !!ticked && (ticked.length !== mine.length || mine.some((s) => !ticked.includes(s.id)));
  const save = useAction(() => api.put<{ added: number; waiting: number }>('/provider/services', { serviceIds: now }), { success: (r) => (r.waiting ? 'Saved. Our office approves new services before jobs ring.' : 'Changes saved'), done: () => { void refetch().then(() => setTicked(null)); } });
  const sections = useMemo(() => {
    const out = new Map<string, Service[]>(), find = term.trim().toLowerCase();
    for (const s of q.list ?? []) if (!find || `${s.name} ${s.categoryName}`.toLowerCase().includes(find)) out.set(s.categoryName, [...(out.get(s.categoryName) ?? []), s]);
    return [...out].sort(([a], [b]) => a.localeCompare(b)).map(([title, data]) => ({ title, data }));
  }, [q.list, term]);
  const bad = error ?? q.error;
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head back={false} title={t('Services you offer')} right={me ? <Pill>{t('{n} chosen', { n: now.length })}</Pill> : undefined}><Input plain icon={Search} placeholder={t('Search services')} value={term} onChangeText={setTerm} /></Head>
    {bad && (!me || !q.list) ? <Failed error={bad} retry={() => Promise.all([refetch(), q.refetch()])} /> : !me || !q.list ? <View style={{ padding: 16 }}><Loading rows={5} height={70} /></View>
      : <SectionList sections={sections} keyExtractor={(s) => s.id} extraData={[now, mine]} stickySectionHeadersEnabled={false} keyboardShouldPersistTaps="handled" initialNumToRender={14} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, flexGrow: 1 }}
        ListHeaderComponent={<T s="small" color={C.soft} style={{ paddingTop: 16 }}>{t('Tick what you can do, then save. Our office approves each service before jobs ring for it.')}</T>}
        renderSectionHeader={({ section }) => <T s="title" w="bold" style={{ paddingTop: 20, paddingBottom: 8 }}>{section.title}</T>}
        renderItem={({ item: s, index, section }) => { const state = mine.find((m) => m.id === s.id)?.status, on = now.includes(s.id), last = index === section.data.length - 1; return <View style={{ backgroundColor: C.white, paddingHorizontal: 16, borderTopLeftRadius: index ? 0 : R.l, borderTopRightRadius: index ? 0 : R.l, borderBottomLeftRadius: last ? R.l : 0, borderBottomRightRadius: last ? R.l : 0, borderWidth: 1, borderBottomWidth: last ? 1 : 0, borderColor: C.line }}><Tick on={on} onPress={() => setTicked(on ? now.filter((x) => x !== s.id) : [...now, s.id])} right={on && state ? <Status value={state} /> : undefined}>{s.name}</Tick></View>; }}
        ListEmptyComponent={<Empty icon={SearchX} title={t('No matches')} />} />}
    {changed && <View style={[row, { backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 16, paddingVertical: 8, gap: 8 }]}><Button kind="line" disabled={save.isPending} onPress={() => setTicked(null)}>{t('Undo')}</Button><Button style={{ flex: 1 }} busy={save.isPending} onPress={() => save.mutate()}>{t('Save {n} services', { n: now.length })}</Button></View>}
  </View>;
}
