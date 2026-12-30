import { Bike, HandCoins, IndianRupee, Phone, Plus, UserCheck } from '@/components/pictures';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, Empty, ErrorState, PageHead, Panel, Skeleton, Status } from '@/components/ui/display';
import { Select } from '@/components/ui/fields';
import { useCan } from '@/lib/auth';
import { useGet, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn, inr, month as monthName, num, phoneText, today } from '@/lib/utils';
import { ProviderForm } from './providers';
import { PayForm } from './stall-detail';

interface Person { id: string; fullName: string; phone: string; photoUrl: string | null; status: string; place: string | null; monthlySalary?: number | null; delivered: number; open: number; hasArea: boolean; cash?: number; paid?: number }
const months = () => { const [y, m] = today().split('-').map(Number) as [number, number]; return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); }); };
/** Their salary, what they delivered, and customers' cash that they still have to hand in. */
export default function DeliveryTeam() {
  const t = useT(), can = useCan(), go = useNavigate(), { values: v, update } = useListState(), month = v.month ?? today().slice(0, 7), { data, error, refetch } = useGet<{ team: Person[] }>(`/admin/delivery-team?month=${month}`), [adding, setAdding] = useState(false), [act, setAct] = useState<{ p: Person; what: 'salary' | 'cash' } | null>(null);
  const money = can('wallet.view', 'wallet.manage'), pay = can('wallet.manage'), waiting = data?.team.filter((p) => p.status === 'pending') ?? [], team = data?.team.filter((p) => p.status !== 'pending') ?? [], add = can('providers.manage') && <Button onClick={() => setAdding(true)}><Plus />{t('Add delivery person')}</Button>;
  const total = (k: 'delivered' | 'cash' | 'paid') => team.reduce((n, p) => n + (p[k] ?? 0), 0);
  return <>
    <PageHead title={t('Delivery team')} description={t('They get a monthly salary, not commission. Cash from customers is handed in to you.')} actions={<><Select className="w-40" value={month} onChange={(x) => update({ month: x })} options={months().map((m) => ({ value: m, label: monthName(`${m}-01`) }))} aria-label={t('Month')} />{add}</>} />
    {error ? <Panel><ErrorState error={error} retry={refetch} /></Panel> : !data ? <Skeleton className="h-64 rounded-panel" /> : !data.team.length ? <Panel><Empty icon={<Bike />} title={t('No delivery people yet')} action={add}>{t('Add one yourself, or wait until someone chooses Delivery in the provider app.')}</Empty></Panel> : <div className="space-y-5">
      {!!waiting.length && <Panel className="border-warn/30 bg-warn-soft/40"><p className="px-5 pt-4 text-sm font-semibold">{t('Waiting for your approval')}</p><ul className="px-2 pb-2 pt-1">{waiting.map((p) => <li key={p.id} className="flex items-center gap-3 px-3 py-2"><Avatar name={p.fullName} src={p.photoUrl} size={36} /><div className="min-w-0 flex-1"><p className="truncate font-medium">{p.fullName}</p><p className="tnum truncate text-xs text-muted">{[phoneText(p.phone), p.place].filter(Boolean).join(' · ')}</p></div><Button asChild size="sm"><Link to={`/providers/${p.id}`}><UserCheck />{t('Check and approve')}</Link></Button></li>)}</ul></Panel>}
      {!!team.length && <Panel className={cn('grid gap-px overflow-hidden bg-line', money ? 'sm:grid-cols-3' : '')}>{([['delivered', 'Delivered this month', num(total('delivered'))], ...(money ? [['cash', 'Cash they have to hand in', inr(total('cash'))], ['paid', 'Salaries paid', inr(total('paid'))]] : [])] as string[][]).map(([k, l, n]) => <div key={k} className="bg-white px-5 py-4"><p className="text-xs text-muted">{t(l!)}</p><p className="tnum mt-1 text-[24px] font-semibold">{n}</p></div>)}</Panel>}
      {!!team.length && <Panel><ul className="divide-y">{team.map((p) => { const left = p.monthlySalary != null ? Math.max(0, p.monthlySalary - (p.paid ?? 0)) : null; return <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
        <Link to={`/providers/${p.id}`} className="group flex min-w-56 flex-1 items-center gap-3"><Avatar name={p.fullName} src={p.photoUrl} size={42} /><span className="min-w-0"><span className="flex items-center gap-2"><span className="truncate font-medium group-hover:text-brand">{p.fullName}</span>{!['active', 'approved'].includes(p.status) && <Status value={p.status} />}{p.open > 0 && <Badge tone="blue">{t(p.open === 1 ? '{n} open order' : '{n} open orders', { n: p.open })}</Badge>}{!p.hasArea && <Badge tone="red">{t('No area yet, so nothing rings')}</Badge>}</span><span className="tnum flex items-center gap-1.5 text-xs text-muted"><Phone className="size-3" />{phoneText(p.phone)}</span></span></Link>
        <Fact label={t('Delivered')}>{num(p.delivered)}</Fact>
        {money && <Fact label={t('Cash with them')}><span className={cn((p.cash ?? 0) > 0 && 'text-warn')}>{inr(p.cash)}</span></Fact>}
        {money && <Fact label={t('Salary')}>{p.monthlySalary == null ? <span className="font-normal text-muted">{t('Not set')}</span> : <>{inr(p.monthlySalary)}<span className="block text-xs font-normal text-muted">{left ? p.paid ? t('{n} left', { n: inr(left) }) : t('Not paid yet') : t('Paid')}</span></>}</Fact>}
        {pay && <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1"><Button size="sm" variant="outline" disabled={!p.cash || p.cash <= 0} onClick={() => setAct({ p, what: 'cash' })}><HandCoins />{t('Take cash')}</Button><Button size="sm" variant="soft" disabled={left === 0 && !!p.paid} onClick={() => setAct({ p, what: 'salary' })}><IndianRupee />{t('Pay salary')}</Button></div>}</li>; })}</ul></Panel>}</div>}
    {act?.what === 'cash' && <PayForm title={t('Cash from {name}', { name: act.p.fullName })} text={t('Record it when they put the money in your hand.')} path={`/admin/delivery-team/${act.p.id}/cash`} amount={act.p.cash ?? null} reference={false} done="Cash received" close={() => setAct(null)} />}
    {act?.what === 'salary' && <PayForm title={t('Salary for {name}, {month}', { name: act.p.fullName, month: monthName(`${month}-01`) })} text={t('Pay them first by cash, UPI or bank. This only records it; it does not move any money.')} path={`/admin/delivery-team/${act.p.id}/salary`} amount={act.p.monthlySalary != null ? Math.max(0, act.p.monthlySalary - (act.p.paid ?? 0)) : null} extra={{ month }} done="Salary recorded. They see it in their app." close={() => setAct(null)} />}
    {adding && <ProviderForm kind="goods" close={() => setAdding(false)} done={(p) => go(`/providers/${p.id}`)} />}
  </>;
}
const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="min-w-24"><p className="text-xs text-muted">{label}</p><div className="tnum font-semibold">{children}</div></div>;
