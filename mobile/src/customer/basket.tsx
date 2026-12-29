import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { inr, qty } from '../lib/format';
import { useI18n, useT } from '../lib/i18n';
import { kept, phone } from '../lib/phone';
import type { Card as Service, InBasket, Item } from '../lib/types';
import { useGo } from '../shared/nav';
import { TwoOrders } from './mix';
import { ArrowRight, Basket, Minus, Plus, Trash } from '../ui/icons';
import { T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';
import { toast } from '../ui/toast';

/** One thing they want. The price is only for the bar; the real one always comes from the server. */
export interface Want { id: string; slug: string; quantity: number; amount: number; answers: Record<string, string> }
/** One basket for each shop, because each shop packs its own order. */
interface Kept { at: number; name: string; list: Want[] }
let all: Record<string, Kept> = (() => { try { return Object.fromEntries(Object.entries(JSON.parse(kept.basket ?? '{}') as Record<string, Kept>).filter(([, x]) => x.name)); } catch { return {}; } })();
const ears = new Set<() => void>(), near = (n: number) => Math.round(n * 1000) / 1000;
function save(group: string, list: Want[], name = all[group]?.name ?? '') {
  const { [group]: _, ...rest } = all;
  all = list.length ? { ...rest, [group]: { at: Date.now(), name, list } } : rest;
  phone.keep('basket', JSON.stringify(all));
  for (const f of ears) f();
}
const listen = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
export const useBaskets = () => useSyncExternalStore(listen, () => all);
/** The basket something belongs in. */
export const bagOf = (s: { stallId?: string | null; groupId: string }) => s.stallId ?? s.groupId;
/** The shop whose basket to show: the one they are in, or else the one they filled last. */
export const pickBasket = (b: Record<string, Kept>, group?: string) => (group && b[group] ? group : Object.keys(b).sort((x, y) => b[y]!.at - b[x]!.at)[0]);
export const basket = {
  put: (group: string, w: Want, name?: string) => { const list = all[group]?.list ?? []; save(group, list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w], name); },
  drop: (group: string, ids: string[]) => save(group, (all[group]?.list ?? []).filter((x) => !ids.includes(x.id))),
  clear: (group: string) => save(group, []),
  /** The same order again. Prices and questions may have changed since, so the basket page asks again. */
  again: (items: Item[]) => { const now = items.filter((x) => x.published); if (!now.length) return undefined; const g = bagOf(now[0]!); save(g, now.map((x) => ({ id: x.serviceId, slug: x.slug, quantity: Number(x.quantity), amount: x.price / x.quantity, answers: {} })), now[0]!.stallName ?? now[0]!.name); return g; },
};
export const inBasket = (s: Pick<Service, 'pricing' | 'onlineBooking' | 'groupId'>) => s.pricing?.model === 'unit' && s.onlineBooking && !!s.groupId;

/** A question that is about everything in the basket is asked once, below the list. The others stay with their own item. */
export function askedOf(items: InBasket['items'], list: Want[]) {
  const all = items.length > 1 ? (items[0]?.fields ?? []).filter((q) => items.every((x) => x.fields?.some((y) => y.key === q.key))) : [], once = new Set(all.map((q) => q.key));
  const value = Object.fromEntries(all.map((q) => [q.key, list.map((w) => w.answers[q.key]).find(Boolean) ?? '']));
  return { all, value, own: (s: InBasket['items'][number]) => (s.fields ?? []).filter((q) => !once.has(q.key)), of: (id: string): Record<string, string> => ({ ...list.find((w) => w.id === id)?.answers, ...value }) };
}
/** What is in the basket, with today's prices and the times that suit all of it. */
export function useInside(list: Want[]) {
  const { lang } = useI18n(), slugs = list.map((x) => x.slug).join(',');
  return useQuery({ queryKey: ['/public/basket', slugs, lang], enabled: !!slugs, placeholderData: keepPreviousData, queryFn: () => api.get<InBasket>(`/public/basket?slugs=${slugs}&lang=${lang}`) });
}
/** Adds one step, or takes it away. Below the least amount it leaves the basket. */
export function Step({ s, wide }: { s: Service; wide?: boolean }) {
  const filled = useBaskets(), g = bagOf(s), [ask, setAsk] = useState(false), t = useT(), mine = filled[g]?.list.find((x) => x.id === s.id), p = s.pricing, step = p.step ?? 1, min = p.minQuantity ?? step, max = p.maxQuantity ?? 100, high = wide ? 50 : 36;
  const set = (n: number) => { const q = near(n); if (q < min) basket.drop(g, [s.id]); else basket.put(g, { id: s.id, slug: s.slug, quantity: Math.min(q, max), amount: p.amount ?? 0, answers: mine?.answers ?? {} }, s.stallName ?? s.categoryName); };
  if (s.inStock === false && !mine) return <View style={[row, { height: high, borderRadius: R.m, justifyContent: 'center', backgroundColor: C.mid }]}><T s={wide ? 'lead' : 'small'} w="semi" color={C.soft}>{t('Out of stock')}</T></View>;
  if (!mine) return <><Pressable accessibilityRole="button" accessibilityLabel={`${t('Add')}: ${s.name}`} hitSlop={4} onPress={() => (!filled[g] && Object.keys(filled).length === 1 ? setAsk(true) : set(min))} style={({ pressed }) => [row, { height: high, borderRadius: R.m, justifyContent: 'center', gap: 6, backgroundColor: wide ? C.navy : C.sand, borderWidth: 1, borderColor: wide ? C.navy : '#EADBCA', opacity: pressed ? 0.7 : 1 }]}><Plus size={wide ? 22 : 18} color={wide ? C.white : C.goldInk} /><T s={wide ? 'lead' : 'small'} w="semi" color={wide ? C.white : C.goldInk}>{t(wide ? 'Add to basket' : 'Add')}</T></Pressable>{ask && <TwoOrders name={s.stallName ?? s.categoryName} group={g} onClose={() => setAsk(false)} onAdd={() => set(min)} />}</>;
  const side = (I: typeof Plus, name: string, on: () => void, off = false) => <Pressable accessibilityRole="button" accessibilityLabel={`${name}: ${s.name}`} disabled={off} hitSlop={4} onPress={on} style={({ pressed }) => ({ width: high, height: high, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : pressed ? 0.6 : 1 })}><I size={wide ? 22 : 18} color={C.white} /></Pressable>;
  return <View style={[row, { height: high, borderRadius: R.m, backgroundColor: C.navy }]}>{side(near(mine.quantity - step) < min ? Trash : Minus, t('Less'), () => set(mine.quantity - step))}<T s={wide ? 'lead' : 'small'} w="bold" color={C.white} center fit accessibilityLiveRegion="polite" style={{ flex: 1 }}>{qty(mine.quantity, p.unit, t)}</T>{side(Plus, t('More'), () => set(mine.quantity + step), near(mine.quantity + step) > max)}</View>;
}
/** Always at hand while something is in a basket. */
export function BasketBar({ group, bottom = 0 }: { group?: string; bottom?: number }) {
  const t = useT(), nav = useGo(), b = useBaskets(), g = pickBasket(b, group), list = g ? b[g]!.list : [];
  if (!g) return null;
  return <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: bottom + 12 }}><Pressable accessibilityRole="button" onPress={() => nav.navigate('Basket', { group: g })} style={({ pressed }) => [row, lift, { minHeight: 58, borderRadius: R.l, backgroundColor: C.navy, paddingHorizontal: 12, gap: 12, opacity: pressed ? 0.9 : 1, borderWidth: 1, borderColor: 'rgba(230,189,118,0.45)' }]}>
    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><Basket size={22} color={C.goldInk} /></View>
    <View style={{ flex: 1 }}><T w="bold" color={C.white} numberOfLines={1}>{inr(Math.round(list.reduce((n, x) => n + x.amount * x.quantity, 0) * 100) / 100)}</T><T s="small" color={C.onNavy} numberOfLines={1}>{[t(list.length === 1 ? '{n} item' : '{n} items', { n: list.length }), b[g]!.name, Object.keys(b).length > 1 && t('{n} orders', { n: Object.keys(b).length })].filter(Boolean).join(' • ')}</T></View>
    <T w="semi" color={C.goldBright}>{t('See basket')}</T><ArrowRight size={20} color={C.goldBright} /></Pressable></View>;
}
/** Things that are no longer sold, or are sold out, leave the basket. While the whole shop is closed they stay. */
export function useTidy(group: string, list: Want[], data: InBasket | undefined, ready: boolean) {
  const t = useT();
  useEffect(() => { if (!data || !ready) return; const out = data.stall?.isOpen === false ? [] : data.items.filter((x) => x.inStock === false && list.some((w) => w.id === x.id)), gone = list.filter((w) => !data.items.some((x) => x.id === w.id) || out.some((x) => x.id === w.id)); if (out.length) toast(t('{name} is sold out now, so we took it off your list.', { name: out.map((x) => x.name).join(', ') }), 'bad'); if (gone.length) basket.drop(group, gone.map((x) => x.id)); }, [data, ready]); // eslint-disable-line
}
