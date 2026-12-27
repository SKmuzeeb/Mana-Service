import { useState } from 'react';
import { View } from 'react-native';
import { useEndless, useDebounced } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Ref } from '../lib/types';
import { MapPin, Search, SearchX } from './icons';
import { Card, Empty, Failed, Field, Input, Loading, Pick, Sheet, Slot, T } from './kit';
import { C, row } from './theme';

type Place = { id: string; name: string; type: string; within: string | null; pincode: string | null };
/** The places where we work. A search box appears once there are many. */
export function PlaceSheet({ open, onClose, onPick, value }: { open: boolean; onClose: () => void; onPick: (r: Ref) => void; value?: Ref | null }) {
  const t = useT(), [term, setTerm] = useState(''), search = useDebounced(term);
  const q = useEndless<Place>('/public/locations', { type: 'village,town,city,locality', search }, { on: open, size: 50 });
  return <Sheet open={open} onClose={onClose} title={t('Where do you live?')}><View style={{ gap: 12 }}>
    {(term !== '' || q.total > 6) && <Input icon={Search} placeholder={t('Search by name or PIN code')} value={term} onChangeText={setTerm} />}
    {q.error ? <Failed error={q.error} retry={q.refetch} /> : !q.list ? <Loading rows={2} height={72} /> : !q.list.length ? <Empty icon={SearchX} title={t('No matches')} /> : q.list.map((p) => <Card key={p.id} label={p.name} onPress={() => { onPick({ id: p.id, name: p.name }); onClose(); }} style={[row, { gap: 14, borderColor: value?.id === p.id ? C.navy : C.line, padding: 14 }]}><MapPin size={22} color={C.navy} /><View style={{ flex: 1 }}><T w="semi">{p.name}</T><T s="small" color={C.faint}>{[p.within, p.pincode].filter(Boolean).join(' · ')}</T></View></Card>)}
  </View></Sheet>;
}
/** With only a few places they are boxes side by side, otherwise a list opens. */
export function PlacePick({ value, onChange, error, need, name = 'Your place', boxes }: { value: Ref | null; onChange: (r: Ref) => void; error?: string; need?: boolean; name?: string; boxes?: boolean }) {
  const t = useT(), [open, setOpen] = useState(false), q = useEndless<Place>('/public/locations', { type: 'village,town,city,locality', search: '' }, { on: !!boxes, size: 50 });
  if (boxes && q.list && q.list.length > 1 && q.list.length <= 4) return <Field name={name} need={need} error={error}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{q.list.map((p) => <View key={p.id} style={{ flexBasis: '47%', flexGrow: 1 }}><Slot high={46} icon={MapPin} on={value?.id === p.id} onPress={() => onChange({ id: p.id, name: p.name })}>{p.name}</Slot></View>)}</View></Field>;
  return <><Pick name={name} need={need} error={error} value={value?.name} placeholder={t('Choose your place')} onPress={() => setOpen(true)} /><PlaceSheet open={open} onClose={() => setOpen(false)} value={value} onPick={onChange} /></>;
}
