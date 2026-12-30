import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { clock, inr } from '../lib/format';
import { cleanPhone, emailError, need, phoneError, useAction, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import type { Own, OwnStall, Ref, StallGroup } from '../lib/types';
import { Common, Detail, Who } from '../shared/account';
import { useGo } from '../shared/nav';
import { Clock, Store, Utensils } from '../ui/icons';
import { Button, Card, Chip, Failed, Field, H, Head, Input, Loading, Notice, Pick, Screen, Sheet, Slot, T } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { PhotoPick, useOwn } from './bits';
import { useGroups } from './menu';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ORDER = [1, 2, 3, 4, 5, 6, 0];
const TIMES = [...Array.from({ length: 48 }, (_, n) => `${String(Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}`), '23:59'];

export function ShopPage({ route }: { route: { params?: { type?: OwnStall['type'] } } }) {
  const t = useT(), { me, error, refetch } = useOwn(), groups = useGroups();
  if (!me || !groups) return <Screen head={<Head title={t('Your shop')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>;
  return <ShopForm me={me} x={me.stall} first={route.params?.type ?? 'stall'} groups={groups} />;
}
function ShopForm({ me, x, first, groups }: { me: Own; x: OwnStall | null; first: OwnStall['type']; groups: StallGroup[] }) {
  const t = useT(), nav = useGo(), [edit, setEdit] = useState<'opensAt' | 'closesAt' | null>(null), save = useAction((b: object) => api.put('/owner/stall', b)), type = x?.type ?? first, again = !x || x.state === 'rejected';
  const f = useForm({ type, photoUrl: x?.photoUrl ?? null as string | null, name: x?.name ?? '', categoryId: x?.categoryId ?? (groups.length === 1 ? groups[0]!.id : guess(groups, type)), phone: x?.phone ?? me.phone ?? '', address: x?.address ?? '', locationId: (x?.locationId ? { id: x.locationId, name: x.place ?? '' } : null) as Ref | null, opensAt: x?.opensAt ?? '08:00', closesAt: x?.closesAt ?? '21:00', daysOff: x?.daysOff ?? [], minOrder: x?.minOrder ? String(x.minOrder) : '', description: x?.description ?? '' },
    (v) => ({ name: need(v.name, 'Enter a name'), categoryId: need(v.categoryId, 'Choose what you sell'), phone: phoneError(v.phone), address: need(v.address, 'Enter the address'), locationId: v.locationId ? undefined : 'Choose your village, town or city', closesAt: v.closesAt > v.opensAt ? undefined : 'Must be after the opening time' }),
    async (v) => { await save.mutateAsync({ ...v, name: v.name.trim(), phone: cleanPhone(v.phone), locationId: v.locationId!.id, minOrder: Number(v.minOrder || 0) }); toast(again ? 'Sent. Our office checks it soon.' : 'Changes saved'); nav.goBack(); });
  const food = f.v.type === 'restaurant';
  return <Screen head={<Head over="StallResto" title={t(x ? 'Your shop' : food ? 'Add your restaurant' : 'Add your stall')} sub={x ? undefined : t('It takes about two minutes.')} />} footer={<Button busy={f.busy} onPress={() => void f.submit()}>{t(again ? 'Send to our office' : 'Save changes')}</Button>}>
    <Card style={{ gap: 18 }}><View style={{ flexDirection: 'row', gap: 8 }}><Slot high={48} icon={Utensils} on={food} onPress={() => f.put('type')('restaurant')}>{t('Restaurant')}</Slot><Slot high={48} icon={Store} on={!food} onPress={() => f.put('type')('stall')}>{t('Stall or shop')}</Slot></View>
      <PhotoPick value={f.v.photoUrl} onChange={f.put('photoUrl')} />
      <Input name={food ? 'Name of the restaurant' : 'Name of the stall'} need placeholder={t(food ? 'Such as Sri Sai Tiffins' : 'Such as Ravi Vegetables')} maxLength={80} value={f.v.name} onChangeText={f.put('name')} error={f.errors.name} />
      {groups.length > 1 && <Field name="What do you sell?" need error={f.errors.categoryId}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{groups.map((g) => <Chip key={g.id} on={g.id === f.v.categoryId} onPress={() => f.put('categoryId')(g.id)}>{g.name}</Chip>)}</View></Field>}
      <Input name="Phone number of the shop" need before="+91" keyboardType="phone-pad" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} hint="The delivery person can call it. Customers do not see it." /></Card>
    <Card style={{ gap: 18 }}><H>{t('Where is it?')}</H><PlacePick boxes need value={f.v.locationId} onChange={f.put('locationId')} error={f.errors.locationId} /><Input name="Street and landmark" need placeholder={t('Main road, near bus stand')} maxLength={300} value={f.v.address} onChangeText={f.put('address')} error={f.errors.address} hint="The delivery person comes here." /></Card>
    <Card style={{ gap: 18 }}><H>{t('When are you open?')}</H><View style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1 }}><Pick name="Opens at" value={clock(f.v.opensAt)} placeholder="" onPress={() => setEdit('opensAt')} /></View><View style={{ flex: 1 }}><Pick name="Closes at" value={f.v.closesAt === '23:59' ? t('Midnight') : clock(f.v.closesAt)} placeholder="" error={f.errors.closesAt} onPress={() => setEdit('closesAt')} /></View></View>
      <Field name="Weekly holiday" hint="Leave it empty if you are open every day."><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{ORDER.map((d) => <Chip key={d} on={f.v.daysOff.includes(d)} onPress={() => f.put('daysOff')(f.v.daysOff.includes(d) ? f.v.daysOff.filter((n) => n !== d) : f.v.daysOff.length < 6 ? [...f.v.daysOff, d] : f.v.daysOff)}>{t(DAYS[d]!)}</Chip>)}</View></Field></Card>
    <Card style={{ gap: 18 }}><Input name="Smallest order" before="₹" placeholder="0" keyboardType="number-pad" maxLength={5} hint="Leave it empty to take any order." value={f.v.minOrder} onChangeText={(v) => f.put('minOrder')(v.replace(/\D/g, ''))} /><Input name="A line about it" lines={2} maxLength={300} hint="Customers see this under the name." value={f.v.description} onChangeText={f.put('description')} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card>
    <Sheet art={Clock} open={!!edit} onClose={() => setEdit(null)} title={t(edit === 'closesAt' ? 'Closes at' : 'Opens at')}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{TIMES.filter((v) => (edit === 'closesAt' ? v > f.v.opensAt : v !== '23:59')).map((v) => <Chip key={v} on={!!edit && f.v[edit] === v} onPress={() => { f.put(edit!)(v); setEdit(null); }}>{v === '23:59' ? t('Midnight') : clock(v)}</Chip>)}</View></Sheet>
  </Screen>;
}
/** Our office names the groups, so this only helps. They can choose another one. */
const guess = (groups: StallGroup[], type: OwnStall['type']) => (type === 'restaurant' ? groups.find((g) => /utensils|chef|coffee|soup|pizza/.test(g.icon))?.id : undefined) ?? '';

export function Account() {
  const t = useT(), nav = useGo(), { me, stall: x, error, refetch } = useOwn();
  return <Screen refresh={refetch} head={<Head back={false} over={t('Your profile')} title={t('Account')}>{me && <Who name={me.fullName} phone={me.phone} email={me.email} src={x?.photoUrl} />}</Head>}>
    {!me ? error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} /> : <>
      {x && <Pressable accessibilityRole="button" accessibilityLabel={t('Your shop')} onPress={() => nav.navigate('Shop')}><Card><Title>{t('Your shop')}</Title><Detail name={t('Name')}>{x.name}</Detail><Detail name={t('Open')}>{`${clock(x.opensAt)} – ${x.closesAt === '23:59' ? t('Midnight') : clock(x.closesAt)}`}</Detail><Detail name={t('Weekly holiday')}>{x.daysOff.length ? x.daysOff.map((d) => t(DAYS[d]!)).join(', ') : t('None')}</Detail><Detail name={t('Smallest order')}>{x.minOrder ? inr(x.minOrder) : t('Any amount')}</Detail><Detail last name={t('Address')}>{[x.address, x.place?.split(', ')[0]].filter(Boolean).join(', ')}</Detail></Card></Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Your details')} onPress={() => nav.navigate('Details')}><Card><Title>{t('Your details')}</Title><Detail name={t('Name')}>{me.fullName}</Detail><Detail last name={t('Email')} empty={!me.email}>{me.email ?? '–'}</Detail></Card></Pressable></>}
    <Common /></Screen>;
}
const Title = ({ children }: { children: string }) => { const t = useT(); return <View style={[row, { justifyContent: 'space-between', marginBottom: 2 }]}><H>{children}</H><T s="small" w="semi" color={C.bronze}>{t('Edit')}</T></View>; };
export function Details() { const t = useT(), { me, error, refetch } = useOwn(); return me ? <DetailsForm me={me} /> : <Screen head={<Head title={t('Your details')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>; }
function DetailsForm({ me }: { me: Own }) {
  const { t, lang } = useI18n(), nav = useGo(), save = useAction((b: object) => api.patch('/owner/me', b));
  const f = useForm({ fullName: me.fullName, phone: me.phone ?? '', email: me.email ?? '' }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), phone: phoneError(v.phone), email: need(v.email, 'Enter your email address') ?? emailError(v.email) }), async (v) => { await save.mutateAsync({ fullName: v.fullName.trim(), phone: cleanPhone(v.phone), email: v.email.trim(), language: lang }); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head over={t('Account')} title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 16 }}><Input name="Full name" need autoComplete="name" maxLength={100} value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Mobile number" need before="+91" keyboardType="phone-pad" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} /><Input name="Email" need hint="You can sign in with this. If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" maxLength={254} value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}
