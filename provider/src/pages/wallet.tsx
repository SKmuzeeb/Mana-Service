import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Banknote, CircleCheck, Clock3, HandCoins, Landmark, pictureUrl, Wallet as WalletIcon } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link } from 'react-router';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState, Skeleton } from '@/components/ui/display';
import { Input, NumberInput } from '@/components/ui/fields';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api, qs } from '@/lib/api';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import { ago, cn, date, dateTime, inr } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { useTitle } from '@/public/shell';
import { useMe } from '~/lib/me';

/** `available` can be taken out now. `later` still waits: the first part of it opens on `laterOn`. */
interface Money { balance: number; available: number; later: number; laterOn: string | null; waitDays: number; earned: number; earnedMonth: number; earnedToday: number; jobs: number; billed: number; commission: number; coming: number; withdrawn: number; waiting: { id: string; amount: number; sentTo: string; createdAt: string } | null; bank: { bankName: string; accountLast4: string } | null; minWithdrawal: number }
interface Entry { id: string; kind: string; amount: number; note: string | null; createdAt: string; bookingId: string | null; serviceName: string | null; total: number | null; providerEarning: number | null; withdrawalStatus: string | null; sentTo: string | null }
interface Split { id: string; name: string; commissionType: string; commissionValue: number; model: string | null; amount: number | null }
export const KIND: Record<string, string> = { earning: 'Job finished', cash_kept: 'Cash you kept', withdrawal: 'Withdrawal', withdrawal_returned: 'Withdrawal returned', adjustment: 'Changed by our office' };
const box = 'rounded-panel border p-5 sm:p-6', SIZE = 20;

/** Service work earns into a wallet. Deliveries are paid with a salary. */
export default function Page() { return useMe().kind === 'goods' ? <Salary /> : <Wallet />; }
function Salary() {
  const t = useT(), { lang } = useI18n(), { data: p, error, refetch } = useGet<{ today: number; month: number; total: number; cash: number; salary: { id: string; month: string; amount: number }[] }>('/provider/delivery', { refetchInterval: 30_000 });
  useTitle(t('Salary'));
  if (!p) return <div className="wrap py-10">{error ? <ErrorState error={error} retry={() => refetch()} /> : <DetailSkeleton />}</div>;
  return <div className="wrap max-w-[840px] pt-6 md:pt-10"><h1 className="text-[28px] font-semibold tracking-tight">{t('Salary')}</h1>
    <section className="on-navy mt-5 rounded-[24px] bg-gradient-to-br from-brand-deep to-[#2b3d63] p-6 shadow-lift sm:p-8"><p className="text-sm text-white/75">{t('Cash to give our office')}</p><p className="tnum mt-1 text-[44px] font-semibold leading-none tracking-tight text-gold">{inr(p.cash)}</p><p className="mt-3 max-w-md text-sm text-white/80">{t(p.cash ? 'You collected this from customers. It goes down when our office receives it.' : 'You have no cash to hand in.')}</p>
      <p className="mt-7 border-t border-white/15 pt-5 text-xs text-white/70">{t('Orders delivered')}</p><dl className="mt-2 grid grid-cols-3 divide-x divide-white/15">{([['Today', p.today], ['This month', p.month], ['Total', p.total]] as const).map(([l, n], i) => <div key={l} className={i ? 'pl-4' : ''}><dt className="text-xs text-white/70">{t(l)}</dt><dd className="tnum mt-0.5 text-lg font-semibold">{n}</dd></div>)}</dl></section>
    <section className={cn(box, 'mt-6')}><h2 className="text-lg font-semibold">{t('Salary received')}</h2>{p.salary.length ? <ul className="mt-2 divide-y">{p.salary.map((x) => <li key={x.id} className="flex justify-between gap-4 py-3"><span>{new Intl.DateTimeFormat(`${lang}-IN`, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${x.month}T00:00:00Z`))}</span><b className="tnum font-semibold">{inr(x.amount)}</b></li>)}</ul> : <Empty compact icon={<WalletIcon />} title={t('Nothing here yet')}>{t('When our office pays your salary, it appears here.')}</Empty>}</section></div>;
}
function Wallet() {
  const { t, lang } = useI18n(), ask = useConfirm(), { data: w, error, refetch } = useGet<Money>('/provider/wallet', { refetchInterval: 30_000 }), [open, setOpen] = useState<'take' | 'bank' | null>(null), [size, setSize] = useState(SIZE);
  const list = useQuery({ queryKey: ['/provider/wallet/entries', lang, size], queryFn: () => api.page<Entry>(`/provider/wallet/entries${qs({ lang, pageSize: size })}`), placeholderData: (x) => x }), split = useGet<Split[]>(`/provider/services/split?lang=${lang}`).data;
  const back = useAction((id: string) => api.post(`/provider/wallet/withdrawals/${id}/cancel`), { success: 'Withdrawal cancelled. The money is back in your wallet.' });
  useTitle(t('Wallet'));
  if (error && !w) return <div className="wrap py-10"><ErrorState error={error} retry={() => refetch()} /></div>;
  if (!w) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const can = !w.waiting && w.available >= w.minWithdrawal && w.available > 0, mine = w.billed - w.commission;
  return <div className="wrap max-w-[840px] pt-6 md:pt-10"><h1 className="text-[28px] font-semibold tracking-tight">{t('Wallet')}</h1>
    <section className="on-navy relative mt-5 overflow-hidden rounded-[24px] bg-gradient-to-br from-brand-deep to-[#2b3d63] p-6 shadow-lift sm:p-8"><span aria-hidden className="absolute -right-16 -top-24 size-72 rounded-full border border-gold-bright/30" /><span aria-hidden className="absolute -right-32 -top-40 size-[26rem] rounded-full border border-gold-bright/15" />
      <div className="relative"><p className="text-sm text-white/75">{t(w.balance < 0 ? 'You owe Homiwell' : 'You can withdraw now')}</p><p className="tnum mt-1 text-[44px] font-semibold leading-none tracking-tight text-gold">{inr(w.balance < 0 ? -w.balance : w.available)}</p>
        {w.later > 0 && <p className="mt-4 flex items-center gap-3 rounded-panel border border-white/15 bg-white/10 p-3 text-sm"><img src={pictureUrl('hourglass')} alt="" className="size-7" /><span><b className="block font-semibold">{t('{amount} more is on the way', { amount: inr(w.later) })}</b><span className="text-white/75">{w.waitDays <= 1 ? t('Today’s money can be withdrawn tomorrow.') : t('You can withdraw it from {date}.', { date: date(w.laterOn) })}</span></span></p>}
        {w.balance < 0 ? <p className="mt-3 max-w-md text-sm text-white/80">{t('You kept more cash than your share. It is taken off your next jobs by itself.')}</p> : <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2"><Button size="lg" className={cn('min-w-44', goldButton)} disabled={!can} onClick={() => setOpen(w.bank ? 'take' : 'bank')}><ArrowUpRight />{t('Withdraw')}</Button>{!can && !w.waiting && !(w.later > 0 && w.available === 0) && <span className="text-sm text-white/75">{t('You can withdraw from {amount}.', { amount: inr(w.minWithdrawal) })}</span>}</div>}
        <dl className="mt-7 grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-5">{[['Today', w.earnedToday], ['This month', w.earnedMonth], ['Open jobs', w.coming]].map(([l, n], i) => <div key={l} className={i ? 'pl-4' : ''}><dt className="text-xs text-white/70">{t(l as string)}</dt><dd className="tnum mt-0.5 text-lg font-semibold">{inr(n as number)}</dd></div>)}</dl></div></section>
    <div className="mt-6 space-y-6">
      {w.waiting && <section role="status" className="flex flex-wrap items-center gap-4 rounded-panel border border-sand-line bg-sand p-5"><Clock3 className="size-6 text-bronze" /><div className="min-w-0 flex-1"><p className="font-semibold">{t('{amount} is on its way', { amount: inr(w.waiting.amount) })}</p><p className="text-sm text-ink-soft">{t('Our office sends it to {account}. You asked {when}.', { account: w.waiting.sentTo, when: ago(w.waiting.createdAt) })}</p></div><Button variant="outline" loading={back.isPending} onClick={() => ask({ art: 'wallet', title: t('Cancel this withdrawal?'), body: t('The money goes back to your wallet.'), confirm: t('Cancel withdrawal'), keep: t('Keep it'), danger: true, run: () => back.mutateAsync(w.waiting!.id) })}>{t('Cancel')}</Button></section>}
      {w.billed > 0 && <section className={box}><h2 className="text-lg font-semibold">{t('Who gets what')}</h2><p className="mt-1 text-sm text-muted">{t('From all your finished jobs')}</p><div aria-hidden className="mt-4 flex h-3 overflow-hidden rounded-full"><span className="bg-brand" style={{ width: `${(mine / w.billed) * 100}%` }} /><span className="flex-1 bg-gold-bright" /></div>
        <dl className="mt-4 grid grid-cols-3 gap-4">{[['Customers paid', w.billed, ''], ['Your share', mine, 'bg-brand'], ['Homiwell fee', w.commission, 'bg-gold-bright']].map(([l, n, dot]) => <div key={l}><dt className="flex items-center gap-1.5 text-xs text-muted">{dot && <span className={cn('size-2 shrink-0 rounded-full', dot as string)} />}{t(l as string)}</dt><dd className="tnum mt-0.5 text-lg font-semibold">{inr(n as number)}</dd></div>)}</dl></section>}
      <section className={cn(box, 'flex flex-wrap items-center gap-4')}><span className="grid size-11 place-items-center rounded-full bg-sand text-bronze"><Landmark className="size-7" /></span><div className="min-w-0 flex-1"><p className="font-semibold">{w.bank ? w.bank.bankName : t('Add your bank account')}</p><p className="tnum text-sm text-muted">{w.bank ? `•••• ${w.bank.accountLast4}` : t('Your money is sent there when you withdraw.')}</p></div><Button variant="outline" disabled={!!w.waiting} onClick={() => setOpen('bank')}>{t(w.bank ? 'Change' : 'Add')}</Button></section>
      <section className={box}><h2 className="text-lg font-semibold">{t('In and out')}</h2>{!list.data ? <Skeleton className="mt-4 h-24" /> : !list.data.data.length ? <Empty compact icon={<WalletIcon />} title={t('Nothing here yet')}>{t('When you finish a paid job, your share comes here.')}</Empty> : <ul className="mt-2 divide-y">{list.data.data.map((e) => <Line key={e.id} e={e} />)}</ul>}
        {(list.data?.meta.total ?? 0) > size && <Button variant="outline" className="mt-3 w-full" loading={list.isFetching} onClick={() => setSize(size + SIZE)}>{t('Show more')}</Button>}</section>
      {!!split?.length && <section className={box}><h2 className="text-lg font-semibold">{t('Your share for each service')}</h2><p className="mt-1 text-sm text-muted">{t('For new bookings. A job you already have keeps its share.')}</p><ul className="mt-3 divide-y">{split.map((s) => <li key={s.id} className="flex items-center justify-between gap-4 py-3 text-sm"><span className="font-medium">{s.name}</span><Share s={s} /></li>)}</ul></section>}
    </div>
    {open === 'take' && <Take w={w} close={() => setOpen(null)} />}{open === 'bank' && <Bank next={!w.bank && can} close={() => setOpen(null)} done={() => setOpen(!w.bank && can ? 'take' : null)} />}</div>;
}
function Share({ s }: { s: Split }) {
  const t = useT(), fixed = s.amount != null && ['fixed', 'starting', 'hourly', 'range'].includes(s.model ?? ''), fee = !fixed ? 0 : Math.min(s.amount!, s.commissionType === 'percent' ? Math.round(s.amount! * s.commissionValue) / 100 : s.commissionValue);
  return <span className="tnum shrink-0 text-right"><b className="font-semibold">{fixed ? t('You get {amount}', { amount: inr(s.amount! - fee) }) : s.commissionType === 'percent' ? t('You get {n}%', { n: Math.round((100 - s.commissionValue) * 100) / 100 }) : t('You get the rest')}</b><span className="block text-xs text-muted">{fixed && s.model !== 'fixed' ? `${t('From')} ` : ''}{t('Homiwell fee {n}', { n: s.commissionType === 'percent' ? `${s.commissionValue}%` : inr(s.commissionValue) })}</span></span>;
}
function Line({ e }: { e: Entry }) {
  const t = useT(), plus = e.amount > 0, back = e.kind === 'earning' && !plus, text = <><span className={cn('grid size-10 shrink-0 place-items-center rounded-full', plus ? 'bg-brand-soft text-brand' : 'bg-sand text-bronze')}>{e.kind === 'cash_kept' ? <HandCoins className="size-6" /> : plus ? <Banknote className="size-6" /> : <CircleCheck className="size-6" />}</span>
    <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{e.serviceName ?? t(KIND[e.kind] ?? e.kind)}</span><span className="block text-xs text-muted">{e.serviceName ? `${t(back ? 'Customer refunded' : KIND[e.kind]!)} · ` : ''}{e.kind === 'withdrawal' && e.withdrawalStatus === 'requested' ? `${t('On its way')} · ` : ''}{e.kind === 'withdrawal' && e.sentTo ? `${e.sentTo} · ` : ''}{dateTime(e.createdAt)}</span>{e.kind === 'earning' && plus && e.total != null && e.providerEarning != null && <span className="tnum block text-xs text-muted">{t('Customer paid {total}, Homiwell fee {fee}', { total: inr(e.total), fee: inr(e.total - e.providerEarning) })}</span>}{e.note && <span className="block text-xs text-muted">{e.note}</span>}</span>
    <span className={cn('tnum shrink-0 font-semibold', plus ? 'text-brand' : 'text-bronze')}>{plus ? '+' : '−'}{inr(Math.abs(e.amount))}</span></>;
  return <li>{e.bookingId ? <Link to={`/jobs/${e.bookingId}`} className="flex items-center gap-3 py-3 hover:bg-canvas">{text}</Link> : <div className="flex items-center gap-3 py-3">{text}</div>}</li>;
}
function Take({ w, close }: { w: Money; close: () => void }) {
  const t = useT(), f = useApiForm<{ amount: number | null }>(null, { amount: w.available }, (v) => api.post('/provider/wallet/withdrawals', v), { success: 'Our office has your request. We tell you when the money is sent.', onSuccess: close });
  return <Dialog open art="money" onClose={close} title={t('Withdraw money')} description={t('It goes to {account}. Our office sends it by hand, usually within a working day or two.', { account: `${w.bank!.bankName} •••• ${w.bank!.accountLast4}` })} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={f.pending} onClick={f.onSubmit}>{t('Withdraw')}</Button></>}><FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate><FormField name="amount" label={t('Amount')} required hint={t('Up to {n}', { n: inr(w.available) })}>{(x, a) => <NumberInput {...a} value={x.value} onChange={x.onChange} prefix="₹" />}</FormField></form></FormProvider></Dialog>;
}
function Bank({ next, close, done }: { next: boolean; close: () => void; done: () => void }) {
  const t = useT(), f = useApiForm<any>(null, { accountHolder: '', bankName: '', accountNumber: '', ifsc: '', upiId: '' }, (v) => api.put('/provider/me/bank', v), { success: 'Bank details saved', onSuccess: done });
  return <Dialog open art="bank" onClose={close} title={t('Your bank account')} description={t('Account numbers are encrypted. Only the last four digits stay visible.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={f.pending} onClick={f.onSubmit}>{t(next ? 'Save and continue' : 'Save')}</Button></>}><FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">{[['accountHolder', 'Account holder'], ['bankName', 'Bank name'], ['accountNumber', 'Account number'], ['ifsc', 'IFSC code'], ['upiId', 'UPI ID']].map(([n, l]) => <FormField key={n} name={n!} label={t(l!)} required={n !== 'upiId'}>{(x, a) => <Input {...a} {...x} autoComplete="off" inputMode={n === 'accountNumber' ? 'numeric' : undefined} autoCapitalize={n === 'ifsc' ? 'characters' : undefined} />}</FormField>)}<button type="submit" className="hidden" /></form></FormProvider></Dialog>;
}
