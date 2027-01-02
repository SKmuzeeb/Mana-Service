import { Banknote, Headset, Mail, Phone, Store, Truck, Wrench } from '@/components/pictures';
import { useState } from 'react';
import { CategoryIcon } from '@/components/icons';
import { Badge } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useAction, useGet } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import { cn, phoneText } from '@/lib/utils';
import { KindPick, type Kind } from '@/public/kind';
import { useConfig } from '@/public/shell';
import type { Me } from '~/lib/types';
import { Offers } from './offer';

/** Service work or deliveries. Both tabs stay in sight, and once the work is fixed the other one says whom to ask. */
export function MyWork({ me, className }: { me: Me; className: string }) {
  const t = useT(), ask = useConfirm(), [seen, setSeen] = useState<Kind | null>(null), [first, setFirst] = useState<Kind | null>(null), kind = me.kind, tab = seen ?? kind ?? 'visit', fixed = !['pending', 'rejected'].includes(me.status);
  const choose = useAction((k: Kind) => api.put('/provider/me/kind', { kind: k }), { success: 'Changes saved', onSuccess: () => setSeen(null) });
  const change = () => ask({ art: 'scooter', title: t(tab === 'goods' ? 'Change to deliveries?' : 'Change to service work?'), body: t(tab === 'goods' ? 'The services you chose are removed. Deliveries are paid with a monthly salary.' : 'You then choose the services you do, and you earn from every job.'), confirm: t('Yes, change'), keep: t('Keep as it is'), run: () => choose.mutateAsync(tab) });
  return <section className={className}><h2 className="text-lg font-semibold">{t('My work')}</h2>
    {!kind ? <div className="mt-4 space-y-4"><p className="text-sm font-medium">{t('What work will you do?')}</p><KindPick value={first} onChange={setFirst} /><p className="text-sm text-muted">{t('After you are approved, only our Admin can change this.')}</p><Button disabled={!first} loading={choose.isPending} onClick={() => choose.mutate(first!)}>{t('Continue')}</Button></div> : <>
      <div role="tablist" className="mt-4 grid grid-cols-2 gap-1 rounded-xl border bg-canvas p-1">{(['visit', 'goods'] as const).map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setSeen(k)} className={cn('min-h-10 rounded-[9px] px-3 text-sm font-semibold transition-colors', tab === k ? 'bg-brand text-white' : 'text-muted hover:text-brand')}>{t(k === 'goods' ? 'Deliveries' : 'Service work')}</button>)}</div>
      {tab !== kind ? fixed ? <AskAdmin kind={kind} /> : <div className="flex flex-col items-center gap-3 px-4 py-8 text-center"><Round big>{tab === 'goods' ? <Truck /> : <Wrench />}</Round><p className="text-lg font-semibold">{t(tab === 'goods' ? 'Change to deliveries?' : 'Change to service work?')}</p><p className="max-w-sm text-sm text-muted">{t('You can still change this, because you are not approved yet. Later only our Admin can.')}</p><Button onClick={change}>{t('Yes, change')}</Button></div>
        : kind === 'visit' ? <Offers me={me} /> : <DeliveryWork />}</>}</section>;
}
const Round = ({ children, big }: { children: React.ReactNode; big?: boolean }) => <span className={cn('grid shrink-0 place-items-center rounded-full bg-sand text-bronze', big ? 'size-16 [&_svg]:size-8' : 'size-10 [&_svg]:size-5')}>{children}</span>;
function AskAdmin({ kind }: { kind: Kind }) {
  const t = useT(), c = useConfig(), goods = kind === 'goods';
  return <div className="flex flex-col items-center gap-3 px-4 py-8 text-center"><Round big><Headset /></Round><p className="text-lg font-semibold">{t(goods ? 'You do deliveries' : 'You do service work')}</p><p className="text-sm text-muted">{t(goods ? 'To change to service work, please contact our Admin.' : 'To change to deliveries, please contact our Admin.')}</p>
    <div className="mt-2 flex w-full flex-col justify-center gap-2 sm:flex-row">{c?.supportPhone && <Button asChild><a href={`tel:${c.supportPhone}`}><Phone />{phoneText(c.supportPhone)}</a></Button>}{c?.supportEmail && <Button asChild variant="outline"><a href={`mailto:${c.supportEmail}`}><Mail />{c.supportEmail}</a></Button>}</div></div>;
}
/** How deliveries work, and the shops they collect from. There is nothing to choose: every order can come to them. */
function DeliveryWork() {
  const { t, lang } = useI18n(), stalls = useGet<{ id: string; name: string; photoUrl: string | null; categoryName: string; categoryIcon: string; openNow: boolean }[]>(`/public/stalls?lang=${lang}`).data;
  return <div className="mt-5 space-y-6"><ul className="space-y-4">{([[<Store />, 'Collect from the shop', 'The order shows what to collect, and you can call the shop.'], [<Truck />, 'Bring it to the customer', 'As soon as you finish one order, the next one can ring.'], [<Banknote />, 'Get a monthly salary', 'Our office pays it. Give the cash you collect to our office.']] as const).map(([i, a, b]) => <li key={a} className="flex items-center gap-3"><Round>{i}</Round><div><p className="font-semibold">{t(a)}</p><p className="text-sm text-muted">{t(b)}</p></div></li>)}</ul>
    {!!stalls?.length && <div><h3 className="font-semibold">{t('Shops you collect from')}</h3><ul className="mt-2 divide-y">{stalls.map((x) => <li key={x.id} className="flex items-center gap-3 py-3"><span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-sand text-bronze">{x.photoUrl ? <img src={x.photoUrl} alt="" loading="lazy" className="size-full object-cover" /> : <CategoryIcon name={x.categoryIcon} className="size-6" />}</span><div className="min-w-0 flex-1"><p className="font-medium">{x.name}</p><p className="text-sm text-muted">{x.categoryName}</p></div><Badge tone={x.openNow ? 'green' : 'gray'}>{t(x.openNow ? 'Open' : 'Closed now')}</Badge></li>)}</ul></div>}</div>;
}
