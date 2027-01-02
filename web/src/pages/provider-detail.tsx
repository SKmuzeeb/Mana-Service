import { BadgeCheck, Check, Eye, Landmark, Mail, MapPin, Pencil, Phone, ShieldCheck, X } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { BookingHistory } from '@/components/booking-list';
import { FormField } from '@/components/form-field';
import { GivePassword } from '@/components/give-password';
import { InviteNote } from '@/components/invite-note';
import { ReviewItem } from '@/components/review-item';
import { ScheduleView } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, DetailSkeleton, Empty, ErrorState, Info, Panel, PanelHead, Skeleton, Status, Tabs } from '@/components/ui/display';
import { Input, Select } from '@/components/ui/fields';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet, useList } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { date, inr, label, num, phoneText } from '@/lib/utils';
import { ProviderForm } from './providers';

const DOCS = { aadhaar: 'Aadhaar', pan: 'PAN', voter_id: 'Voter ID', driving_licence: 'Driving licence' } as Record<string, string>;
const VERBS: Record<string, string> = { approved: 'Approve', rejected: 'Reject', suspended: 'Suspend', active: 'Mark active', inactive: 'Mark inactive', pending: 'Reopen application' };
export default function ProviderDetail() {
  const { id } = useParams(); const t = useT(); const can = useCan(); const confirm = useConfirm();
  const { data: p, error, refetch } = useGet(`/admin/providers/${id}`);
  const goods = p?.kind === 'goods', [tab, setTab] = useState('overview'), [dialog, setDialog] = useState<null | 'edit' | 'identity' | 'bank'>(null);
  const status = useAction((b: { status: string; reason?: string }) => api.post(`/admin/providers/${id}/status`, b), { success: 'Provider updated' });
  const service = useAction((b: { id: string; status: string }) => api.patch(`/admin/providers/${id}/services/${b.id}`, { status: b.status }), { success: 'Service request updated' });
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!p) return <DetailSkeleton />;
  const change = (s: string) => { const why = ['rejected', 'suspended'].includes(s); confirm({ title: t(`${VERBS[s]} {name}?`, { name: p.fullName }), body: t({ approved: goods ? 'New orders will ring on their phone. Set their salary with Edit.' : 'They can start receiving bookings for their approved services.', rejected: 'They will see the reason you give.', suspended: 'They are signed out and cannot receive bookings. They will see the reason you give.', inactive: 'They will not be offered new bookings.', active: 'They can receive bookings again.', pending: 'The application goes back to pending.' }[s]!), confirm: t(VERBS[s]!), danger: why, reason: why ? { label: t('Reason'), required: true } : undefined, run: (reason) => status.mutateAsync({ status: s, reason }) }); };
  return <>
    <header className="mb-6 flex flex-wrap items-start gap-4"><Avatar name={p.fullName} src={p.photoUrl} size={64} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-3"><h1 className="text-[22px] font-semibold leading-tight">{p.fullName}</h1><Status value={p.status} />{p.kind && <Badge tone="blue">{t(goods ? 'Delivery · salary' : 'Service work · commission')}</Badge>}</div><div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-muted"><a href={`tel:+91${p.phone}`} className="tnum flex items-center gap-1.5 hover:text-ink"><Phone className="size-3.5" />{phoneText(p.phone)}</a>{p.email && <a href={`mailto:${p.email}`} className="flex items-center gap-1.5 hover:text-ink"><Mail className="size-3.5" />{p.email}</a>}{p.place && <span className="flex items-center gap-1.5"><MapPin className="size-3.5" />{p.place}</span>}</div>{p.statusReason && ['rejected', 'suspended'].includes(p.status) && <p className="mt-2 text-sm text-danger">{t('Reason')}: {p.statusReason}</p>}</div>
      <div className="flex flex-wrap gap-2">{can('providers.manage') && <Button variant="outline" onClick={() => setDialog('edit')}><Pencil />{t('Edit')}</Button>}{can('providers.approve') && <GivePassword of="providers" id={id!} name={p.fullName} />}{can('providers.approve') && p.nextStatuses.map((s: string) => <Button key={s} variant={s === 'approved' || (s === 'active' && p.status !== 'approved') ? 'primary' : ['rejected', 'suspended'].includes(s) ? 'dangerOutline' : 'outline'} onClick={() => change(s)}>{t(VERBS[s]!)}</Button>)}</div></header>
    <InviteNote of="providers" id={id!} invite={p.invite} manage={can('providers.manage')} />
    <Panel className="mb-5 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">{[[t('Rating'), p.ratingCount ? `${p.ratingAvg.toFixed(1)} ★` : '–', t('{n} reviews', { n: p.ratingCount })], [t('Completed'), num(p.stats.completed), t('{n} assigned in total', { n: p.stats.total })], [t('Upcoming'), num(p.stats.upcoming), ''], [t('Cancelled'), num(p.stats.cancelled), '']].map(([l, v, d]) => <div key={l} className="bg-white px-5 py-4"><div className="text-xs text-muted">{l}</div><div className="tnum mt-1 text-xl font-semibold">{v}</div><div className="min-h-5 text-xs text-muted">{d}</div></div>)}</Panel>
    <Tabs className="mb-5" value={tab} onChange={setTab} items={[{ value: 'overview', label: t('Profile') }, ...(can('bookings.view') ? [{ value: 'bookings', label: t('Booking history'), count: p.stats.total }] : []), ...(can('reviews.view') ? [{ value: 'reviews', label: t('Reviews'), count: p.ratingCount }] : [])]} />
    {tab === 'bookings' ? <Panel className="overflow-hidden"><BookingHistory filter={`providerId=${id}`} /></Panel> : tab === 'reviews' ? <Reviews id={id!} /> : <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        {goods ? <Panel><PanelHead title={t('Delivery and salary')} hint={t('Brings orders from every stall. Salary and cash are in the delivery team.')} action={<Button asChild size="sm" variant="outline"><Link to="/delivery-team">{t('Open delivery team')}</Link></Button>} />{p.monthlySalary !== undefined && <dl className="px-5 pb-3"><Info label={t('Salary for a month')}>{p.monthlySalary == null ? t('Not set') : inr(p.monthlySalary)}</Info></dl>}</Panel> : <Panel><PanelHead title={t('Services')} hint={t('What this provider offers')} />{p.services.length ? <ul className="divide-y border-t">{p.services.map((s: any) => <li key={s.id} className="flex items-center gap-3 px-5 py-3"><Link to={`/services/${s.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-brand">{s.name}</Link>{s.status === 'pending' && can('providers.approve') ? <><Button size="sm" variant="soft" onClick={() => service.mutate({ id: s.id, status: 'approved' })}><Check />{t('Approve')}</Button><Button size="sm" variant="ghost" onClick={() => service.mutate({ id: s.id, status: 'rejected' })}><X />{t('Reject')}</Button></> : <Status value={s.status} />}</li>)}</ul> : <p className="px-5 pb-5 text-muted">{t('No services yet. Use Edit to assign some.')}</p>}</Panel>}
        <Panel><PanelHead title={t('About')} /><div className="px-5 pb-3">{p.bio && <p className="mb-3 max-w-[68ch]">{p.bio}</p>}<dl><Info label={t('Experience')}>{t('{n} years', { n: p.experienceYears })}</Info><Info label={t('Address')}>{p.address || '–'}</Info><Info label={t('Travels up to')}>{p.travelKm} km</Info><Info label={t('Service areas')}>{p.areas.length ? p.areas.map((a: any) => `${a.name} (${t(label(a.type))})`).join(', ') : t('Not set')}</Info><Info label={t('Registered')}>{date(p.createdAt)}</Info><Info label={t('Approved')}>{date(p.approvedAt)}</Info></dl></div></Panel>
      </div>
      <div className="space-y-5">
        <Panel><PanelHead title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-brand" />{t('Identity')}</span>} action={<Status value={p.identity.status} />} /><div className="px-5 pb-5">{p.identity.documentLast4 ? <Secret id={id!} what="identity" mask={`${t(DOCS[p.identity.documentType]!)} •••• ${p.identity.documentLast4}`} /> : <p className="text-muted">{t('No document submitted.')}</p>}<div className="mt-3 flex flex-wrap gap-2">{can('providers.approve') && p.identity.status === 'pending' && <Verify id={id!} />}{can('providers.sensitive') && <Button size="sm" variant="outline" onClick={() => setDialog('identity')}>{t(p.identity.documentLast4 ? 'Replace document' : 'Add document')}</Button>}</div></div></Panel>
        <Panel><PanelHead title={<span className="flex items-center gap-2"><Landmark className="size-4 text-brand" />{t('Bank details')}</span>} /><div className="px-5 pb-5">{p.paymentDetails ? <><p className="font-medium">{p.paymentDetails.bankName}</p><p className="text-muted">{p.paymentDetails.accountHolder} · {p.paymentDetails.ifsc}</p><div className="mt-2"><Secret id={id!} what="bank" mask={`•••• ${p.paymentDetails.accountLast4}`} /></div></> : <p className="text-muted">{t('No bank details recorded.')}</p>}{can('providers.sensitive') && <Button size="sm" variant="outline" className="mt-3" onClick={() => setDialog('bank')}>{t(p.paymentDetails ? 'Replace bank details' : 'Add bank details')}</Button>}</div></Panel>
        <Panel><PanelHead title={t('Working hours')} /><div className="px-5 pb-4"><ScheduleView value={p.availability} any={p.anyTime} /></div></Panel>
      </div></div>}
    {dialog === 'edit' && <ProviderForm provider={p} close={() => setDialog(null)} done={() => {}} />}{dialog === 'identity' && <IdentityForm id={id!} close={() => setDialog(null)} />}{dialog === 'bank' && <BankForm id={id!} close={() => setDialog(null)} />}
  </>;
}
/** Full numbers are fetched only on request, shown for 30 seconds, and every view is written to the audit log. */
function Secret({ id, what, mask }: { id: string; what: 'identity' | 'bank'; mask: string }) {
  const t = useT(); const can = useCan()('providers.sensitive'); const [text, setText] = useState<string | null>(null);
  const show = useAction(() => api.post(`/admin/providers/${id}/reveal`, { what }), { onSuccess: (r) => { setText(r.documentNumber ?? [r.accountNumber, r.upiId].filter(Boolean).join(' · ')); setTimeout(() => setText(null), 30_000); } });
  return <div className="flex items-center justify-between gap-3"><span className="tnum font-medium">{text ?? mask}</span>{can && !text && <Button size="sm" variant="ghost" loading={show.isPending} onClick={() => show.mutate()}><Eye />{t('Show')}</Button>}</div>;
}
function Verify({ id }: { id: string }) {
  const t = useT(); const set = useAction((status: string) => api.patch(`/admin/providers/${id}/identity`, { status }), { success: 'Identity updated' });
  return <><Button size="sm" loading={set.isPending} onClick={() => set.mutate('verified')}><BadgeCheck />{t('Mark verified')}</Button><Button size="sm" variant="dangerOutline" onClick={() => set.mutate('rejected')}>{t('Reject')}</Button></>;
}
function Reviews({ id }: { id: string }) {
  const t = useT(); const { data } = useList<any>('/admin/reviews', `?providerId=${id}&pageSize=50`);
  return <Panel className="divide-y">{!data ? <div className="p-5"><Skeleton /></div> : data.data.length ? data.data.map((r) => <ReviewItem key={r.id} r={r} />) : <Empty compact title={t('No reviews yet')} />}</Panel>;
}
function IdentityForm({ id, close }: { id: string; close: () => void }) {
  const t = useT(); const { form, onSubmit, pending } = useApiForm<any>(null, { documentType: 'aadhaar', documentNumber: '' }, (v) => api.put(`/admin/providers/${id}/identity`, v), { success: 'Document saved', onSuccess: close });
  return <Dialog open onClose={close} title={t('Identity document')} description={t('The number is encrypted. Only the last four digits stay visible.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5"><FormField name="documentType" label={t('Document')}>{(f, a) => <Select {...a} value={f.value} onChange={f.onChange} options={Object.entries(DOCS).map(([value, l]) => ({ value, label: t(l) }))} />}</FormField><FormField name="documentNumber" label={t('Number')} required>{(f, a) => <Input {...a} {...f} autoComplete="off" />}</FormField><button type="submit" className="hidden" /></form></FormProvider></Dialog>;
}
function BankForm({ id, close }: { id: string; close: () => void }) {
  const t = useT(); const { form, onSubmit, pending } = useApiForm<any>(null, { accountHolder: '', bankName: '', ifsc: '', accountNumber: '', upiId: '' }, (v) => api.put(`/admin/providers/${id}/bank`, v), { success: 'Bank details saved', onSuccess: close });
  return <Dialog open onClose={close} title={t('Bank details')} description={t('Account numbers are encrypted. Only the last four digits stay visible.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">{[['accountHolder', 'Account holder'], ['bankName', 'Bank name'], ['accountNumber', 'Account number'], ['ifsc', 'IFSC code'], ['upiId', 'UPI ID']].map(([n, l]) => <FormField key={n} name={n!} label={t(l!)} required={n !== 'upiId'}>{(f, a) => <Input {...a} {...f} autoComplete="off" inputMode={n === 'accountNumber' ? 'numeric' : undefined} />}</FormField>)}<button type="submit" className="hidden" /></form></FormProvider></Dialog>;
}
