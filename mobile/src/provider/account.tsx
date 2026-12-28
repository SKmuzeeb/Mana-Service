import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { api } from '../lib/api';
import { clock } from '../lib/format';
import { emailError, need, useAction, useEndless, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import type { Provider, Ref, Slot } from '../lib/types';
import { Common, Detail, Item, Who } from '../shared/account';
import { useGo } from '../shared/nav';
import { CalendarClock } from '../ui/icons';
import { Button, Card, Chip, Failed, H, Head, Input, Loading, Notice, Rating, Screen, Sheet, T, Tick } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { useProvider } from './bits';

export function Account() {
  const t = useT(), nav = useGo(), { me, error, refetch } = useProvider();
  return <Screen refresh={refetch} head={<Head back={false} over={t('Your profile')} title={t('Account')}>{me && <Who name={me.fullName} phone={me.phone}><View style={[row, { gap: 12 }]}>{me.ratingCount > 0 && <Rating light value={me.ratingAvg} count={me.ratingCount} />}<T s="small" color={C.gold}>{t('{n} jobs done', { n: me.stats.completed })}</T></View></Who>}</Head>}>
    {!me ? error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} /> : <Pressable accessibilityRole="button" accessibilityLabel={t('Your details')} onPress={() => nav.navigate('Details')}><Card><View style={[row, { justifyContent: 'space-between', marginBottom: 2 }]}><H>{t('Your details')}</H><T s="small" w="semi" color={C.bronze}>{t('Edit')}</T></View><Detail name={t('Name')}>{me.fullName}</Detail><Detail name={t('Email')} empty={!me.email}>{me.email || t('Add email')}</Detail><Detail name={t('Place')} empty={!me.place}>{me.place?.split(', ')[0] ?? t('Add place')}</Detail><Detail last name={t('Address')} empty={!me.address}>{me.address || t('Add address')}</Detail></Card></Pressable>}
    <Common>{me && <Item first icon={CalendarClock} value={t(me.availability.length ? '{n} working days' : 'Any day, any time', { n: new Set(me.availability.map((a) => a.weekday)).size })} onPress={() => nav.navigate('Hours')}>{t('Working hours')}</Item>}</Common></Screen>;
}
export function Details() { const { me, error, refetch } = useProvider(), t = useT(); return me ? <DetailsForm me={me} /> : <Screen head={<Head over={t('Account')} title={t('Your details')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>; }
function DetailsForm({ me }: { me: Provider }) {
  const { t, lang } = useI18n(), nav = useGo(), save = useAction((b: object) => api.patch('/provider/me', b));
  const f = useForm({ fullName: me.fullName, email: me.email ?? '', experienceYears: String(me.experienceYears || ''), bio: me.bio, address: me.address, locationId: (me.locationId ? { id: me.locationId, name: me.place ?? '' } : null) as Ref | null }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), email: me.email ? need(v.email, 'Enter your email address') ?? emailError(v.email) : emailError(v.email), experienceYears: /^\d{0,2}$/.test(v.experienceYears) && Number(v.experienceYears) <= 70 ? undefined : 'Enter 70 or less' }), async (v) => { await save.mutateAsync({ ...v, fullName: v.fullName.trim(), email: v.email.trim(), experienceYears: Number(v.experienceYears || 0), locationId: v.locationId?.id ?? null, language: lang }); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head over={t('Account')} title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 16 }}><Input name="Full name" need autoComplete="name" maxLength={100} value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Email" need hint="You can sign in with this. If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} /><Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} error={f.errors.experienceYears} /><Input name="About your work" lines={3} maxLength={1000} value={f.v.bio} onChangeText={f.put('bio')} /><PlacePick value={f.v.locationId} onChange={f.put('locationId')} /><Input name="House number and street" maxLength={300} value={f.v.address} onChangeText={f.put('address')} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ORDER = [1, 2, 3, 4, 5, 6, 0];
const TIMES = Array.from({ length: 35 }, (_, n) => { const m = 360 + n * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
export function Hours() { const { me, error, refetch } = useProvider(), t = useT(); return me ? <HoursForm me={me} /> : <Screen head={<Head over={t('Account')} title={t('Where and when you work')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>; }
function HoursForm({ me }: { me: Provider }) {
  const t = useT(), nav = useGo(), [slots, setSlots] = useState<Slot[]>(me.availability), [areas, setAreas] = useState(me.areas.map((a) => a.id)), [edit, setEdit] = useState<{ d: number; end: boolean } | null>(null);
  const places = useEndless<{ id: string; name: string; within: string | null }>('/public/locations', { type: 'city,town,village,locality' }, { size: 50 }), known = new Set([...(places.list ?? []).map((p) => p.id)]), rest = me.areas.filter((a) => !known.has(a.id));
  const save = useAction(() => api.patch('/provider/me', { areaIds: areas, availability: slots }), { success: 'Changes saved', done: () => nav.goBack() }), of = (d: number) => slots.filter((s) => s.weekday === d), wrong = slots.some((s) => s.endTime <= s.startTime);
  const setDay = (d: number, list: Slot[]) => setSlots((o) => [...o.filter((s) => s.weekday !== d), ...list]), put = (time: string) => { const [first, ...more] = of(edit!.d); setDay(edit!.d, [{ ...first!, [edit!.end ? 'endTime' : 'startTime']: time }, ...more]); setEdit(null); }, toggle = (id: string) => setAreas((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id])), now = edit && of(edit.d)[0]?.[edit.end ? 'endTime' : 'startTime'];
  const Time = ({ d, end, v }: { d: number; end: boolean; v: string }) => <Pressable accessibilityRole="button" accessibilityLabel={`${t(DAYS[d]!)} ${t(end ? 'to' : 'from')} ${clock(v)}`} onPress={() => setEdit({ d, end })} style={{ backgroundColor: C.field, borderWidth: 1, borderColor: C.line, borderRadius: R.s, minHeight: 40, paddingHorizontal: 10, justifyContent: 'center' }}><T s="small" w="semi" color={C.navy}>{clock(v)}</T></Pressable>;
  return <Screen head={<Head over={t('Account')} title={t('Where and when you work')} />} footer={<Button busy={save.isPending} disabled={wrong} onPress={() => save.mutate()}>{t('Save changes')}</Button>}>
    <Card><H>{t('Areas')}</H><T s="small" color={C.soft} style={{ marginTop: 2, marginBottom: 6 }}>{t('Jobs close to you ring even when you choose nothing here.')}</T>{!places.list ? <Loading rows={2} height={48} /> : [...places.list.map((p) => ({ id: p.id, name: p.name, hint: p.within })), ...rest.map((a) => ({ id: a.id, name: a.name, hint: a.place }))].map((p) => <Tick key={p.id} on={areas.includes(p.id)} hint={p.hint ?? undefined} onPress={() => toggle(p.id)}>{p.name}</Tick>)}</Card>
    <Card style={{ gap: 4 }}><H>{t('Working hours')}</H><T s="small" color={C.soft}>{t('With every day off, jobs can come at any time.')}</T>{ORDER.map((d) => { const list = of(d); return <View key={d} style={[row, { minHeight: 58, gap: 8, borderBottomWidth: d ? 1 : 0, borderColor: C.line }]}><Switch accessibilityLabel={t(DAYS[d]!)} value={!!list.length} onValueChange={(on) => setDay(d, on ? [{ weekday: d, startTime: '09:00', endTime: '18:00' }] : [])} trackColor={{ true: C.navy, false: C.strong }} thumbColor={C.white} /><T w="medium" color={list.length ? C.ink : C.faint} numberOfLines={1} style={{ flex: 1 }}>{t(DAYS[d]!)}</T>{list[0] ? <><Time d={d} end={false} v={list[0].startTime} /><T color={C.faint}>–</T><Time d={d} end v={list[0].endTime} /></> : <T s="small" color={C.faint}>{t('Off')}</T>}</View>; })}{wrong && <T s="small" color={C.bad}>{t('The end must be after the start.')}</T>}</Card>
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `${t(DAYS[edit.d]!)}: ${t(edit.end ? 'to' : 'from')}` : ''}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{TIMES.map((x) => <Chip key={x} on={x === now} onPress={() => put(x)}>{clock(x)}</Chip>)}</View></Sheet>
  </Screen>;
}
