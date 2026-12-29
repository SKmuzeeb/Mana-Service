import { View } from 'react-native';
import { useCategories } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useGo } from '../shared/nav';
import { Button, Sheet, T } from '../ui/kit';
import { C } from '../ui/theme';
import { basket, useBaskets } from './basket';

/** The names of the groups that have something in their basket. */
export function useWaiting(but?: string) {
  const all = useBaskets(), cats = useCategories().data;
  return Object.keys(all).filter((g) => g !== but).map((id) => ({ id, name: cats?.find((c) => c.id === id)?.name ?? '…' }));
}
/** Different people bring different groups. They choose: two orders, or only the new one. */
export function TwoOrders({ group, onClose, onAdd }: { group: string; onClose: () => void; onAdd: () => void }) {
  const t = useT(), others = useWaiting(group), cats = useCategories().data, a = others.map((x) => x.name).join(', '), b = cats?.find((c) => c.id === group)?.name ?? '…';
  return <Sheet open onClose={onClose} title={t('Your basket already has {name}', { name: a })} footer={<View style={{ gap: 8 }}><Button onPress={() => { onAdd(); onClose(); }}>{t('Keep both, as two orders')}</Button><Button kind="line" onPress={() => { for (const x of others) basket.clear(x.id); onAdd(); onClose(); }}>{t('Remove {name}', { name: a })}</Button></View>}>
    <T color={C.soft}>{t('{a} and {b} are brought by different people, so they are two separate orders. You can keep both, and one waits on hold while you order the other.', { a, b })}</T></Sheet>;
}
/** Someone who comes to work, while a basket is waiting. */
export function VisitFirst({ onClose, onBook }: { onClose: () => void; onBook: () => void }) {
  const t = useT(), nav = useGo(), list = useWaiting(), go = (f: () => void) => { onClose(); f(); };
  return <Sheet open onClose={onClose} title={t('This is a visit, not a delivery')} footer={<View style={{ gap: 8 }}><Button onPress={() => go(onBook)}>{t('Book the visit, keep my basket')}</Button><Button kind="line" onPress={() => go(() => nav.navigate('Basket', { group: list[0]!.id }))}>{t('Order my basket first')}</Button><Button kind="line" onPress={() => go(() => { for (const x of list) basket.clear(x.id); onBook(); })}>{t('Empty the basket and book')}</Button></View>}>
    <T color={C.soft}>{t('You have {name} in your basket. Someone else comes for this work, so it is booked by itself. Your basket stays on hold until you order it.', { name: list.map((x) => x.name).join(', ') })}</T></Sheet>;
}
