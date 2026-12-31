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
import type { Address, Customer, Near, Ref } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { Briefcase, Check, CircleCheck, House, LocateFixed, MapPin, Plus, Trash, User, X, type Icon } from '../ui/icons';
import { Button, Card, Confirm, Dot, Empty, Failed, H, Head, IconButton, Input, Loading, Notice, Screen, Sheet, T, Tick } from '../ui/kit';
import { PlacePick, PlaceSheet } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { usePlace } from './place';

const iconOf = (a: Address): Icon => (a.contactName ? User : /^home/i.test(a.label) ? House : /^(work|office)/i.test(a.label) ? Briefcase : MapPin);
/** In one line: the street, then the place. */
export const lineOf = (a: Address) => [a.address, a.place].filter(Boolean).join(', ');
export const useAddresses = () => { const { user } = useSession(); return useGet<Address[]>('/customer/addresses', {}, { on: !!user }); };
/** Its name, when they gave it one. Otherwise the street itself. */
export const labelOf = (a: Address, t: (k: string) => string) => (a.label ? t(a.label) : a.address);
/** What stands under the name. */
export const underOf = (a: Address) => (a.label ? lineOf(a) : [a.landmark, a.place].filter(Boolean).join(', '));

export function AddressRow({ a, on, onPress, right }: { a: Address; on?: boolean; onPress: () => void; right?: React.ReactNode }) {
  const t = useT();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={`${labelOf(a, t)}, ${underOf(a)}`} onPress={onPress} style={({ pressed }) => [row, { gap: 12, backgroundColor: on ? C.sandLight : C.white, borderWidth: on ? 1.5 : 1, borderColor: on ? C.navy : C.line, borderRadius: R.l, padding: 14, opacity: pressed ? 0.8 : 1 }]}><Dot icon={iconOf(a)} tone="amber" /><View style={{ flex: 1, gap: 2 }}><T s="lead" w="semi" color={C.navy} numberOfLines={2}>{labelOf(a, t)}</T><T s="small" color={C.soft} numberOfLines={2}>{underOf(a)}</T>{!!a.contactPhone && <T s="small" w="semi" color={C.bronze} numberOfLines={1}>{[a.contactName !== a.label && a.contactName, phoneText(a.contactPhone)].filter(Boolean).join(' • ')}</T>}</View>{right ?? (on && <Check size={22} color={C.navy} />)}</Pressable>;
}
/** Where should we come: this place, a saved address, a new one, or another town to look around. */
export function WhereSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(), nav = useGo(), { user } = useSession(), { place, address, setPlace, setSoon, choose } = usePlace(), q = useAddresses();
  return <PlaceSheet open={open} onClose={onClose} value={address ? null : place} onPick={setPlace} onAway={setSoon} title={t('Where should we come?')} top={<View style={{ gap: 10 }}>
    {!!q.data?.length && <><T s="small" w="semi" color={C.soft}>{t('Saved addresses')}</T>{q.data.map((a) => <AddressRow key={a.id} a={a} on={a.id === address?.id} onPress={() => { choose(a); onClose(); }} />)}</>}
    <Pressable accessibilityRole="button" onPress={() => { onClose(); nav.navigate(user ? 'Address' : 'SignIn', undefined as never); }} style={({ pressed }) => [row, { gap: 12, minHeight: 60, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.bronze, borderRadius: R.l, paddingHorizontal: 14, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><Plus size={22} color={C.goldInk} /></View><View style={{ flex: 1 }}><T s="lead" w="semi" color={C.navy}>{t('Add address')}</T><T s="small" color={C.soft}>{t('Yours, or of someone you book for')}</T></View></Pressable></View>} />;
}
/** All their addresses, to choose the one for this booking. */
export function AddressSheet({ open, onClose, value }: { open: boolean; onClose: () => void; value?: string }) {
  const t = useT(), nav = useGo(), { choose } = usePlace(), q = useAddresses();
  return <Sheet art={MapPin} open={open} onClose={onClose} title={t('Choose an address')}><View style={{ gap: 10 }}>{q.data?.map((a) => <AddressRow key={a.id} a={a} on={a.id === value} onPress={() => { choose(a); onClose(); }} />)}<Button kind="soft" icon={Plus} onPress={() => { onClose(); nav.navigate('Address'); }}>{t('Add another address')}</Button></View></Sheet>;
}
/** A new address, or a change of one. It can belong to somebody else, whom the provider then calls. */
export function AddressPage() {
  const id = useRoute<RouteProp<Pages, 'Address'>>().params?.id, q = useAddresses(), t = useT(), old = q.data?.find((a) => a.id === id);
  if (id && !old) return <Screen head={<Head title={t('Address')} />}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading rows={3} height={90} />}</Screen>;
  return q.isPending && !q.data ? <Screen head={<Head title={t('Add address')} />}><Loading rows={3} height={90} /></Screen> : <AddressForm old={old} />;
}
function AddressForm({ old }: { old?: Address }) {
  const t = useT(), { user } = useSession(), mine = (user as Customer | null)?.phone, nav = useGo(), { place, choose } = usePlace(), q = useAddresses(), [finding, setFinding] = useState(false);
  const f = useForm({ label: old?.label ?? '', other: !!old?.contactName, name: old?.contactName ?? '', call: old?.contactPhone ?? mine ?? '', place: (old ? { id: old.locationId, name: old.place } : place) as Ref | null, address: old?.address ?? '', landmark: old?.landmark ?? '', spot: (old?.latitude != null && old.longitude != null ? { latitude: old.latitude, longitude: old.longitude } : null) as { latitude: number; longitude: number } | null },
    (v) => ({ place: v.place ? undefined : 'Choose your village, town or city', address: v.address.trim().length < 5 ? 'Enter your house number and street' : undefined, call: phoneError(v.call), name: v.other ? need(v.name, 'Enter their name') : undefined }),
    async (v) => {
      const body = { label: v.label.trim(), contactName: v.other ? v.name.trim() : null, contactPhone: cleanPhone(v.call), locationId: v.place!.id, address: v.address.trim(), landmark: v.landmark.trim().replace(/^near\s+/i, ''), ...(v.spot ?? { latitude: null, longitude: null }) };
      const a = await (old ? api.put<Address>(`/customer/addresses/${old.id}`, body) : api.post<Address>('/customer/addresses', body));
      await q.refetch(); choose({ ...a, place: v.place!.name.split(', ')[0]! }); toast('Address saved'); nav.goBack();
    });
  const { v } = f;
  // The exact spot is kept with the address, and the place is filled in from it.
  const find = async () => {
    setFinding(true); const p = await locate().catch(() => null);
    if (p) { f.put('spot')(p); const r = await api.post<Near>('/public/locations/near', p).catch(() => null); if (r?.place) f.put('place')(r.place); }
    else toast('Your phone could not find where you are. Turn on location and try again.', 'bad');
    setFinding(false);
  };
  return <Screen head={<Head title={t(old ? 'Change address' : 'Add address')} />} footer={<Button busy={f.busy} onPress={() => void f.submit()}>{t('Save address')}</Button>}>
    <Card style={{ gap: 14 }}><H>{t('Address')}</H>
      {v.spot ? <View style={[row, { gap: 10, minHeight: 46, backgroundColor: C.sandLight, borderRadius: R.s, borderWidth: 1, borderColor: '#F2DFBF', paddingLeft: 12, paddingRight: 6 }]}><CircleCheck size={20} color={C.bronze} /><T s="small" w="semi" color={C.goldInk} style={{ flex: 1 }}>{t('Exact spot saved')}</T><IconButton icon={X} size={34} bg="transparent" label={t('Remove')} onPress={() => f.put('spot')(null)} /></View> : <View style={{ gap: 6 }}><Button icon={LocateFixed} busy={finding} onPress={() => void find()}>{t('Detect my current location')}</Button><T s="small" color={C.soft}>{t('Then the person who comes finds your exact door in Maps. Use it when you are at this address.')}</T></View>}
      <PlacePick name="Place" need value={v.place} onChange={f.put('place')} error={f.errors.place} /><Input name="House number and street" need placeholder={t('Plot 42, Alkapoor Township')} autoComplete={v.other ? 'off' : 'street-address'} maxLength={200} value={v.address} onChangeText={f.put('address')} error={f.errors.address} /><Input name="Landmark (optional)" placeholder={t('Near Hanuman Temple')} maxLength={80} value={v.landmark} onChangeText={f.put('landmark')} />
      <Input name="Name of the address (optional)" placeholder={t('For example, Farm')} maxLength={30} value={v.label} onChangeText={f.put('label')} /></Card>
    <Card style={{ gap: 14 }}><H>{t('Whom should we call?')}</H>
      <Input name={v.other ? 'Their mobile number' : 'Phone number'} need hint={v.other ? 'The person who comes will meet and call them. You book, pay and see everything here.' : 'The person who comes sees this number and calls it.'} placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete={v.other ? 'off' : 'tel'} maxLength={14} value={v.call} onChangeText={f.put('call')} error={f.errors.call} />
      <Tick on={v.other} onPress={() => { const other = !v.other; f.put('other')(other); if (other ? v.call === mine : !v.call.trim()) f.put('call')(other ? '' : mine ?? ''); }}>{t('Someone else is at this address')}</Tick>
      {v.other && <Input name="Their name" need autoComplete="off" maxLength={100} value={v.name} onChangeText={f.put('name')} error={f.errors.name} />}</Card>
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Screen>;
}
/** All saved addresses, from the account page. */
export function Addresses() {
  const t = useT(), nav = useGo(), q = useAddresses(), [gone, setGone] = useState<Address | null>(null), remove = useAction((id: string) => api.del(`/customer/addresses/${id}`), { success: 'Address removed', done: () => setGone(null) });
  return <Screen head={<Head over={t('Account')} title={t('Saved addresses')} />} refresh={q.refetch} gap={10} footer={<Button icon={Plus} onPress={() => nav.navigate('Address')}>{t('Add address')}</Button>}>
    {q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading rows={3} height={84} /> : !q.data.length ? <Empty icon={MapPin} title={t('No saved addresses')}>{t('Save your home, your work, or the home of someone you book for.')}</Empty> : q.data.map((a) => <AddressRow key={a.id} a={a} onPress={() => nav.navigate('Address', { id: a.id })} right={<IconButton icon={Trash} size={40} color={C.bad} label={`${t('Remove')}: ${labelOf(a, t)}`} onPress={() => setGone(a)} />} />)}
    <Confirm art={MapPin} open={!!gone} onClose={() => setGone(null)} title={t('Remove this address?')} body={gone ? lineOf(gone) : ''} yes={t('Remove')} no={t('Keep it')} danger busy={remove.isPending} onYes={() => remove.mutate(gone!.id)} /></Screen>;
}
