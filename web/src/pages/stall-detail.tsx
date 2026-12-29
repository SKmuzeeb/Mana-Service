import { ArrowLeft, ChevronDown, EllipsisVertical, IndianRupee, MapPin, MessageCircle, Package, Pencil, Phone, Plus, Store, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { BookingHistory } from '@/components/booking-list';
import { FormField } from '@/components/form-field';
import { Thumb } from '@/components/icons';
import { ImageField } from '@/components/pickers';
import { Questions } from '@/components/questions';
import { DAYS } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { Badge, DetailSkeleton, Empty, ErrorState, Panel, PanelHead, Skeleton, Tabs } from '@/components/ui/display';
import { Input, NumberInput, SearchInput, Select, Switch, Textarea } from '@/components/ui/fields';
import { Dialog, Menu, Sheet, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { LANGUAGES, useT } from '@/lib/i18n';
import type { Category, Stall, StallItem } from '@/lib/types';
import { quantity, steps, UNITS } from '@/lib/units';
import { clock, cn, dateTime, inr, phoneText } from '@/lib/utils';
import { StallForm, useOpenStall } from './stalls';

export default function StallDetail() {
  const { id } = useParams(), t = useT(), can = useCan(), confirm = useConfirm(), go = useNavigate(), { data: x, error, refetch } = useGet<Stall>(`/admin/stalls/${id}`), cats = useGet<Category[]>('/admin/categories').data;
  const [tab, setTab] = useState('items'), [edit, setEdit] = useState(false), open = useOpenStall(), del = useAction(() => api.del(`/admin/stalls/${id}`), { success: 'Stall removed', onSuccess: () => go('/stalls') });
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!x) return <DetailSkeleton />;
  const manage = can('services.publish'), money = can('wallet.view', 'wallet.manage'), groups = cats?.filter((c) => !c.parentId && c.kind === 'goods') ?? [];
  return <>
    <Link to="/stalls" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />{t('All stalls')}</Link>
    <header className="mb-6 flex flex-wrap items-start gap-5">{x.photoUrl ? <img src={x.photoUrl} alt="" className="size-20 rounded-panel object-cover" /> : <span className="grid size-20 place-items-center rounded-panel bg-brand-soft text-brand"><Store className="size-8" strokeWidth={1.5} /></span>}
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-3"><h1 className="text-[22px] font-semibold leading-tight">{x.name}</h1><Badge tone={x.isOpen ? 'green' : 'gray'}>{t(x.isOpen ? 'Taking orders' : 'Closed for now')}</Badge></div>
        <p className="mt-1 text-sm text-muted">{x.categoryName} · {clock(x.opensAt)} – {clock(x.closesAt)}{x.daysOff.length > 0 && ` · ${t('Closed on {days}', { days: x.daysOff.map((d) => t(DAYS[d]!)).join(', ') })}`}</p>
        <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{x.phone && <a href={`tel:+91${x.phone}`} className="tnum flex items-center gap-1.5 hover:text-ink"><Phone className="size-3.5" />{[x.ownerName, phoneText(x.phone)].filter(Boolean).join(' · ')}</a>}{(x.address || x.place) && <span className="flex items-center gap-1.5"><MapPin className="size-3.5" />{[x.address, x.place].filter(Boolean).join(', ')}</span>}</div></div>
      <div className="flex flex-wrap items-center gap-2">{x.phone && <Button asChild variant="outline"><a href={`https://wa.me/91${x.phone}`} target="_blank" rel="noreferrer"><MessageCircle />{t('WhatsApp')}</a></Button>}{manage && <Button variant="outline" onClick={() => setEdit(true)}><Pencil />{t('Edit')}</Button>}{manage && <Button variant={x.isOpen ? 'outline' : 'primary'} loading={open.isPending} onClick={() => open.mutate({ id: x.id, isOpen: !x.isOpen })}>{t(x.isOpen ? 'Close for now' : 'Open the stall')}</Button>}
        {can('services.delete') && <Menu trigger={<Button variant="ghost" size="icon" aria-label={t('Actions')}><EllipsisVertical /></Button>} items={[{ label: t('Remove stall'), icon: <Trash2 />, danger: true, onSelect: () => confirm({ title: t('Remove “{name}”?', { name: x.name }), body: t('Its items go too. Old orders keep their records. This cannot be undone.'), confirm: t('Remove'), danger: true, run: () => del.mutateAsync() }) }]} />}</div></header>
    <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: 'items', label: t('Items'), count: x.itemCount }, ...(can('bookings.view') ? [{ value: 'orders', label: t('Orders'), count: x.openOrders || undefined }] : []), ...(money ? [{ value: 'money', label: t('Money') }] : [])]} />
    {tab === 'items' ? <Items stall={x} cats={cats ?? []} /> : tab === 'orders' ? <Panel className="overflow-hidden"><BookingHistory filter={`stallId=${x.id}`} /></Panel> : <Money stall={x} />}
    {edit && <StallForm stall={x} groups={groups} close={() => setEdit(false)} />}
  </>;
}

function Items({ stall: x, cats }: { stall: Stall; cats: Category[] }) {
  const t = useT(), can = useCan(), confirm = useConfirm(), manage = can('services.manage') && can('services.publish'), { data, error, refetch } = useGet<StallItem[]>(`/admin/stalls/${x.id}/items`), [term, setTerm] = useState(''), [form, setForm] = useState<{ item?: StallItem } | null>(null);
  const stock = useAction((i: StallItem) => api.patch(`/admin/stalls/${x.id}/items/${i.id}/stock`, { inStock: !i.inStock }), { success: (_, i) => (i.inStock ? 'Marked out of stock' : 'Back in stock') }), del = useAction((id: string) => api.del(`/admin/stalls/${x.id}/items/${id}`), { success: 'Item removed' });
  const add = manage && <Button onClick={() => setForm({})}><Plus />{t('Add item')}</Button>, list = data?.filter((i) => `${i.name} ${Object.values(i.names ?? {}).join(' ')}`.toLowerCase().includes(term.trim().toLowerCase()));
  return <Panel className="overflow-hidden"><div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">{!!data?.length && <SearchInput value={term} onChange={setTerm} placeholder={t('Search its items')} className="w-full sm:w-72" />}<span className="ml-auto">{!!data?.length && add}</span></div>
    {error ? <ErrorState error={error} retry={refetch} /> : !list ? <div className="space-y-4 p-5">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div> : !data!.length ? <Empty icon={<Package />} title={t('Add what this stall sells')} action={add}>{t('A photo, a name and a price are enough.')}</Empty> : !list.length ? <Empty compact title={t('No matches')} />
      : <ul className="divide-y">{list.map((i) => <li key={i.id} className={cn('flex items-center gap-3 px-4 py-3 hover:bg-canvas sm:gap-4', !i.inStock && 'bg-canvas/70')}><button type="button" disabled={!manage} onClick={() => setForm({ item: i })} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className={cn(!i.inStock && 'opacity-50')}><Thumb src={i.photoUrl} icon={i.categoryIcon} className="size-12" /></span><span className="min-w-0"><span className="block truncate font-medium">{i.name}</span><span className="block truncate text-xs text-muted">{[i.names?.te, i.fields.length > 0 && t(i.fields.length === 1 ? '1 question' : '{n} questions', { n: i.fields.length })].filter(Boolean).join(' · ')}</span></span></button>
        <span className="tnum shrink-0 text-right font-semibold">{inr(i.price)}<span className="block text-xs font-normal text-muted">{t('per {unit}', { unit: t(i.unit) })}</span></span>
        <label className="flex shrink-0 items-center gap-2 text-xs text-muted"><span className="hidden w-20 text-right sm:block">{t(i.inStock ? 'In stock' : 'Out of stock')}</span><Switch checked={i.inStock} disabled={!manage || stock.isPending} onChange={() => stock.mutate(i)} aria-label={`${t('In stock')}: ${i.name}`} /></label>
        {manage && <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={`${t('Actions')}: ${i.name}`}><EllipsisVertical /></Button>} items={[{ label: t('Edit'), icon: <Pencil />, onSelect: () => setForm({ item: i }) }, { label: t('Remove'), icon: <Trash2 />, danger: true, separated: true, hidden: !can('services.delete'), onSelect: () => confirm({ title: t('Remove “{name}”?', { name: i.name }), body: t('Customers will not see it any more. Old orders keep it.'), confirm: t('Remove'), danger: true, run: () => del.mutateAsync(i.id) }) }]} />}</li>)}</ul>}
    {form && <ItemForm key={form.item?.id ?? 'new'} stall={x} item={form.item} like={data?.[0]?.unit} cats={cats} close={() => setForm(null)} />}</Panel>;
}
/** The three things that matter on top; everything else keeps a sensible value and stays folded. */
function ItemForm({ stall: x, item: i, like, cats, close }: { stall: Stall; item?: StallItem; like?: string; cats: Category[]; close: () => void }) {
  const t = useT(), group = cats.find((c) => c.id === x.categoryId), under = (id: string): Category[] => cats.filter((c) => c.parentId === id).flatMap((c) => [c, ...under(c.id)]), parts = under(x.categoryId), units = [...new Set([...(group?.units ?? []), ...UNITS, ...(i ? [i.unit] : [])])], [again, setAgain] = useState(false), [round, setRound] = useState(0);
  const start = { name: { en: i?.names?.en ?? i?.name ?? '', te: i?.names?.te ?? '', hi: i?.names?.hi ?? '' }, description: i && i.description !== i.name ? i.description ?? '' : '', photoUrl: i?.photoUrl ?? null, categoryId: i?.categoryId ?? x.categoryId, price: i?.price ?? null, unit: i?.unit ?? like ?? group?.units[0] ?? 'piece', step: i?.step ?? 1, minQuantity: i?.minQuantity ?? null, maxQuantity: i?.maxQuantity ?? null, inStock: i?.inStock ?? true, fields: i?.fields ?? [] };
  const { form, onSubmit, pending } = useApiForm<any>(null, start, (v) => (i ? api.put(`/admin/stalls/${x.id}/items/${i.id}`, v) : api.post(`/admin/stalls/${x.id}/items`, v)), { success: i ? 'Item saved' : 'Item added. Customers can order it now.', onSuccess: () => { if (!again) return close(); const { categoryId, unit, step } = form.getValues(); form.reset({ ...start, categoryId, unit, step }); setRound(round + 1); } });
  const v = form.watch(), sizes = [...new Set([...steps(v.unit), ...(v.step ? [v.step] : [])])].sort((a, b) => a - b), errors = form.formState.errors as any, put = (k: string, y: unknown) => { form.setValue(k, y, { shouldDirty: true }); form.clearErrors(k); };
  return <Sheet open onClose={close} title={t(i ? 'Edit item' : 'Add item')} description={x.name} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button>{!i && <Button variant="soft" loading={pending && again} onClick={() => { setAgain(true); setTimeout(onSubmit); }}>{t('Save and add another')}</Button>}<Button loading={pending && !again} onClick={() => { setAgain(false); setTimeout(onSubmit); }}>{t('Save')}</Button></>}><FormProvider {...form}><form key={round} onSubmit={onSubmit} className="space-y-5">
    <div className="flex items-start gap-5"><FormField name="photoUrl" label={t('Photo')}>{(f) => <ImageField value={f.value} onChange={f.onChange} label={t('Add photo')} className="size-28" />}</FormField><FormField name="name.en" label={t('Name of the item')} required className="flex-1" hint={t('Telugu and Hindi are written by themselves.')}>{(f, a) => <Input {...a} {...f} autoFocus maxLength={120} placeholder={t('Such as Chicken curry cut')} />}</FormField></div>
    <div className="grid grid-cols-2 gap-5"><FormField name="price" label={t('Price')} required>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField><FormField name="unit" label={t('For one')}>{(f, a) => <Select {...a} value={f.value} onChange={(u) => { put('unit', u); if (!steps(u).includes(v.step)) put('step', 1); }} options={units.map((u) => ({ value: u, label: t(u) }))} />}</FormField></div>
    <FormField name="step" label={t('Customers add this much at a time')}>{(f) => <div className="flex flex-wrap gap-2">{sizes.map((n) => <button key={n} type="button" aria-pressed={v.step === n} onClick={() => f.onChange(n)} className={cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors', v.step === n ? 'border-brand bg-brand text-white' : 'border-line-strong hover:border-brand')}>{quantity(n, v.unit, t)}</button>)}</div>}</FormField>
    {parts.length > 0 && <FormField name="categoryId" label={t('Part of {name}', { name: group?.name ?? '' })}>{(f, a) => <Select {...a} value={f.value} onChange={f.onChange} options={[{ value: x.categoryId, label: t('Other') }, ...parts.map((c) => ({ value: c.id, label: c.name }))]} />}</FormField>}
    <Questions value={v.fields} onChange={(y) => put('fields', y)} errors={errors.fields} hint={t(group?.fields.length ? 'Asked only for this item, after the usual questions of {name}. For example “Which size?”' : 'Asked when they add this item. For example “Which cut?” or “Which size?”', { name: group?.name ?? '' })} />
    <details className="group rounded-[10px] border px-4 py-3"><summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">{t('More options')}<ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" /></summary><div className="space-y-5 pb-2 pt-4">
      <FormField name="description" label={t('Description')}>{(f, a) => <Textarea {...a} {...f} rows={2} maxLength={500} />}</FormField>
      <div className="grid grid-cols-2 gap-5"><FormField name="minQuantity" label={t('Smallest amount')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={t(v.unit)} />}</FormField><FormField name="maxQuantity" label={t('Largest amount')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={t(v.unit)} />}</FormField></div>
      {LANGUAGES.filter((l) => l.code !== 'en').map((l) => <FormField key={l.code} name={`name.${l.code}`} label={`${t('Name')} (${l.native})`}>{(f, a) => <Input {...a} {...f} lang={l.code} maxLength={120} placeholder={t('Written by itself')} />}</FormField>)}</div></details><button type="submit" className="hidden" />
  </form></FormProvider></Sheet>;
}

function Money({ stall: x }: { stall: Stall }) {
  const t = useT(), manage = useCan()('wallet.manage'), { data: d, error, refetch } = useGet(`/admin/stalls/${x.id}/payments`), [pay, setPay] = useState(false);
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!d) return <Skeleton className="h-40 rounded-panel" />;
  return <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]"><div className="on-navy rounded-panel bg-brand p-5"><p className="text-sm text-muted">{t('We owe this stall')}</p><p className="tnum mt-1 text-[30px] font-semibold leading-none text-gold">{inr(d.owed)}</p><p className="mt-3 text-sm text-muted">{t('Its share of everything delivered so far: {n}. Homiwell keeps {p}%.', { n: inr(d.earned), p: x.commissionPercent })}</p>{manage && d.owed > 0 && <Button variant="outline" className="mt-5 w-full" onClick={() => setPay(true)}><IndianRupee />{t('Record a payment')}</Button>}</div>
    <Panel><PanelHead title={t('Paid to the stall')} />{d.payments.length ? <ul className="divide-y border-t">{d.payments.map((y: any) => <li key={y.id} className="flex items-center justify-between gap-4 px-5 py-3"><div className="min-w-0"><p className="truncate font-medium">{y.reference || t('Payment')}</p><p className="text-xs text-muted">{[dateTime(y.createdAt), y.createdBy].filter(Boolean).join(' · ')}</p></div><span className="tnum font-semibold">{inr(y.amount)}</span></li>)}</ul> : <Empty compact icon={<IndianRupee />} title={t('No payments yet')}>{t('When you pay the stall by cash or UPI, record it here.')}</Empty>}</Panel>
    {pay && <PayForm title={t('Record a payment')} text={t('Pay the stall first by cash, UPI or bank. This only records it; it does not move any money.')} path={`/admin/stalls/${x.id}/payments`} amount={d.owed} close={() => setPay(false)} />}</div>;
}
export function PayForm({ title, text, path, amount, reference = true, extra, done = 'Payment recorded', close }: { title: string; text: string; path: string; amount: number | null; reference?: boolean; extra?: object; done?: string; close: () => void }) {
  const t = useT(), { form, onSubmit, pending } = useApiForm<any>(null, { amount, ...(reference && { reference: '' }) }, (v) => api.post(path, { ...v, ...extra }), { success: done, onSuccess: close });
  return <Dialog open onClose={close} title={title} description={text} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={pending} onClick={onSubmit}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5"><FormField name="amount" label={t('Amount')} required>{(f, a) => <NumberInput {...a} autoFocus value={f.value} onChange={f.onChange} prefix="₹" />}</FormField>{reference && <FormField name="reference" label={t('Note')} hint={t('Such as “UPI” or “Cash”, with the number if you have one.')}>{(f, a) => <Input {...a} {...f} maxLength={100} />}</FormField>}<button type="submit" className="hidden" /></form></FormProvider></Dialog>;
}
