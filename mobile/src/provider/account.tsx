import { useState } from 'react';
import { Switch, View } from 'react-native';
import { api } from '../lib/api';
import { clock, phoneText } from '../lib/format';
import { emailError, need, useAction, useEndless, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import type { MyReview, Provider, Ref, Slot } from '../lib/types';
import { Common } from '../shared/account';
import { useGo } from '../shared/nav';
import { CalendarClock } from '../ui/icons';
import { Avatar, Button, Card, Chip, Failed, H, Head, Input, Loading, Notice, Rating, Screen, Segments, Sheet, T, Tick } from '../ui/kit';
import { photos } from '../ui/photos';
import { pictures } from '../ui/pictures';
import { Me, Tiles } from '../ui/warm';
import { PlacePick } from '../ui/place';
import { ReviewCard } from '../ui/reviews';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { useProvider } from './bits';
import { Tap } from '../ui/motion';

export function Account() {
  const t = useT(), nav = useGo(), { me, error, refetch } = useProvider(), said = useEndless<MyReview>('/provider/reviews', {}, { size: 10 });
  return <Screen refresh={refetch} head={<Head back={false} title={t('Account')} />}>
    {!me ? error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} height={180} /> : <><Me photo={pictures.repairs} face={<Avatar name={me.fullName} size={84} />}><T s="big" w="bold" center style={{ marginTop: 4 }}>{me.fullName}</T><T color={C.soft} center>{phoneText(me.phone)}</T><View style={[row, { gap: 12, marginTop: 2 }]}>{me.ratingCount > 0 && <Rating value={me.ratingAvg} count={me.ratingCount} />}<T s="small" w="semi" color={C.bronze}>{t('{n} jobs done', { n: me.stats.completed })}</T></View></Me>
      <Tiles list={[{ name: t('Your details'), photo: photos.person, onPress: () => nav.navigate('Details') }, { name: t('Working hours'), photo: photos.calendar, onPress: () => nav.navigate('Hours') }, { name: t('Your reports'), photo: photos.support, onPress: () => nav.navigate('Tickets') }]} /></>}
    {me && <ReviewCard title={t('What customers say')} list={said.list ?? []} count={said.data?.pages[0]?.meta.total ?? 0} onAll={() => nav.navigate('Reviews')} />}
    <Common /></Screen>;
}
export function Details() { const { me, error, refetch } = useProvider(), t = useT(); return me ? <DetailsForm me={me} /> : <Screen head={<Head title={t('Your details')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>; }
function DetailsForm({ me }: { me: Provider }) {
  const { t, lang } = useI18n(), nav = useGo(), save = useAction((b: object) => api.patch('/provider/me', b));
  const f = useForm({ fullName: me.fullName, email: me.email ?? '', experienceYears: String(me.experienceYears || ''), bio: me.bio, address: me.address, locationId: (me.locationId ? { id: me.locationId, name: me.place ?? '' } : null) as Ref | null }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), email: me.email ? need(v.email, 'Enter your email address') ?? emailError(v.email) : emailError(v.email), experienceYears: /^\d{0,2}$/.test(v.experienceYears) && Number(v.experienceYears) <= 70 ? undefined : 'Enter 70 or less' }), async (v) => { await save.mutateAsync({ ...v, fullName: v.fullName.trim(), email: v.email.trim(), experienceYears: Number(v.experienceYears || 0), locationId: v.locationId?.id ?? null, language: lang }); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 16 }}><Input name="Full name" need autoComplete="name" maxLength={100} value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Email" need hint="You can sign in with this. If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} /><Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} error={f.errors.experienceYears} /><Input name="About your work" lines={3} maxLength={1000} value={f.v.bio} onChangeText={f.put('bio')} /><PlacePick value={f.v.locationId} onChange={f.put('locationId')} /><Input name="House number and street" maxLength={300} value={f.v.address} onChangeText={f.put('address')} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ORDER = [1, 2, 3, 4, 5, 6, 0];
/** The whole day, in half hours. A day that runs to midnight ends at 23:59. */
const LAST = '23:59', whole = (s?: Slot) => s?.startTime === '00:00' && s.endTime === LAST;
const TIMES = Array.from({ length: 48 }, (_, n) => { const m = n * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
export function Hours() { const { me, error, refetch } = useProvider(), t = useT(); return me ? <HoursForm me={me} /> : <Screen head={<Head title={t('Where and when you work')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>; }
function HoursForm({ me }: { me: Provider }) {
  const t = useT(), nav = useGo(), [slots, setSlots] = useState<Slot[]>(me.availability), [any, setAny] = useState(me.anyTime), [areas, setAreas] = useState(me.areas.map((a) => a.id)), [far, setFar] = useState(me.travelKm), [edit, setEdit] = useState<{ d: number; end: boolean } | null>(null);
  const places = useEndless<{ id: string; name: string; within: string | null }>('/public/locations', { type: 'city,town,village,locality' }, { size: 50 }), known = new Set([...(places.list ?? []).map((p) => p.id)]), rest = me.areas.filter((a) => !known.has(a.id));
  const save = useAction(() => api.patch('/provider/me', { areaIds: areas, anyTime: any, availability: any ? [] : slots, travelKm: far }), { success: 'Changes saved', done: () => nav.goBack() }), of = (d: number) => slots.filter((s) => s.weekday === d), wrong = !any && slots.some((s) => s.endTime <= s.startTime);
  const setDay = (d: number, list: Slot[]) => setSlots((o) => [...o.filter((s) => s.weekday !== d), ...list]), put = (time: string) => { const [first, ...more] = of(edit!.d); setDay(edit!.d, [{ ...first!, [edit!.end ? 'endTime' : 'startTime']: time }, ...more]); setEdit(null); }, toggle = (id: string) => setAreas((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id])), now = edit && of(edit.d)[0]?.[edit.end ? 'endTime' : 'startTime'];
  const Time = ({ d, end, v }: { d: number; end: boolean; v: string }) => <Tap accessibilityRole="button" accessibilityLabel={`${t(DAYS[d]!)} ${t(end ? 'to' : 'from')} ${clock(v)}`} onPress={() => setEdit({ d, end })} style={{ backgroundColor: C.field, borderWidth: 1, borderColor: C.line, borderRadius: R.s, minHeight: 40, paddingHorizontal: 10, justifyContent: 'center' }}><T s="small" w="semi" color={C.sage}>{clock(v)}</T></Tap>;
  return <Screen head={<Head title={t('Where and when you work')} />} footer={<Button busy={save.isPending} disabled={wrong} onPress={() => save.mutate()}>{t('Save changes')}</Button>}>
    <Card style={{ gap: 4 }}><H>{t('Working hours')}</H><Segments value={any ? 'any' : 'own'} onChange={(x) => { setAny(x === 'any'); if (x === 'own' && !slots.length) setSlots(ORDER.slice(0, 6).map((weekday) => ({ weekday, startTime: '09:00', endTime: '18:00' }))); }} items={[{ value: 'any', label: t('Any time') }, { value: 'own', label: t('My own hours') }]} /><T s="small" color={C.soft} style={{ marginTop: 8 }}>{t(any ? 'Jobs can come on any day, at any time.' : 'Customers can book you only in these hours. On a day that is off, no jobs come.')}</T>{!any && !slots.length && <Notice tone="amber">{t('Every day is off, so no jobs will come to you.')}</Notice>}{!any && !!slots.length && <T s="small" color={C.soft}>{t('Touch a time to change it, or to choose 24 hours.')}</T>}{!any && ORDER.map((d) => { const list = of(d); return <View key={d} style={[row, { minHeight: 58, gap: 8, borderBottomWidth: d ? 1 : 0, borderColor: C.line }]}><Switch accessibilityLabel={t(DAYS[d]!)} value={!!list.length} onValueChange={(on) => setDay(d, on ? [{ weekday: d, startTime: '09:00', endTime: '18:00' }] : [])} trackColor={{ true: C.sage, false: C.strong }} thumbColor={C.white} /><T w="medium" color={list.length ? C.ink : C.faint} fit style={{ flex: 1 }}>{t(DAYS[d]!)}</T>{whole(list[0]) ? <Tap accessibilityRole="button" accessibilityLabel={`${t(DAYS[d]!)} ${t('24 hours')}`} onPress={() => setEdit({ d, end: false })} style={{ backgroundColor: C.sage, borderRadius: R.s, minHeight: 40, paddingHorizontal: 16, justifyContent: 'center' }}><T s="small" w="semi" color={C.white}>{t('24 hours')}</T></Tap> : list[0] ? <><Time d={d} end={false} v={list[0].startTime} /><T color={C.faint}>–</T><Time d={d} end v={list[0].endTime} /></> : <T s="small" color={C.faint}>{t('Off')}</T>}</View>; })}{wrong && <T s="small" color={C.bad}>{t('The end must be after the start.')}</T>}</Card>
    <Card style={{ gap: 10 }}><View><H>{t('How far do you travel?')}</H><T s="small" color={C.soft} style={{ marginTop: 2 }}>{t('Jobs farther than this never ring.')}</T></View><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{[...new Set([5, 10, 15, 25, 40, 60, 100, me.travelKm])].sort((a, b) => a - b).map((n) => <Chip key={n} on={n === far} onPress={() => setFar(n)}>{`${n} km`}</Chip>)}</View></Card>
    <Card><H>{t('Areas')}</H><T s="small" color={C.soft} style={{ marginTop: 2, marginBottom: 6 }}>{t('These help when a village has no position on our map.')}</T>{!places.list ? <Loading rows={2} height={48} /> : [...places.list.map((p) => ({ id: p.id, name: p.name, hint: p.within })), ...rest.map((a) => ({ id: a.id, name: a.name, hint: a.place }))].map((p) => <Tick key={p.id} on={areas.includes(p.id)} hint={p.hint ?? undefined} onPress={() => toggle(p.id)}>{p.name}</Tick>)}</Card>
    <Sheet art={CalendarClock} open={!!edit} onClose={() => setEdit(null)} title={edit ? `${t(DAYS[edit.d]!)}: ${t(edit.end ? 'to' : 'from')}` : ''}><View style={{ gap: 14 }}><Button small kind={whole(edit ? of(edit.d)[0] : undefined) ? undefined : 'soft'} onPress={() => { setDay(edit!.d, [{ weekday: edit!.d, startTime: '00:00', endTime: LAST }]); setEdit(null); }}>{t('24 hours')}</Button><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{(edit?.end ? [...TIMES.filter((x) => x > (of(edit.d)[0]?.startTime ?? '')), LAST] : TIMES).map((x) => <Chip key={x} on={x === now} onPress={() => put(x)}>{x === LAST ? t('Midnight') : clock(x)}</Chip>)}</View></View></Sheet>
  </Screen>;
}
