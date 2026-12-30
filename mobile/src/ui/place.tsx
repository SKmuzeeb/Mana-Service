import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { useEndless, useDebounced } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { isOwner, locate, mayLocate, phone } from '../lib/phone';
import type { Near, Ref, Soon } from '../lib/types';
import { ChevronRight, LocateFixed, MapPin, Search, SearchX } from './icons';
import { Card, Empty, Failed, Field, Input, Loading, Pick, Sheet, Slot, T } from './kit';
import { C, R, row } from './theme';
import { toast } from './toast';

type Place = { id: string; name: string; type: string; within: string | null; pincode: string | null };
/** Finds the place they are in. The position is sent once to compare it, and we do not keep it. */
export function useDetect(found: (p: Ref) => void, away?: (s: Soon) => void) {
  const t = useT(), [busy, setBusy] = useState(false);
  const detect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const spot = await locate();
      if (!spot) { if (await mayLocate()) { toast('Your phone could not find where you are. Turn on location and try again.', 'bad'); phone.allow('gps'); } return; }
      const r = await api.post<Near>('/public/locations/near', spot);
      if (r.place) { found(r.place); toast(t('You are in {place}', { place: r.place.name })); } else if (away) away({ name: r.nearName, nearest: r.nearest, ...spot }); else toast('Homiwell is not in your area yet. Please choose your place.', 'bad');
    } catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); }
  };
  return { busy, detect };
}
/** The places where we work. A search box appears once there are many. */
export function PlaceSheet({ open, onClose, onPick, onAway, value, title, top }: { open: boolean; onClose: () => void; onPick: (r: Ref) => void; /** They are where we do not work yet. */ onAway?: (s: Soon) => void; value?: Ref | null; title?: string; /** Shown before the list of places. */ top?: ReactNode }) {
  const t = useT(), [term, setTerm] = useState(''), search = useDebounced(term), { busy, detect } = useDetect((p) => { onPick(p); onClose(); }, onAway && ((s) => { onAway(s); onClose(); }));
  const q = useEndless<Place>('/public/locations', { type: 'village,town,city,locality', search }, { on: open, size: 50 });
  useEffect(() => { if (!open) setTerm(''); }, [open]);
  return <Sheet open={open} onClose={onClose} title={title ?? t('Choose your place')}><View style={{ gap: 12 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ busy }} disabled={busy} onPress={() => void detect()} style={({ pressed }) => [row, { gap: 14, backgroundColor: C.navy, borderRadius: R.l, padding: 16, opacity: pressed ? 0.85 : 1 }]}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>{busy ? <ActivityIndicator color={C.goldInk} /> : <LocateFixed size={22} color={C.goldInk} />}</View><View style={{ flex: 1 }}><T s="lead" w="semi" color={C.white}>{t(busy ? 'Finding you…' : 'Detect my location')}</T><T s="small" color={C.onNavy}>{t(isOwner ? 'We find the place of your shop.' : 'We show the services in your area.')}</T></View><ChevronRight size={22} color={C.gold} /></Pressable>
    {top}
    <T s="small" w="semi" color={C.soft} style={{ marginTop: 4 }}>{t(top ? 'Or look at another place' : 'Or choose your place')}</T>
    {(term !== '' || q.total > 6) && <Input icon={Search} placeholder={t('Search by name or PIN code')} value={term} onChangeText={setTerm} />}
    {q.error ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <Loading rows={2} height={72} /> : !q.list.length ? <Empty icon={SearchX} title={t('No matches')} action={onAway && term.trim() ? t('My place is not here') : undefined} onPress={onAway && (() => { onAway({ name: term.trim(), nearest: null }); onClose(); })} /> : q.list.map((p) => <Card key={p.id} label={p.name} onPress={() => { onPick({ id: p.id, name: p.name }); onClose(); }} style={[row, { gap: 14, borderColor: value?.id === p.id ? C.navy : C.line, padding: 14 }]}><MapPin size={22} color={C.navy} /><View style={{ flex: 1 }}><T w="semi">{p.name}</T><T s="small" color={C.faint}>{[p.within, p.pincode].filter(Boolean).join(' · ')}</T></View></Card>)}
    {onAway && !!q.list?.length && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { onAway({ name: null, nearest: null }); onClose(); }} style={{ alignSelf: 'center', paddingVertical: 8 }}><T s="small" w="semi" color={C.bronze}>{t('My place is not here')}</T></Pressable>}
  </View></Sheet>;
}
/** With only a few places they are boxes side by side, otherwise a list opens. */
export function PlacePick({ value, onChange, error, need, name = 'Your place', boxes }: { value: Ref | null; onChange: (r: Ref) => void; error?: string; need?: boolean; name?: string; boxes?: boolean }) {
  const t = useT(), [open, setOpen] = useState(false), q = useEndless<Place>('/public/locations', { type: 'village,town,city,locality', search: '' }, { on: !!boxes, size: 50 });
  if (boxes && q.list && q.list.length > 1 && q.list.length <= 4) return <Field name={name} need={need} error={error}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{q.list.map((p) => <View key={p.id} style={{ flexBasis: '47%', flexGrow: 1 }}><Slot high={46} icon={MapPin} on={value?.id === p.id} onPress={() => onChange({ id: p.id, name: p.name })}>{p.name}</Slot></View>)}</View></Field>;
  return <><Pick name={name} need={need} error={error} value={value?.name} placeholder={t('Choose your place')} onPress={() => setOpen(true)} /><PlaceSheet open={open} onClose={() => setOpen(false)} value={value} onPick={onChange} /></>;
}
