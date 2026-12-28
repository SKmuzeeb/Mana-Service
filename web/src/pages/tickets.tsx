import { CircleCheck, MessageSquareWarning, UserRoundX } from 'lucide-react';
import { Link } from 'react-router';
import { NoMatches, useSearch } from '@/components/list-page';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, Empty, ErrorState, PageHead, Panel, PanelHead, Skeleton, Status, Tabs } from '@/components/ui/display';
import { FilterSelect, SearchInput } from '@/components/ui/fields';
import { useConfirm } from '@/components/ui/overlays';
import { api, qs } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago, cn, dateTime, label, num } from '@/lib/utils';
import { ReviewList } from './reviews';

const KINDS: Record<string, string> = { provider: 'The professional', quality: 'Quality of the work', payment: 'Payment', app: 'The app', other: 'Something else' };
/** Everything customers complain about, and what they say about the work, in one place. */
export default function TicketsAndReviews() {
  const t = useT(), can = useCan(), { values: v, update } = useListState(), tickets = can('tickets.view'), view = tickets && v.view !== 'reviews' ? 'tickets' : 'reviews', s = useGet(tickets ? '/admin/issues/summary' : null).data;
  const show = (x: string) => update({ ...Object.fromEntries(Object.keys(v).map((k) => [k, undefined])), view: x === 'reviews' ? x : undefined });
  return <><PageHead title={t('Tickets & Reviews')} description={t('Complaints from customers, and how they rate the work.')} />
    {tickets && can('reviews.view') && <Tabs className="mb-5" value={view} onChange={show} items={[{ value: 'tickets', label: t('Tickets'), count: s ? s.open + s.inProgress : undefined }, { value: 'reviews', label: t('Reviews & Ratings') }]} />}
    {view === 'tickets' ? <Tickets s={s} /> : <ReviewList />}</>;
}

function Tickets({ s }: { s: any }) {
  const t = useT(), { values: v, update } = useListState(), [term, setTerm] = useSearch(v, update);
  const about = v.kind === 'provider,quality', list = useList<any>('/admin/issues', qs({ page: v.page ?? 1, pageSize: 20, search: v.search, status: v.status, kind: v.kind, providerId: v.providerId, id: v.ticket })), d = list.data, pages = d ? Math.ceil(d.meta.total / d.meta.pageSize) : 1;
  const filtered = v.search || v.status || v.kind || v.providerId || v.ticket, clear = () => { setTerm(''); update({ search: undefined, status: undefined, kind: undefined, providerId: undefined, providerName: undefined, ticket: undefined }); };
  const cards: [string, number | undefined, boolean, Record<string, string | undefined>, string][] = [
    ['New', s?.open, v.status === 'open', { status: 'open', kind: undefined }, 'text-danger'], ['Being worked on', s?.inProgress, v.status === 'in_progress', { status: 'in_progress', kind: undefined }, 'text-warn'],
    ['Open about a provider', s?.aboutProviders, about, { status: 'open,in_progress', kind: 'provider,quality' }, 'text-danger'], ['Solved', s?.resolved, v.status === 'resolved', { status: 'resolved', kind: undefined }, 'text-ok']];
  return <><div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([name, n, on, to, tone]) => <button key={name} type="button" aria-pressed={on} onClick={() => (on ? clear() : update({ ...to, ticket: undefined }))} className={cn('rounded-panel border bg-white p-4 text-left transition-colors hover:border-brand/50', on && 'border-brand ring-1 ring-brand')}><span className={cn('tnum block text-[28px] font-semibold leading-none', n ? tone : 'text-muted')}>{n === undefined ? '–' : num(n)}</span><span className="mt-1.5 block text-xs text-muted">{t(name)}</span></button>)}</div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"><Panel className="min-w-0 overflow-hidden"><div className="flex flex-wrap gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search tickets')} className="w-full sm:w-60" /><FilterSelect value={v.status} onChange={(status) => update({ status })} all={t('Any status')} options={['open', 'in_progress', 'resolved'].map((x) => ({ value: x, label: t(label(x)) }))} /><FilterSelect value={v.kind} onChange={(kind) => update({ kind })} all={t('Any topic')} options={Object.entries(KINDS).map(([value, x]) => ({ value, label: t(x) }))} /><div className="w-full sm:w-44"><Picker source="provider" value={v.providerId ? { id: v.providerId, name: v.providerName ?? '' } : null} onChange={(x) => update({ providerId: x?.id, providerName: x?.name })} placeholder={t('Any provider')} /></div>{v.ticket && <Button size="sm" variant="ghost" onClick={clear}>{t('Show all tickets')}</Button>}</div>
      {list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : !d ? <div className="space-y-6 p-5">{[1, 2, 3].map((i) => <div key={i} className="space-y-2"><Skeleton className="w-40" /><Skeleton className="w-3/4" /></div>)}</div>
        : d.data.length ? <ul className={cn('divide-y transition-opacity', list.isPlaceholderData && 'opacity-60')}>{d.data.map((i) => <Ticket key={i.id} i={i} />)}</ul> : filtered ? <NoMatches clear={clear} /> : <Empty icon={<CircleCheck />} title={t('No tickets')}>{t('When a customer taps “Report a problem”, it appears here.')}</Empty>}
      {pages > 1 && d && <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted"><span className="tnum">{t('Page {page} of {pages}', { page: d.meta.page, pages })}</span><span className="flex gap-2"><Button size="sm" variant="outline" disabled={d.meta.page <= 1} onClick={() => update({ page: String(d.meta.page - 1) })}>{t('Previous')}</Button><Button size="sm" variant="outline" disabled={d.meta.page >= pages} onClick={() => update({ page: String(d.meta.page + 1) })}>{t('Next')}</Button></span></div>}</Panel>
      {!!s?.providers?.length && <Panel><PanelHead title={t('Most complaints')} hint={t('Providers with tickets')} /><ul className="px-3 pb-3">{s.providers.map((p: any) => <li key={p.id}><button type="button" aria-pressed={v.providerId === p.id} onClick={() => update(v.providerId === p.id ? { providerId: undefined, providerName: undefined } : { providerId: p.id, providerName: p.name, ticket: undefined })} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-canvas aria-pressed:bg-canvas"><Avatar name={p.name} size={32} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name}</span><span className="tnum block text-xs text-muted">{p.ratingCount ? `${Number(p.ratingAvg).toFixed(1)} ★ (${p.ratingCount})` : t('No ratings yet')}</span></span><span className="text-right text-xs"><b className="tnum block text-sm font-semibold">{p.tickets}</b>{p.unresolved > 0 && <span className="text-danger">{t('{n} open', { n: p.unresolved })}</span>}</span></button></li>)}</ul></Panel>}</div></>;
}

function Ticket({ i }: { i: any }) {
  const t = useT(), can = useCan(), confirm = useConfirm(), manage = can('tickets.manage');
  const save = useAction((b: { status: string; resolution?: string }) => api.patch(`/admin/issues/${i.id}`, b), { success: 'Ticket updated' });
  return <li className={cn('border-l-[3px] px-5 py-5', i.status === 'open' ? 'border-l-danger' : i.status === 'in_progress' ? 'border-l-warn' : 'border-l-transparent')}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="text-base font-semibold">{i.subject}</h3><Status value={i.status} /><Badge tone={['provider', 'quality'].includes(i.kind) ? 'red' : 'gray'}>{t(KINDS[i.kind] ?? 'Something else')}</Badge><time title={dateTime(i.createdAt)} className="ml-auto text-xs text-muted">{ago(i.createdAt)}</time></div>
    {i.description && <p className="mt-1.5 max-w-[70ch] whitespace-pre-line [overflow-wrap:anywhere]">{i.description}</p>}
    <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm"><div><dt className="text-xs text-muted">{t('Customer')}</dt><dd><Link to={`/customers/${i.customerId}?tab=issues`} className="hover:text-brand">{i.customerName}</Link></dd></div>
      {i.bookingCode && <div><dt className="text-xs text-muted">{t('Booking')}</dt><dd><Link to={`/bookings/${i.bookingId}`} className="tnum hover:text-brand">{i.bookingCode}</Link>{i.serviceName && ` · ${i.serviceName}`}</dd></div>}
      {i.providerName && <div><dt className="text-xs text-muted">{t('Provider')}</dt><dd className="flex items-center gap-1.5">{['provider', 'quality'].includes(i.kind) && <UserRoundX className="size-4 text-danger" />}<Link to={`/providers/${i.providerId}`} className="font-medium hover:text-brand">{i.providerName}</Link><span className="tnum text-muted">{Number(i.providerRating) > 0 && `${Number(i.providerRating).toFixed(1)} ★ · `}{t(i.providerTickets === 1 ? '{n} ticket' : '{n} tickets', { n: i.providerTickets })}</span></dd></div>}</dl>
    {i.resolution && <div className="mt-3 max-w-[70ch] rounded-[10px] bg-canvas px-4 py-3"><p className="text-xs font-medium text-muted">{t('What we told the customer')}</p><p className="mt-0.5 whitespace-pre-line">{i.resolution}</p></div>}
    {manage && <div className="mt-3 flex flex-wrap gap-2">{i.status === 'open' && <Button size="sm" variant="outline" loading={save.isPending} onClick={() => save.mutate({ status: 'in_progress' })}><MessageSquareWarning />{t('Start working on it')}</Button>}
      {i.status !== 'resolved' ? <Button size="sm" onClick={() => confirm({ title: t('Resolve this issue?'), body: t('The customer sees your explanation in the app.'), confirm: t('Resolve'), reason: { label: t('How it was resolved'), required: true }, run: (resolution) => save.mutateAsync({ status: 'resolved', resolution }) })}><CircleCheck />{t('Resolve')}</Button> : <Button size="sm" variant="ghost" onClick={() => save.mutate({ status: 'open' })}>{t('Reopen')}</Button>}</div>}</li>;
}
