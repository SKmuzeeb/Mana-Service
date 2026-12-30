import { Download, Eye, HandCoins, Landmark, Plus, Send, WalletCards } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data-table';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { Button } from '@/components/ui/button';
import { Avatar, Empty, ErrorState, PageHead, Panel, Skeleton, Status, Tabs } from '@/components/ui/display';
import { FilterSelect, Input, NumberInput, SearchInput, Select } from '@/components/ui/fields';
import { Dialog, Sheet, useConfirm } from '@/components/ui/overlays';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago, cn, dateTime, inr, label, phoneText } from '@/lib/utils';

export const ENTRY: Record<string, string> = { earning: 'Job finished', cash_kept: 'Cash kept from the customer', withdrawal: 'Withdrawal', withdrawal_returned: 'Withdrawal returned', adjustment: 'Changed by our office' };
export default function Wallet() {
  const t = useT(), { values: v, update } = useListState(), s = useGet('/admin/wallet/summary').data, view = v.view === 'providers' ? 'providers' : 'withdrawals', [open, setOpen] = useState<string | null>(null);
  const figures: [string, string, string?][] = s ? [['To send now', inr(s.waitingAmount), s.waiting ? t('{n} withdrawals waiting', { n: s.waiting }) : t('Nothing is waiting')], ['In provider wallets', inr(s.owed), s.owedToUs > 0 ? t('{amount} owed to us', { amount: inr(s.owedToUs) }) : t('Not withdrawn yet')], ['Homiwell earned this month', inr(s.commissionMonth), t('Commission on finished jobs')], ['Providers earned this month', inr(s.sharedMonth), t('{amount} already sent', { amount: inr(s.paidMonth) })]] : [];
  return <><PageHead title={t('Wallets & withdrawals')} description={t('What providers and shops earned, what Homiwell keeps, and the money to send.')} />
    <dl className="mb-6 grid grid-cols-2 overflow-hidden rounded-panel border bg-white lg:grid-cols-4">{(s ? figures : [1, 2, 3, 4]).map((x, i) => <div key={i} className={cn('p-5', i % 2 === 1 && 'border-l', i > 1 && 'border-t lg:border-t-0', i === 2 && 'lg:border-l', !i && s?.waiting > 0 && 'bg-sand')}>{Array.isArray(x) ? <><dt className="text-xs text-muted">{t(x[0]!)}</dt><dd className="tnum mt-1 text-[24px] font-semibold leading-tight">{x[1]}</dd><dd className="mt-1 text-xs text-muted">{x[2]}</dd></> : <><Skeleton className="w-24" /><Skeleton className="mt-2 h-7 w-20" /></>}</div>)}</dl>
    <Tabs className="mb-4" value={view} onChange={(x) => update({ view: x === 'providers' ? x : undefined, search: undefined, status: undefined, sort: undefined })} items={[{ value: 'withdrawals', label: t('Withdrawals'), count: s?.waiting || undefined }, { value: 'providers', label: t('Provider wallets') }]} />
    {view === 'withdrawals' ? <Withdrawals key="w" onProvider={setOpen} /> : <Balances key="b" onProvider={setOpen} />}{open && <ProviderWallet id={open} close={() => setOpen(null)} />}</>;
}
const Person = ({ name, photo, hint }: { name: string; photo: string | null; hint: string }) => <div className="flex items-center gap-3"><Avatar name={name} src={photo} size={36} /><div className="min-w-0"><div className="truncate font-medium">{name}</div><div className="tnum text-xs text-muted">{hint}</div></div></div>;

function Withdrawals({ onProvider }: { onProvider: (id: string) => void }) {
  const t = useT(), go = useNavigate(), manage = useCan()('wallet.manage'), { values: v, update } = useListState(), [term, setTerm] = useSearch(v, update), confirm = useConfirm(), [pay, setPay] = useState<any>(null);
  const list = useList<any>('/admin/withdrawals', qs({ search: v.search, status: v.status, page: v.page }));
  const refuse = useAction((x: { id: string; reason: string }) => api.post(`/admin/withdrawals/${x.id}/reject`, { reason: x.reason }), { success: 'Refused. The money is back in their wallet.' });
  const columns: Column<any>[] = [
    { key: 'who', label: t('Who asks'), className: 'min-w-52', cell: (w) => <Person name={w.providerName} photo={w.providerPhoto} hint={[t(w.stallId ? 'Stall or restaurant' : 'Provider'), phoneText(w.providerPhone)].filter(Boolean).join(' · ')} /> },
    { key: 'amount', label: t('Amount'), align: 'right', cell: (w) => <span className="tnum text-base font-semibold">{inr(w.amount)}</span> }, { key: 'to', label: t('Send to'), cell: (w) => <span className="tnum whitespace-nowrap">{w.sentTo}</span> },
    { key: 'asked', label: t('Asked'), cell: (w) => <span title={dateTime(w.createdAt)} className="whitespace-nowrap text-muted">{ago(w.createdAt)}</span> },
    { key: 'state', label: t('Status'), cell: (w) => <div><Status value={w.status} />{(w.reference || w.reason) && <div className="mt-1 max-w-52 truncate text-xs text-muted" title={w.reference || w.reason}>{w.reference ? t('Reference {n}', { n: w.reference }) : w.reason}</div>}</div> },
  ];
  return <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search by name, phone or reference')} className="w-full sm:w-72" /><FilterSelect value={v.status} onChange={(status) => update({ status })} all={t('Any status')} options={['requested', 'paid', 'rejected', 'cancelled'].map((x) => ({ value: x, label: t(label(x)) }))} /><Button variant="outline" className="ml-auto" onClick={() => api.download(`/admin/withdrawals/export${qs({ search: v.search, status: v.status })}`).catch((e) => toast.error(e.message))}><Download />{t('Export')}</Button></div>
    <DataTable query={list} columns={columns} onPage={(p) => update({ page: String(p) })} onRow={(w) => (w.stallId ? go(`/stalls/${w.stallId}`) : onProvider(w.providerId))} actions={manage ? (w) => w.status === 'requested' && <div className="flex justify-end gap-2 whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => confirm({ art: 'wallet', title: t('Refuse this withdrawal?'), body: t('{amount} goes back to the wallet of {name}. They see your reason.', { amount: inr(w.amount), name: w.providerName }), confirm: t('Refuse'), danger: true, reason: { label: t('Reason'), required: true }, run: (reason) => refuse.mutateAsync({ id: w.id, reason }) })}>{t('Refuse')}</Button><Button size="sm" onClick={() => setPay(w)}><Send />{t('Mark as sent')}</Button></div> : undefined}
      empty={v.search || v.status ? <NoMatches clear={() => { setTerm(''); update({ search: undefined, status: undefined }); }} /> : <Empty icon={<HandCoins />} title={t('No withdrawals yet')}>{t('When a provider or a shop asks for their money, it appears here.')}</Empty>} />{pay && <Pay w={pay} close={() => setPay(null)} />}</Panel>;
}
/** Bank numbers stay masked until someone with the right to see them asks, as on the provider's page. */
function Account({ id, stall }: { id: string; stall?: boolean }) {
  const t = useT(), can = useCan()('providers.sensitive'), [full, setFull] = useState<any>(null), d = useGet(stall ? `/admin/stalls/${id}/bank` : `/admin/wallets/${id}`).data;
  const show = useAction(() => (stall ? api.post(`/admin/stalls/${id}/bank/reveal`) : api.post(`/admin/providers/${id}/reveal`, { what: 'bank' })), { onSuccess: (r) => { setFull(r); setTimeout(() => setFull(null), 60_000); } });
  if (!d) return <Skeleton className="h-28 rounded-panel" />;
  if (!d.bankName) return <p className="rounded-panel bg-warn-soft px-4 py-3 text-sm text-warn">{t('No bank account has been added yet.')}</p>;
  return <div className="rounded-panel border p-4"><div className="flex items-start gap-3"><Landmark className="mt-0.5 size-5 shrink-0 text-bronze" /><div className="min-w-0 flex-1"><p className="font-medium">{d.accountHolder}</p><p className="text-muted">{d.bankName} · {d.ifsc}</p><p className="tnum mt-1.5 text-base font-semibold">{full?.accountNumber ?? `•••• ${d.accountLast4}`}</p>{d.hasUpi && <p className="tnum text-muted">UPI: {full?.upiId ?? '••••'}</p>}</div>{can && !full && <Button size="sm" variant="ghost" loading={show.isPending} onClick={() => show.mutate()}><Eye />{t('Show')}</Button>}</div>{!can && <p className="mt-3 text-xs text-muted">{t('Only a Super Admin can see the full number.')}</p>}</div>;
}
function Pay({ w, close }: { w: any; close: () => void }) {
  const t = useT(), { form, onSubmit, pending } = useApiForm<{ reference: string }>(null, { reference: '' }, (x) => api.post(`/admin/withdrawals/${w.id}/paid`, x), { success: 'Recorded. They have been told.', onSuccess: close });
  return <Dialog open art="money" onClose={close} title={t('Send {amount} to {name}', { amount: inr(w.amount), name: w.providerName })} description={t('First send the money from your bank or UPI app. This page only records it and does not move any money.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={pending} onClick={onSubmit}>{t('I have sent it')}</Button></>}>
    <FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5"><Account id={w.stallId ?? w.providerId} stall={!!w.stallId} /><FormField name="reference" label={t('Bank or UPI reference number')} required hint={t('They see it, so that they can find the payment.')}>{(f, a) => <Input {...a} {...f} maxLength={100} />}</FormField></form></FormProvider></Dialog>;
}

function Balances({ onProvider }: { onProvider: (id: string) => void }) {
  const t = useT(), { values: v, update } = useListState(), [term, setTerm] = useSearch(v, update), list = useList<any>('/admin/wallets', qs({ search: v.search, sort: v.sort, page: v.page }));
  const columns: Column<any>[] = [{ key: 'who', label: t('Provider'), sort: 'name', className: 'min-w-52', cell: (p) => <Person name={p.fullName} photo={p.photoUrl} hint={phoneText(p.phone)} /> }, { key: 'earned', label: t('Earned in all'), sort: 'earned', align: 'right', cell: (p) => <span className="tnum">{inr(p.earned)}</span> },
    { key: 'balance', label: t('Balance'), sort: 'balance', align: 'right', cell: (p) => <span className={cn('tnum text-base font-semibold', p.balance < 0 && 'text-danger')}>{inr(p.balance)}</span> }, { key: 'last', label: t('Last change'), cell: (p) => <span className="text-muted">{ago(p.lastAt)}</span> }];
  return <Panel className="overflow-hidden"><div className="border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search by name or phone')} className="w-full sm:w-72" /></div><DataTable query={list} columns={columns} sort={v.sort} onSort={(sort) => update({ sort })} onPage={(p) => update({ page: String(p) })} onRow={(p) => onProvider(p.id)} empty={v.search ? <NoMatches clear={() => { setTerm(''); update({ search: undefined }); }} /> : <Empty icon={<WalletCards />} title={t('No wallets yet')}>{t('A provider’s wallet starts with their first finished job.')}</Empty>} /></Panel>;
}
function ProviderWallet({ id, close }: { id: string; close: () => void }) {
  const t = useT(), manage = useCan()('wallet.manage'), { data: d, error, refetch } = useGet(`/admin/wallets/${id}`), [change, setChange] = useState(false);
  return <Sheet open onClose={close} title={d?.fullName ?? t('Wallet')} footer={d && <><Button asChild variant="outline"><Link to={`/providers/${id}`}>{t('Open provider')}</Link></Button>{manage && <Button variant="outline" onClick={() => setChange(true)}><Plus />{t('Add or take money')}</Button>}</>}>
    {error ? <ErrorState error={error} retry={refetch} /> : !d ? <Skeleton className="h-40" /> : <><div className="on-navy mb-5 rounded-panel bg-brand p-5"><p className="text-sm text-muted">{t(d.balance < 0 ? 'They owe us' : 'Balance')}</p><p className="tnum mt-1 text-[30px] font-semibold leading-none text-gold">{inr(Math.abs(d.balance))}</p></div><Account id={id} />
      <h3 className="mb-1 mt-6 font-semibold">{t('In and out')}</h3>{d.entries.length ? <ul className="divide-y">{d.entries.map((e: any) => <li key={e.id} className="flex items-start justify-between gap-4 py-3"><div className="min-w-0"><p className="font-medium">{t(e.kind === 'earning' && e.amount < 0 ? 'Customer refunded' : ENTRY[e.kind]!)}</p><p className="text-xs text-muted">{e.bookingId ? <Link to={`/bookings/${e.bookingId}`} className="hover:text-brand">{e.bookingCode} · {e.serviceName}</Link> : e.note || e.sentTo}</p>{e.kind === 'earning' && e.amount > 0 && <p className="tnum text-xs text-muted">{t('Customer paid {total}, Homiwell keeps {fee}', { total: inr(e.total), fee: inr(e.total - e.providerEarning) })}</p>}</div><div className="shrink-0 text-right"><p className={cn('tnum font-semibold', e.amount > 0 ? 'text-brand' : 'text-danger')}>{e.amount > 0 ? '+' : '−'}{inr(Math.abs(e.amount))}</p><p className="text-2xs text-muted">{dateTime(e.createdAt)}</p></div></li>)}</ul> : <p className="text-muted">{t('Nothing has gone in or out yet.')}</p>}</>}
    {change && <Change id={id} close={() => setChange(false)} />}</Sheet>;
}
function Change({ id, close }: { id: string; close: () => void }) {
  const t = useT(), { form, onSubmit, pending } = useApiForm<any>(null, { way: 'add', amount: null, note: '' }, (x) => api.post(`/admin/wallets/${id}/adjust`, { amount: x.way === 'add' ? x.amount : -x.amount, note: x.note }), { success: 'Wallet changed', onSuccess: close });
  return <Dialog open onClose={close} title={t('Add or take money')} description={t('For a bonus, a fine, or cash that the provider handed in. The provider sees your reason.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={pending} onClick={onSubmit}>{t('Save')}</Button></>}>
    <FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5"><div className="grid gap-5 sm:grid-cols-2"><FormField name="way" label={t('What to do')}>{(f, a) => <Select {...a} value={f.value} onChange={f.onChange} options={[{ value: 'add', label: t('Add to the wallet') }, { value: 'take', label: t('Take from the wallet') }]} />}</FormField><FormField name="amount" label={t('Amount')} required>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField></div><FormField name="note" label={t('Reason')} required>{(f, a) => <Input {...a} {...f} maxLength={200} />}</FormField></form></FormProvider></Dialog>;
}
