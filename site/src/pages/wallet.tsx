import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { ArrowUpRight, Banknote, CircleCheck, Clock3, Landmark, pictureUrl, Wallet as WalletIcon } from '@/components/pictures';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState, Skeleton } from '@/components/ui/display';
import { Input, NumberInput } from '@/components/ui/fields';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api, qs } from '@/lib/api';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import { ago, cn, dateTime, inr } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { friendCode, keepFriend } from '@/public/friend';
import { useTitle } from '~/lib/site';

interface Purse { balance: number; canWithdraw: boolean; minWithdrawal: number; waiting: { id: string; amount: number; sentTo: string; createdAt: string; onItsWay: boolean } | null; bank: { bankName: string; accountLast4: string } | null; invite: { code: string; url: string; reward: number; when: 'join' | 'booking'; friends: number; earned: number; canEnter: boolean } }
interface Entry { id: string; kind: string; amount: number; note: string | null; createdAt: string; bookingId: string | null; serviceName: string | null; withdrawalStatus: string | null; sentTo: string | null }
const KIND: Record<string, string> = { invite: 'A friend joined', used: 'Used for a booking', returned: 'Back from a booking', withdrawal: 'Withdrawal', withdrawal_returned: 'Withdrawal returned', adjustment: 'Changed by our office' }, box = 'rounded-panel border p-5 sm:p-6', SIZE = 20;

/** Money for the next bookings, or for their bank once they have had one, and the code for friends. */
export default function WalletPage() {
  const { t, lang } = useI18n(), ask = useConfirm(), { data: w, error, refetch } = useGet<Purse>('/customer/wallet', { refetchInterval: 30_000 }), [open, setOpen] = useState<'take' | 'bank' | null>(null), [size, setSize] = useState(SIZE), close = () => setOpen(null);
  const list = useQuery({ queryKey: ['/customer/wallet/entries', size, lang], queryFn: () => api.page<Entry>(`/customer/wallet/entries${qs({ pageSize: size, lang })}`) });
  const back = useAction((id: string) => api.post(`/customer/wallet/withdrawals/${id}/cancel`), { success: 'Withdrawal cancelled. The money is back in your wallet.' });
  useTitle(t('Your wallet'));
  if (!w) return <div className="wrap py-10">{error ? <ErrorState error={error} retry={() => refetch()} /> : <DetailSkeleton />}</div>;
  const can = !w.waiting && w.canWithdraw && w.balance >= w.minWithdrawal && w.balance > 0;
  return <div className="wrap max-w-[840px] pt-8"><Link to="/account" className="text-sm text-muted hover:text-brand">← {t('Account')}</Link><h1 className="mt-2 text-[28px] font-semibold tracking-tight">{t('Your wallet')}</h1>
    <section className="on-navy mt-5 rounded-[24px] bg-gradient-to-br from-[#36845f] to-brand-deep p-6 shadow-lift sm:p-8"><p className="text-sm text-white/80">{t('For your next bookings')}</p><p className="tnum mt-1 text-[44px] font-semibold leading-none tracking-tight text-gold">{inr(w.balance)}</p><div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">{can && <Button size="lg" className={goldButton} onClick={() => setOpen(w.bank ? 'take' : 'bank')}><ArrowUpRight />{t('Withdraw to my bank')}</Button>}{!can && !w.waiting && <span className="text-sm text-white/80">{w.canWithdraw ? t('You can withdraw from {amount}.', { amount: inr(w.minWithdrawal) }) : t('You can withdraw after your first booking is done and paid.')}</span>}</div></section>
    <div className="mt-6 space-y-6">
      {w.waiting && <section role="status" className="flex flex-wrap items-center gap-4 rounded-panel border border-sand-line bg-sand p-5"><Clock3 className="size-6 text-bronze" /><div className="min-w-0 flex-1"><p className="font-semibold">{t('{amount} is on its way', { amount: inr(w.waiting.amount) })}</p><p className="text-sm text-ink-soft">{t('Our office sends it to {account}. You asked {when}.', { account: w.waiting.sentTo, when: ago(w.waiting.createdAt) })}</p></div>{!w.waiting.onItsWay && <Button variant="outline" onClick={() => ask({ art: 'wallet', title: t('Cancel this withdrawal?'), body: t('The money goes back to your wallet.'), confirm: t('Cancel withdrawal'), keep: t('Keep it'), danger: true, run: () => back.mutateAsync(w.waiting!.id) })}>{t('Cancel')}</Button>}</section>}
      <section className={box}><h2 className="text-lg font-semibold">{t('How to use it')}</h2><p className="mt-1 text-muted">{t('Book a service. On the payment page, tap “Use from my wallet”. You pay only the rest.')}</p></section>
      {w.invite.reward > 0 && <Invite x={w.invite} />}
      {w.bank && <section className={cn(box, 'flex flex-wrap items-center gap-4')}><Landmark className="size-7 text-bronze" /><div className="min-w-0 flex-1"><p className="font-semibold">{w.bank.bankName}</p><p className="tnum text-sm text-muted">•••• {w.bank.accountLast4}</p></div><Button variant="outline" disabled={!!w.waiting} onClick={() => setOpen('bank')}>{t('Change')}</Button></section>}
      <section className={box}><h2 className="text-lg font-semibold">{t('In and out')}</h2>{!list.data ? <Skeleton className="mt-4 h-24" /> : !list.data.data.length ? <Empty compact icon={<WalletIcon />} title={t('Nothing here yet')}>{t('Money for inviting friends comes here.')}</Empty> : <ul className="mt-2 divide-y">{list.data.data.map((e) => <Line key={e.id} e={e} />)}</ul>}{(list.data?.meta.total ?? 0) > size && <Button variant="outline" className="mt-3 w-full" loading={list.isFetching} onClick={() => setSize(size + SIZE)}>{t('Show more')}</Button>}</section>
    </div>{open === 'take' && <Take w={w} close={close} />}{open === 'bank' && <Bank next={!w.bank && can} close={close} done={() => setOpen(!w.bank && can ? 'take' : null)} />}</div>;
}
function Invite({ x }: { x: Purse['invite'] }) {
  const t = useT(), amount = inr(x.reward), text = t('I use Shaan for repairs, cleaning and deliveries at home. Join with my code {code}: {url}', { code: x.code, url: x.url });
  const send = async () => { try { if ('share' in navigator) { await navigator.share({ text }); return; } await (navigator as Navigator).clipboard.writeText(text); toast.success(t('Copied. Paste it in a message to your friend.')); } catch { /* they closed it */ } };
  const f = useApiForm<{ code: string }>(null, { code: friendCode() }, (v) => api.post('/customer/invite', { code: v.code.trim() }), { success: 'Done. Your friend gets the thanks.', onSuccess: () => keepFriend('') });
  return <section className="overflow-hidden rounded-panel border"><div className="grid sm:grid-cols-[220px_minmax(0,1fr)]"><img src={pictureUrl('party')} alt="" className="h-40 w-full object-cover sm:h-full" /><div className="p-5 sm:p-6"><h2 className="text-xl font-semibold">{t('Get {amount} for each friend', { amount })}</h2><p className="mt-1 text-sm text-muted">{t(x.when === 'join' ? 'They create an account with your code and their mobile number' : 'They join with your code and finish their first booking')}. {t('{amount} comes to your wallet', { amount })}.</p>
    <div className="mt-4 flex flex-wrap items-center gap-3"><span aria-label={t('Your code')} className="tnum rounded-xl bg-brand-soft px-4 py-2 text-[22px] font-semibold tracking-[0.16em] text-brand">{x.code}</span><Button className={goldButton} onClick={() => void send()}>{t('Send my code')}</Button></div><p className="mt-4 text-sm text-muted">{t('Friends who joined')}: <b className="tnum text-ink">{x.friends}</b> · {t('You got')}: <b className="tnum text-ink">{inr(x.earned)}</b></p></div></div>
    {x.canEnter && <FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className="flex flex-wrap items-end gap-3 border-t p-5"><FormField name="code" label={t('Did a friend send you a code?')} className="min-w-48 flex-1">{(v, a) => <Input {...a} {...v} maxLength={12} autoCapitalize="characters" autoComplete="off" />}</FormField><Button type="submit" variant="outline" loading={f.pending}>{t('Save')}</Button></form></FormProvider>}</section>;
}
function Line({ e }: { e: Entry }) {
  const t = useT(), plus = e.amount > 0, inside = <><span className={cn('grid size-10 shrink-0 place-items-center rounded-full', plus ? 'bg-brand-soft text-brand' : 'bg-sand text-bronze')}>{plus ? <Banknote className="size-6" /> : <CircleCheck className="size-6" />}</span><span className="min-w-0 flex-1"><span className="block font-medium">{e.serviceName ?? t(KIND[e.kind] ?? e.kind)}</span><span className="block text-xs text-muted">{[e.serviceName && t(KIND[e.kind] ?? e.kind), e.note, e.kind === 'withdrawal' && e.withdrawalStatus === 'requested' && t('On its way'), e.sentTo, dateTime(e.createdAt)].filter(Boolean).join(' · ')}</span></span><span className={cn('tnum shrink-0 font-semibold', plus ? 'text-brand' : 'text-bronze')}>{plus ? '+' : '−'}{inr(Math.abs(e.amount))}</span></>;
  return <li>{e.bookingId ? <Link to={`/bookings/${e.bookingId}`} className="flex items-center gap-3 py-3 hover:bg-canvas">{inside}</Link> : <div className="flex items-center gap-3 py-3">{inside}</div>}</li>;
}
function Take({ w, close }: { w: Purse; close: () => void }) {
  const t = useT(), f = useApiForm<{ amount: number | null }>(null, { amount: w.balance }, (v) => api.post('/customer/wallet/withdrawals', v), { success: 'Our office has your request. We tell you when the money is sent.', onSuccess: close });
  return <Dialog open art="money" onClose={close} title={t('Withdraw money')} description={t('It goes to {account}. It usually takes a working day or two.', { account: `${w.bank!.bankName} •••• ${w.bank!.accountLast4}` })} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={f.pending} onClick={f.onSubmit}>{t('Withdraw')}</Button></>}><FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate><FormField name="amount" label={t('Amount')} required hint={t('Up to {n}', { n: inr(w.balance) })}>{(x, a) => <NumberInput {...a} value={x.value} onChange={x.onChange} prefix="₹" />}</FormField></form></FormProvider></Dialog>;
}
function Bank({ next, close, done }: { next: boolean; close: () => void; done: () => void }) {
  const t = useT(), f = useApiForm<any>(null, { accountHolder: '', bankName: '', accountNumber: '', ifsc: '', upiId: '' }, (v) => api.put('/customer/bank', v), { success: 'Bank details saved', onSuccess: done });
  return <Dialog open art="bank" onClose={close} title={t('Your bank account')} description={t('Account numbers are encrypted. Only the last four digits stay visible.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={f.pending} onClick={f.onSubmit}>{t(next ? 'Save and continue' : 'Save')}</Button></>}><FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">{[['accountHolder', 'Account holder'], ['bankName', 'Bank name'], ['accountNumber', 'Account number'], ['ifsc', 'IFSC code'], ['upiId', 'UPI ID']].map(([n, l]) => <FormField key={n} name={n!} label={t(l!)} required={n !== 'upiId'}>{(x, a) => <Input {...a} {...x} autoComplete="off" inputMode={n === 'accountNumber' ? 'numeric' : undefined} autoCapitalize={n === 'ifsc' ? 'characters' : undefined} />}</FormField>)}<button type="submit" className="hidden" /></form></FormProvider></Dialog>;
}
