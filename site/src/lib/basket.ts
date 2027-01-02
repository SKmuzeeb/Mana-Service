import { useSyncExternalStore } from 'react';
import type { Card, InBasket, Item } from './types';

/** One thing they want. The price is only for the bar; the real one always comes from the server. */
export interface Want { id: string; slug: string; quantity: number; amount: number; answers: Record<string, string> }
/** One basket for each shop, because each shop packs its own order. */
interface Kept { at: number; name: string; list: Want[] }
const KEY = 'basket', read = (): Record<string, Kept> => { try { return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Kept>).filter(([, x]) => x.name)); } catch { return {}; } };
let all = read();
const ears = new Set<() => void>(), tell = () => { for (const f of ears) f(); };
addEventListener('storage', (e) => { if (e.key === KEY) { all = read(); tell(); } });
function save(group: string, list: Want[], name = all[group]?.name ?? '') {
  const { [group]: _, ...rest } = all;
  all = list.length ? { ...rest, [group]: { at: Date.now(), name, list } } : rest;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private window: it lasts until they leave */ }
  tell();
}
const listen = (f: () => void) => { ears.add(f); return () => { ears.delete(f); }; };
export const useBaskets = () => useSyncExternalStore(listen, () => all);
/** The basket something belongs in. */
export const bagOf = (s: { stallId?: string | null; groupId: string }) => s.stallId ?? s.groupId;
/** The shop whose basket to show: the one asked for, or else the one they filled last. */
export const pickBasket = (b: Record<string, Kept>, group?: string) => (group && b[group] ? group : Object.keys(b).sort((x, y) => b[y]!.at - b[x]!.at)[0]);
export const basket = {
  put: (group: string, w: Want, name?: string) => { const list = all[group]?.list ?? []; save(group, list.some((x) => x.id === w.id) ? list.map((x) => (x.id === w.id ? w : x)) : [...list, w], name); },
  drop: (group: string, ids: string[]) => save(group, (all[group]?.list ?? []).filter((x) => !ids.includes(x.id))),
  clear: (group: string) => save(group, []),
  again: (items: Item[]) => { const now = items.filter((x) => x.published); if (!now.length) return undefined; const g = bagOf(now[0]!); save(g, now.map((x) => ({ id: x.serviceId, slug: x.slug, quantity: Number(x.quantity), amount: x.price / x.quantity, answers: {} })), now[0]!.stallName ?? now[0]!.name); return g; },
};
/** A question that is about everything in the basket is asked once, below the list. The others stay with their own item. */
export function askedOf(items: InBasket['items'], list: Want[]) {
  const all = items.length > 1 ? (items[0]?.fields ?? []).filter((q) => items.every((x) => x.fields?.some((y) => y.key === q.key))) : [], once = new Set(all.map((q) => q.key));
  const value = Object.fromEntries(all.map((q) => [q.key, list.map((w) => w.answers[q.key]).find(Boolean) ?? '']));
  return { all, value, own: (s: InBasket['items'][number]) => (s.fields ?? []).filter((q) => !once.has(q.key)), of: (id: string): Record<string, string> => ({ ...list.find((w) => w.id === id)?.answers, ...value }) };
}
export const inBasket = (s: Pick<Card, 'pricing' | 'onlineBooking' | 'groupId'>) => s.pricing?.model === 'unit' && s.onlineBooking && !!s.groupId;
