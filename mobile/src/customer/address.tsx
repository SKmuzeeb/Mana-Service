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
import type { Address, Customer, Ref } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { Briefcase, Check, CircleCheck, House, LocateFixed, MapPin, Plus, Trash, User, X, type Icon } from '../ui/icons';
import { Button, Card, Confirm, Dot, Empty, Failed, H, Head, IconButton, Input, Loading, Notice, Pick, Screen, Sheet, T } from '../ui/kit';
import { PlacePick, PlaceSheet } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { usePlace } from './place';

const LABELS = ['Home', 'Home 2', 'Work', 'Work 2', 'Parents'], NAMED = 'Someone else', OWN = 'Another name';
const iconOf = (a: Address): Icon => (a.contactName ? User : a.label.startsWith('Home') ? House : a.label.startsWith('Work') ? Briefcase : MapPin);
/** In one line: the street, then the place. */
export const lineOf = (a: Address) => [a.address, a.place].filter(Boolean).join(', ');
export const useAddresses = () => { const { user } = useSession(); return useGet<Address[]>('/customer/addresses', {}, { on: !!user }); };
export const labelOf = (a: Address, t: (k: string) => string) => (LABELS.includes(a.label) ? t(a.label) : a.label);

export function AddressRow({ a, on, onPress, right }: { a: Address; on?: boolean; onPress: () => void; right?: React.ReactNode }) {
  const t = useT();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={`${labelOf(a, t)}, ${lineOf(a)}`} onPress={onPress} style={({ pressed }) => [row, { gap: 12, backgroundColor: on ? C.sandLight : C.white, borderWidth: on ? 1.5 : 1, borderColor: on ? C.navy : C.line, borderRadius: R.l, padding: 14, opacity: pressed ? 0.8 : 1 }]}><Dot icon={iconOf(a)} tone="amber" /><View style={{ flex: 1, gap: 2 }}><T s="lead" w="semi" color={C.navy}>{labelOf(a, t)}</T><T s="small" color={C.soft} numberOfLines={2}>{lineOf(a)}</T>{!!a.contactPhone && <T s="small" w="semi" color={C.bronze} numberOfLines={1}>{[a.contactName !== a.label && a.contactName, phoneText(a.contactPhone)].filter(Boolean).join(' • ')}</T>}</View>{right ?? (on && <Check size={22} color={C.navy} />)}</Pressable>;
}
/** Where should we come: this place, a saved address, a new one, or another town to look around. */
export function WhereSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(), nav = useGo(), { user } = useSession(), { place, address, setPlace, setSoon, choose } = usePlace(), q = useAddresses();
  return <PlaceSheet open={open} onClose={onClose} value={address ? null : place} onPick={setPlace} onAway={setSoon} title={t('Where should we come?')} top={<View style={{ gap: 10 }}>
    {!!q.data?.length && <><T s="small" w="semi" color={C.soft}>{t('Saved addresses')}</T>{q.data.map((a) => <AddressRow key={a.id} a={a} on={a.id === address?.id} onPress={() => { choose(a); onClose(); }} />)}</>}
    <Pressable accessibilityRole="button" onPress={() => { onClose(); nav.navigate(user ? 'Address' : 'SignIn', undefined as never); }} style={({ pressed }) => [row, { gap: 12, minHeight: 60, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.bronze, borderRadius: R.l, paddingHorizontal: 14, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><Plus size={22} color={C.goldInk} /></View><View style={{ flex: 1 }}><T s="lead" w="semi" color={C.navy}>{t('Add address')}</T><T s="small" color={C.soft}>{t('Yours, or of someone you book for')}</T></View></Pressable></View>} />;
}
/** What an address is called, and whom to call there. */
export interface Who { label: string; own: string; name: string; call: string }
/** The first name that no saved address has yet, with their own number. */
export const newWho = (phone: string | null | undefined, book: Address[] = []): Who => ({ label: LABELS.find((l) => l !== 'Home 2' && !book.some((a) => a.label === l)) ?? OWN, own: '', name: '', call: phone ?? '' });
const oldWho = (a: Address, phone: string | null | undefined): Who => ({ label: a.contactName ? NAMED : LABELS.includes(a.label) ? a.label : OWN, own: a.label, name: a.contactName ?? '', call: a.contactPhone ?? (phone ?? '') });
export const forOther = (v: Who) => v.label === NAMED;
export const whoErrors = (v: Who) => ({ own: v.label === OWN ? need(v.own, 'Enter a name for this address') : undefined, name: forOther(v) ? need(v.name, 'Enter their name') : undefined, call: phoneError(v.call) });
/** What is saved. For someone else, their name is the name of the address. */
export const whoBody = (v: Who) => ({ label: (forOther(v) ? v.name : v.label === OWN ? v.own : v.label).trim().slice(0, 30), contactName: forOther(v) ? v.name.trim() : null, contactPhone: cleanPhone(v.call) });
export function WhoFields({ v, put, errors, mine, taken = [] }: { v: Who; put: (k: keyof Who) => (x: string) => void; errors: Partial<Record<keyof Who, string>>; /** Their own number. */ mine: string | null | undefined; /** Names that other addresses have. */ taken?: string[] }) {
  const t = useT(), [open, setOpen] = useState(false), other = forOther(v);
  const pick = (l: string) => { setOpen(false); if (l === v.label) return; put('label')(l); if (l === OWN) put('own')(''); if (l === NAMED) put('call')(''); else if (other || !v.call.trim()) put('call')(mine ?? ''); };
  return <><Pick name="Save it as" need value={t(v.label)} placeholder={t('Choose a name for this address')} onPress={() => setOpen(true)} />
    {v.label === OWN && <Input name="Name of the address" need placeholder={t('For example, Farm')} maxLength={30} value={v.own} onChangeText={put('own')} error={errors.own} />}
    {other && <Input name="Their name" need autoComplete="off" maxLength={100} value={v.name} onChangeText={put('name')} error={errors.name} />}
    <Input name={other ? 'Their mobile number' : 'Phone number'} need hint={other ? 'The person who comes will meet and call them. You book, pay and see everything here.' : 'The person who comes sees this number and calls it.'} placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete={other ? 'off' : 'tel'} maxLength={14} value={v.call} onChangeText={put('call')} error={errors.call} />
    <Sheet art={House} open={open} onClose={() => setOpen(false)} title={t('Save it as')}>{[...LABELS.filter((l) => l === v.label || !taken.includes(l)), NAMED, OWN].map((l, n) => { const I = l === NAMED ? User : l.startsWith('Home') ? House : l.startsWith('Work') ? Briefcase : MapPin, on = l === v.label; return <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => pick(l)} style={({ pressed }) => [row, { gap: 14, minHeight: 56, paddingVertical: 8, borderTopWidth: n ? 1 : 0, borderColor: C.line, opacity: pressed ? 0.6 : 1 }]}><I size={22} color={C.navy} /><View style={{ flex: 1 }}><T w={on ? 'semi' : 'regular'}>{t(l)}</T>{l === NAMED && <T s="small" color={C.soft}>{t('Their name and number, in place of Home')}</T>}</View>{on && <Check size={22} color={C.navy} />}</Pressable>; })}</Sheet></>;
}
/** A new address, or a change of one. It can belong to somebody else, whom the provider then calls. */
export function AddressPage() {
  const id = useRoute<RouteProp<Pages, 'Address'>>().params?.id, q = useAddresses(), t = useT(), old = q.data?.find((a) => a.id === id);
  if (id && !old) return <Screen head={<Head title={t('Address')} />}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading rows={3} height={90} />}</Screen>;
  return q.isPending && !q.data ? <Screen head={<Head title={t('Add address')} />}><Loading rows={3} height={90} /></Screen> : <AddressForm old={old} book={q.data ?? []} />;
}
function AddressForm({ old, book }: { old?: Address; book: Address[] }) {
  const t = useT(), { user } = useSession(), mine = (user as Customer | null)?.phone, nav = useGo(), { place, choose } = usePlace(), q = useAddresses(), [finding, setFinding] = useState(false);
  const f = useForm({ ...(old ? oldWho(old, mine) : newWho(mine, book)), place: (old ? { id: old.locationId, name: old.place } : place) as Ref | null, address: old?.address ?? '', landmark: old?.landmark ?? '', spot: (old?.latitude != null && old.longitude != null ? { latitude: old.latitude, longitude: old.longitude } : null) as { latitude: number; longitude: number } | null },
    (v) => ({ ...whoErrors(v), place: v.place ? undefined : 'Choose your village, town or city', address: v.address.trim().length < 5 ? 'Enter your house number and street' : undefined }),
    async (v) => {
      const body = { ...whoBody(v), locationId: v.place!.id, address: v.address.trim(), landmark: v.landmark.trim().replace(/^near\s+/i, ''), ...(v.spot ?? { latitude: null, longitude: null }) };
      const a = await (old ? api.put<Address>(`/customer/addresses/${old.id}`, body) : api.post<Address>('/customer/addresses', body));
      await q.refetch(); choose({ ...a, place: v.place!.name.split(', ')[0]! }); toast('Address saved'); nav.goBack();
    });
  const { v } = f, other = forOther(v);
  const find = async () => { setFinding(true); const p = await locate().catch(() => null); setFinding(false); if (p) f.put('spot')(p); else toast('Your phone could not find where you are. Turn on location and try again.', 'bad'); };
  return <Screen head={<Head title={t(old ? 'Change address' : 'Add address')} />} footer={<Button busy={f.busy} onPress={() => void f.submit()}>{t('Save address')}</Button>}>
    <Card style={{ gap: 14 }}><H>{t('Name and phone')}</H><WhoFields v={v} put={(k) => f.put(k)} errors={f.errors} mine={mine} taken={book.filter((a) => a.id !== old?.id).map((a) => a.label)} /></Card>
    <Card style={{ gap: 14 }}><H>{t('Address')}</H>
      {v.spot ? <View style={[row, { gap: 10, minHeight: 46, backgroundColor: C.sandLight, borderRadius: R.s, borderWidth: 1, borderColor: '#F2DFBF', paddingLeft: 12, paddingRight: 6 }]}><CircleCheck size={20} color={C.bronze} /><T s="small" w="semi" color={C.goldInk} style={{ flex: 1 }}>{t('Exact spot saved')}</T><IconButton icon={X} size={34} bg="transparent" label={t('Remove')} onPress={() => f.put('spot')(null)} /></View> : <Button kind="soft" small icon={LocateFixed} busy={finding} onPress={() => void find()}>{t('I am at this address now')}</Button>}
      <PlacePick name="Place" need value={v.place} onChange={f.put('place')} error={f.errors.place} /><Input name="House number and street" need placeholder={t('Plot 42, Alkapoor Township')} autoComplete={other ? 'off' : 'street-address'} maxLength={200} value={v.address} onChangeText={f.put('address')} error={f.errors.address} /><Input name="Landmark (optional)" placeholder={t('Near Hanuman Temple')} maxLength={80} value={v.landmark} onChangeText={f.put('landmark')} /></Card>
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Screen>;
}
/** All saved addresses, from the account page. */
export function Addresses() {
  const t = useT(), nav = useGo(), q = useAddresses(), [gone, setGone] = useState<Address | null>(null), remove = useAction((id: string) => api.del(`/customer/addresses/${id}`), { success: 'Address removed', done: () => setGone(null) });
  return <Screen head={<Head over={t('Account')} title={t('Saved addresses')} />} refresh={q.refetch} gap={10} footer={<Button icon={Plus} onPress={() => nav.navigate('Address')}>{t('Add address')}</Button>}>
    {q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading rows={3} height={84} /> : !q.data.length ? <Empty icon={MapPin} title={t('No saved addresses')}>{t('Save your home, your work, or the home of someone you book for.')}</Empty> : q.data.map((a) => <AddressRow key={a.id} a={a} onPress={() => nav.navigate('Address', { id: a.id })} right={<IconButton icon={Trash} size={40} color={C.bad} label={`${t('Remove')}: ${a.label}`} onPress={() => setGone(a)} />} />)}
    <Confirm art={MapPin} open={!!gone} onClose={() => setGone(null)} title={t('Remove this address?')} body={gone ? lineOf(gone) : ''} yes={t('Remove')} no={t('Keep it')} danger busy={remove.isPending} onYes={() => remove.mutate(gone!.id)} /></Screen>;
}
