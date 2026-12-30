import { useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { inr, qty } from '../lib/format';
import { need, useAction, useForm, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Dish, StallGroup } from '../lib/types';
import { useGo } from '../shared/nav';
import { Food, ChevronRight, Plus, Search, SearchX, Trash } from '../ui/icons';
import { Button, Card, Chip, Confirm, Empty, Failed, Field, Head, Input, Loading, Notice, Screen, T } from '../ui/kit';
import { C, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { AddStall, ItemPhoto, PhotoPick, useOwn } from './bits';

const useMenu = (on: boolean) => useQuery({ queryKey: ['/owner/items'], queryFn: () => api.get<Dish[]>('/owner/items'), enabled: on });
export const useGroups = () => useGet<StallGroup[]>('/owner/groups', {}, { fresh: 5 * 60_000 }).data;
const UNITS = ['plate', 'piece', 'kg', 'litre', 'packet', 'dozen', 'box', 'bottle', 'bunch'];
const steps = (unit: string) => (unit === 'kg' || unit === 'litre' ? [0.1, 0.25, 0.5, 1] : [1, 2, 5, 10]);

/** Everything they sell. Sold out is one touch, the rest one page. */
export function Menu() {
  const t = useT(), nav = useGo(), { stall: x, me } = useOwn(), q = useMenu(!!x), [term, setTerm] = useState(''), all = q.data, list = all?.filter((i) => `${i.name} ${Object.values(i.names ?? {}).join(' ')}`.toLowerCase().includes(term.trim().toLowerCase())), parts = [...new Set(list?.map((i) => i.categoryName))];
  return <Screen refresh={q.refetch} head={<Head back={false} over={x?.name ?? 'StallResto'} title={t(x?.type === 'stall' ? 'Your items' : 'Your menu')} sub={all?.length ? t('{n} items', { n: all.length }) : undefined}>{!!all && all.length > 8 && <Input plain icon={Search} placeholder={t('Search your items')} value={term} onChangeText={setTerm} />}</Head>} footer={x ? <Button icon={Plus} onPress={() => nav.navigate('Dish')}>{t('Add item')}</Button> : undefined}>
    {me && !x ? <AddStall /> : q.error && !all ? <Failed error={q.error} retry={q.refetch} /> : !list ? <Loading rows={5} height={84} /> : !all!.length ? <Empty icon={Food} title={t('Add your first item')}>{t('A name, a price and a photo are enough.')}</Empty> : !list.length ? <Empty icon={SearchX} title={t('No matches')} /> : parts.map((p) => <View key={p} style={{ gap: 8 }}>{parts.length > 1 && <T s="lead" w="semi" color={C.bronze}>{p}</T>}{list.filter((i) => i.categoryName === p).map((i) => <Row key={i.id} i={i} />)}</View>)}
  </Screen>;
}
function Row({ i }: { i: Dish }) {
  const t = useT(), nav = useGo(), save = useAction((inStock: boolean) => api.patch(`/owner/items/${i.id}`, { inStock })), on = save.isPending ? !!save.variables : i.inStock;
  return <Card style={[row, { padding: 12, gap: 8 }]}><Pressable accessibilityRole="button" accessibilityLabel={`${i.name}, ${inr(i.price)}`} onPress={() => nav.navigate('Dish', { id: i.id })} style={[row, { flex: 1, gap: 12 }]}><View style={{ opacity: on ? 1 : 0.45 }}><ItemPhoto src={i.photoUrl} /></View><View style={{ flex: 1, gap: 2 }}><T s="lead" w="semi" numberOfLines={2} color={on ? C.ink : C.faint}>{i.name}</T><T w="semi" color={C.navy}>{`${inr(i.price)} / ${t(i.unit)}`}</T></View><ChevronRight size={20} color={C.soft} /></Pressable>
    <View style={{ alignItems: 'center', width: 74 }}><Switch accessibilityLabel={`${i.name}: ${t('In stock')}`} value={on} disabled={save.isPending} onValueChange={(v) => save.mutate(v)} trackColor={{ true: C.navy, false: C.strong }} thumbColor={C.white} /><T s="tiny" w="semi" color={on ? C.soft : C.bad} fit>{t(on ? 'Available' : 'Sold out')}</T></View></Card>;
}

export function DishPage({ route }: { route: { params?: { id?: string } } }) {
  const t = useT(), id = route.params?.id, { stall } = useOwn(), q = useMenu(!!stall), groups = useGroups(), i = q.data?.find((x) => x.id === id);
  if (!stall || !groups || (id && !i)) return <Screen head={<Head title={t(id ? 'Change item' : 'Add item')} />}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />}</Screen>;
  return <DishForm key={i?.id ?? 'new'} i={i} group={groups.find((g) => g.id === stall.categoryId)} food={stall.type === 'restaurant'} categoryId={stall.categoryId} last={q.data?.at(-1)} />;
}
function DishForm({ i, group, food, categoryId, last }: { i?: Dish; group?: StallGroup; food: boolean; categoryId: string; last?: Dish }) {
  const t = useT(), nav = useGo(), [more, setMore] = useState(false), [gone, setGone] = useState(false), [again, setAgain] = useState(false), next = useRef(false), [round, setRound] = useState(0), units = [...new Set([...(food ? ['plate'] : group?.units ?? []), ...(i ? [i.unit] : []), ...(food ? ['piece', 'packet', 'box', 'bottle', 'litre', 'kg'] : UNITS)])];
  const save = useAction((b: object) => (i ? api.put(`/owner/items/${i.id}`, b) : api.post('/owner/items', b))), remove = useAction(() => api.del(`/owner/items/${i!.id}`), { success: 'Item removed', done: () => nav.goBack() });
  const f = useForm({ name: i?.names?.en ?? i?.name ?? '', te: i?.names?.te ?? '', price: i ? String(i.price) : '', photoUrl: i?.photoUrl ?? null as string | null, unit: i?.unit ?? last?.unit ?? units[0]!, step: i?.step ?? 1, categoryId: i?.categoryId ?? categoryId, description: i && i.description !== i.names?.en ? i.description ?? '' : '' }, (v) => ({ name: need(v.name, 'Enter a name'), price: Number(v.price) > 0 ? undefined : 'Enter a price' }), async (v) => {
    // A new name needs new words in Hindi. They are written by themselves.
    const same = v.name.trim() === (i?.names?.en ?? '');
    await save.mutateAsync({ name: { en: v.name.trim(), te: same || v.te.trim() !== (i?.names?.te ?? '') ? v.te.trim() : '', hi: same ? i?.names?.hi ?? '' : '' }, price: Number(v.price), photoUrl: v.photoUrl, unit: v.unit, step: v.step, categoryId: v.categoryId, description: v.description.trim(), minQuantity: i?.step === v.step && i.unit === v.unit ? i.minQuantity : null, maxQuantity: i?.maxQuantity ?? null, inStock: i?.inStock ?? true, fields: i?.fields ?? [] });
    toast(i ? 'Item saved' : 'Item added');
    if (next.current) { f.put('name')(''); f.put('te')(''); f.put('price')(''); f.put('photoUrl')(null); f.put('description')(''); setRound(round + 1); } else nav.goBack();
  });
  const send = (more: boolean) => { next.current = more; setAgain(more); void f.submit(); };
  return <Screen key={round} head={<Head over={t(food ? 'Your menu' : 'Your items')} title={t(i ? 'Change item' : 'Add item')} />} footer={<View style={{ flexDirection: 'row', gap: 8 }}>{!i && <Button kind="line" busy={f.busy && again} disabled={f.busy} style={{ flex: 1 }} onPress={() => send(true)}>{t('Save, add next')}</Button>}<Button busy={f.busy && !again} disabled={f.busy} style={{ flex: 1 }} onPress={() => send(false)}>{t('Save')}</Button></View>}>
    <Card style={{ gap: 18 }}><PhotoPick value={f.v.photoUrl} onChange={f.put('photoUrl')} />
      <Input name="Name of the item" need placeholder={t(food ? 'Such as Chicken biryani' : 'Such as Tomatoes')} maxLength={120} value={f.v.name} onChangeText={f.put('name')} error={f.errors.name} />
      <Input name="Price" need before="₹" keyboardType="decimal-pad" maxLength={8} value={f.v.price} onChangeText={(x) => f.put('price')(x.replace(/[^\d.]/g, ''))} error={f.errors.price} style={{ fontSize: 20 }} />
      <Field name="This price is for one"><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{units.map((u) => <Chip key={u} on={u === f.v.unit} onPress={() => { f.put('unit')(u); if (!steps(u).includes(f.v.step)) f.put('step')(1); }}>{t(u)}</Chip>)}</View></Field>
      {['kg', 'litre'].includes(f.v.unit) && <Field name="Customers can buy in steps of"><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{[...new Set([...steps(f.v.unit), f.v.step])].sort((a, b) => a - b).map((n) => <Chip key={n} on={n === f.v.step} onPress={() => f.put('step')(n)}>{qty(n, f.v.unit, t)}</Chip>)}</View></Field>}
      {!!group?.parts.length && <Field name="Part of the menu"><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{[...group.parts, { id: categoryId, name: t('Other') }].map((p) => <Chip key={p.id} on={p.id === f.v.categoryId} onPress={() => f.put('categoryId')(p.id)}>{p.name}</Chip>)}</View></Field>}
      {more || f.v.description || f.v.te ? <><Input name="A line about it" lines={2} maxLength={500} value={f.v.description} onChangeText={f.put('description')} /><Input name="Name in Telugu" hint="Leave it empty and we write it." maxLength={120} value={f.v.te} onChangeText={f.put('te')} /></> : <Button kind="plain" small icon={Plus} onPress={() => setMore(true)}>{t('Add a description')}</Button>}
      {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card>
    {i && <Button kind="bad" icon={Trash} onPress={() => setGone(true)}>{t('Remove this item')}</Button>}
    <Confirm art={Trash} open={gone} onClose={() => setGone(false)} title={t('Remove {name}?', { name: i?.name ?? '' })} body={t('Customers no longer see it. For a short time, use “Sold out” instead.')} yes={t('Remove')} no={t('Keep it')} danger busy={remove.isPending} onYes={() => remove.mutate(undefined)} />
  </Screen>;
}
