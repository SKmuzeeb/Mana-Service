import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/overlays';
import { useGet } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { basket, useBaskets } from '~/lib/basket';
import type { Category } from '~/lib/types';

const useNames = () => { const { lang } = useI18n(), cats = useGet<Category[]>(`/public/categories?lang=${lang}`, { staleTime: 5 * 60_000 }).data; return (id: string) => cats?.find((c) => c.id === id)?.name ?? '…'; };
/** The names of the groups that have something in their basket. */
export function useWaiting(but?: string) { const all = useBaskets(), name = useNames(); return Object.keys(all).filter((g) => g !== but).map((id) => ({ id, name: name(id) })); }
/** Different people bring different groups. They choose: two orders, or only the new one. */
export function TwoOrders({ group, onClose, onAdd }: { group: string; onClose: () => void; onAdd: () => void }) {
  const { t } = useI18n(), others = useWaiting(group), name = useNames(), a = others.map((x) => x.name).join(', ');
  return <Dialog open onClose={onClose} title={t('Your basket already has {name}', { name: a })} footer={<><Button variant="outline" onClick={() => { for (const x of others) basket.clear(x.id); onAdd(); onClose(); }}>{t('Remove {name}', { name: a })}</Button><Button onClick={() => { onAdd(); onClose(); }}>{t('Keep both, as two orders')}</Button></>}>
    <p className="text-sm">{t('{a} and {b} are brought by different people, so they are two separate orders. You can keep both, and one waits on hold while you order the other.', { a, b: name(group) })}</p></Dialog>;
}
/** Someone who comes to work, while a basket is waiting. */
export function VisitFirst({ onClose, onBook }: { onClose: () => void; onBook: () => void }) {
  const { t } = useI18n(), go = useNavigate(), list = useWaiting();
  return <Dialog open onClose={onClose} title={t('This is a visit, not a delivery')}>
    <p className="text-sm">{t('You have {name} in your basket. Someone else comes for this work, so it is booked by itself. Your basket stays on hold until you order it.', { name: list.map((x) => x.name).join(', ') })}</p>
    <div className="mt-5 flex flex-col gap-2"><Button onClick={() => { onClose(); onBook(); }}>{t('Book the visit, keep my basket')}</Button><Button variant="outline" onClick={() => go('/basket')}>{t('Order my basket first')}</Button><Button variant="outline" onClick={() => { for (const x of list) basket.clear(x.id); onClose(); onBook(); }}>{t('Empty the basket and book')}</Button></div></Dialog>;
}
