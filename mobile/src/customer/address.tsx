import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { phoneText } from '../lib/format';
import { cleanPhone, need, phoneError, useAction, useForm, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { locate } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Address, Ref } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { Briefcase, Check, CircleCheck, House, LocateFixed, MapPin, Plus, Trash, User, X, type Icon } from '../ui/icons';
import { Button, Card, Chip, Confirm, Dot, Empty, Failed, Field, H, Head, IconButton, Input, Loading, Notice, Screen, Segments, T } from '../ui/kit';
import { PlacePick, PlaceSheet } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { usePlace } from './place';

const LABELS = ['Home', 'Work', 'Parents'];
const iconOf = (a: Address): Icon => (a.label === 'Home' ? House : a.label === 'Work' ? Briefcase : a.contactName ? User : MapPin);
/** In one line: the street, then the place. */
export const lineOf = (a: Address) => [a.address, a.place].filter(Boolean).join(', ');
export const useAddresses = () => { const { user } = useSession(); return useGet<Address[]>('/customer/addresses', {}, { on: !!user }); };
export const labelOf = (a: Address, t: (k: string) => string) => (LABELS.includes(a.label) ? t(a.label) : a.label);

export function AddressRow({ a, on, onPress, right }: { a: Address; on?: boolean; onPress: () => void; right?: React.ReactNode }) {
  const t = useT();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={`${labelOf(a, t)}, ${lineOf(a)}`} onPress={onPress} style={({ pressed }) => [row, { gap: 12, backgroundColor: on ? C.sandLight : C.white, borderWidth: on ? 1.5 : 1, borderColor: on ? C.navy : C.line, borderRadius: R.l, padding: 14, opacity: pressed ? 0.8 : 1 }]}><Dot icon={iconOf(a)} tone="amber" /><View style={{ flex: 1, gap: 2 }}><T s="lead" w="semi" color={C.navy}>{labelOf(a, t)}</T><T s="small" color={C.soft} numberOfLines={2}>{lineOf(a)}</T>{!!a.contactName && <T s="small" w="semi" color={C.bronze} numberOfLines={1}>{`${a.contactName} • ${phoneText(a.contactPhone)}`}</T>}</View>{right ?? (on && <Check size={22} color={C.navy} />)}</Pressable>;
}
/** Where should we come: this place, a saved address, a new one, or another town to look around. */
export function WhereSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(), nav = useGo(), { user } = useSession(), { place, address, setPlace, setSoon, choose } = usePlace(), q = useAddresses();
  return <PlaceSheet open={open} onClose={onClose} value={address ? null : place} onPick={setPlace} onAway={setSoon} title={t('Where should we come?')} top={<View style={{ gap: 10 }}>
    {!!q.data?.length && <><T s="small" w="semi" color={C.soft}>{t('Saved addresses')}</T>{q.data.map((a) => <AddressRow key={a.id} a={a} on={a.id === address?.id} onPress={() => { choose(a); onClose(); }} />)}</>}
    <Pressable accessibilityRole="button" onPress={() => { onClose(); nav.navigate(user ? 'Address' : 'SignIn', undefined as never); }} style={({ pressed }) => [row, { gap: 12, minHeight: 60, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.bronze, borderRadius: R.l, paddingHorizontal: 14, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><Plus size={22} color={C.goldInk} /></View><View style={{ flex: 1 }}><T s="lead" w="semi" color={C.navy}>{t('Add address')}</T><T s="small" color={C.soft}>{t('Yours, or of someone you book for')}</T></View></Pressable></View>} />;
}
/** A new address, or a change of one. It can belong to somebody else, whom the provider then calls. */
export function AddressPage() {
  const id = useRoute<RouteProp<Pages, 'Address'>>().params?.id, q = useAddresses(), t = useT(), old = q.data?.find((a) => a.id === id);
  if (id && !old) return <Screen head={<Head title={t('Address')} />}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading rows={3} height={90} />}</Screen>;
  return <AddressForm old={old} first={!q.data?.length} />;
}
function AddressForm({ old, first }: { old?: Address; first: boolean }) {
  const t = useT(), nav = useGo(), { place, choose } = usePlace(), q = useAddresses(), [finding, setFinding] = useState(false);
  const f = useForm({ who: (old?.contactName ? 'other' : 'me') as 'me' | 'other', label: old ? (LABELS.includes(old.label) ? old.label : 'Other') : first ? 'Home' : '', own: old && !LABELS.includes(old.label) ? old.label : '', name: old?.contactName ?? '', phone: old?.contactPhone ?? '', place: (old ? { id: old.locationId, name: old.place } : place) as Ref | null, address: old?.address ?? '', landmark: old?.landmark ?? '', spot: (old?.latitude != null && old.longitude != null ? { latitude: old.latitude, longitude: old.longitude } : null) as { latitude: number; longitude: number } | null },
    (v) => ({ name: v.who === 'other' ? need(v.name, 'Enter their name') : undefined, phone: v.who === 'other' ? phoneError(v.phone) : undefined, place: v.place ? undefined : 'Choose your village, town or city', address: v.address.trim().length < 5 ? 'Enter your house number and street' : undefined, label: v.label ? undefined : 'Choose a name for this address', own: v.label === 'Other' ? need(v.own, 'Enter a name for this address') : undefined }),
    async (v) => {
      const other = v.who === 'other', body = { label: v.label === 'Other' ? v.own.trim() : v.label, locationId: v.place!.id, address: v.address.trim(), landmark: v.landmark.trim().replace(/^near\s+/i, ''), contactName: other ? v.name.trim() : null, contactPhone: other ? cleanPhone(v.phone) : null, ...(v.spot ?? { latitude: null, longitude: null }) };
      const a = await (old ? api.put<Address>(`/customer/addresses/${old.id}`, body) : api.post<Address>('/customer/addresses', body));
      await q.refetch(); choose({ ...a, place: v.place!.name.split(', ')[0]! }); toast('Address saved'); nav.goBack();
    });
  const { v } = f, other = v.who === 'other';
  const find = async () => { setFinding(true); const p = await locate().catch(() => null); setFinding(false); if (p) f.put('spot')(p); else toast('Your phone could not find where you are. Turn on location and try again.', 'bad'); };
  return <Screen head={<Head title={t(old ? 'Change address' : 'Add address')} />} footer={<Button busy={f.busy} onPress={() => void f.submit()}>{t('Save address')}</Button>}>
    <Card style={{ gap: 14 }}><H>{t('Who is it for?')}</H><Segments value={v.who} onChange={(x) => { f.put('who')(x); if (x === 'other' && v.label === 'Home') f.put('label')(''); }} items={[{ value: 'me', label: t('For me') }, { value: 'other', label: t('For someone else') }]} />
      {other && <><T s="small" color={C.soft}>{t('The person who comes will meet and call them. You book, pay and see everything here.')}</T><Input name="Their name" need autoComplete="off" maxLength={100} value={v.name} onChangeText={f.put('name')} error={f.errors.name} /><Input name="Their mobile number" need placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="off" maxLength={14} value={v.phone} onChangeText={f.put('phone')} error={f.errors.phone} /></>}</Card>
    <Card style={{ gap: 14 }}><H>{t('Address')}</H>
      {v.spot ? <View style={[row, { gap: 10, minHeight: 46, backgroundColor: C.sandLight, borderRadius: R.s, borderWidth: 1, borderColor: '#EADBCA', paddingLeft: 12, paddingRight: 6 }]}><CircleCheck size={20} color={C.bronze} /><T s="small" w="semi" color={C.goldInk} style={{ flex: 1 }}>{t('Exact spot saved')}</T><IconButton icon={X} size={34} bg="transparent" label={t('Remove')} onPress={() => f.put('spot')(null)} /></View> : <Button kind="soft" small icon={LocateFixed} busy={finding} onPress={() => void find()}>{t('I am at this address now')}</Button>}
      <PlacePick name="Place" need value={v.place} onChange={f.put('place')} error={f.errors.place} /><Input name="House number and street" need placeholder={t('Plot 42, Alkapoor Township')} autoComplete={other ? 'off' : 'street-address'} maxLength={200} value={v.address} onChangeText={f.put('address')} error={f.errors.address} /><Input name="Landmark (optional)" placeholder={t('Near Hanuman Temple')} maxLength={80} value={v.landmark} onChangeText={f.put('landmark')} />
      <Field name="Save it as" need error={f.errors.label}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[...LABELS, 'Other'].map((l) => <Chip key={l} on={v.label === l} onPress={() => f.put('label')(l)}>{t(l)}</Chip>)}</View></Field>{v.label === 'Other' && <Input placeholder={t('For example, Sister')} maxLength={30} value={v.own} onChangeText={f.put('own')} error={f.errors.own} />}</Card>
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Screen>;
}
/** All saved addresses, from the account page. */
export function Addresses() {
  const t = useT(), nav = useGo(), q = useAddresses(), [gone, setGone] = useState<Address | null>(null), remove = useAction((id: string) => api.del(`/customer/addresses/${id}`), { success: 'Address removed', done: () => setGone(null) });
  return <Screen head={<Head over={t('Account')} title={t('Saved addresses')} />} refresh={q.refetch} gap={10} footer={<Button icon={Plus} onPress={() => nav.navigate('Address')}>{t('Add address')}</Button>}>
    {q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading rows={3} height={84} /> : !q.data.length ? <Empty icon={MapPin} title={t('No saved addresses')}>{t('Save your home, your work, or the home of someone you book for.')}</Empty> : q.data.map((a) => <AddressRow key={a.id} a={a} onPress={() => nav.navigate('Address', { id: a.id })} right={<IconButton icon={Trash} size={40} color={C.bad} label={`${t('Remove')}: ${a.label}`} onPress={() => setGone(a)} />} />)}
    <Confirm open={!!gone} onClose={() => setGone(null)} title={t('Remove this address?')} body={gone ? lineOf(gone) : ''} yes={t('Remove')} no={t('Keep it')} danger busy={remove.isPending} onYes={() => remove.mutate(gone!.id)} /></Screen>;
}
