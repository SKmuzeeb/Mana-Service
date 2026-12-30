import { useState } from 'react';
import { HandCoins, IndianRupee, MapPinOff, MessageCircleMore, PhoneOff, ShieldAlert, Smartphone } from '@/components/pictures';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/ui/display';
import { Field, Textarea } from '@/components/ui/fields';
import { Dialog } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useAction, useList } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn, date } from '@/lib/utils';
import type { JobIssue, Ticket } from '~/lib/types';

export const KINDS = [['no_answer', 'Customer is not responding', PhoneOff], ['low_price', 'Customer wants to pay less', HandCoins], ['behaviour', 'Customer misbehaved', ShieldAlert], ['address', 'Wrong address or work', MapPinOff], ['payment', 'Problem with payment', IndianRupee], ['app', 'Problem with the app', Smartphone], ['other', 'Something else', MessageCircleMore]] as const;
const name = (kind: string) => KINDS.find(([k]) => k === kind)?.[1] ?? 'Something else';

export function Report({ id, issues }: { id: string; issues: JobIssue[] }) {
  const t = useT(), [open, setOpen] = useState(false);
  return <section className="rounded-panel border p-5"><h2 className="text-base font-semibold">{t('Any problem with this job?')}</h2><p className="mt-1 text-sm text-muted">{t('Only our office sees this. The customer does not.')}</p>
    {issues.length > 0 && <ul className="mt-3 space-y-3">{issues.map((i) => <li key={i.id} className="text-sm"><div className="flex items-start justify-between gap-3"><span className="font-medium">{t(name(i.kind))}</span><Status value={i.status} /></div>{i.resolution && <p className="mt-1 text-muted">{i.resolution}</p>}</li>)}</ul>}
    <Button variant="outline" className="mt-3 w-full" onClick={() => setOpen(true)}>{t('Report a problem')}</Button>{open && <Form id={id} close={() => setOpen(false)} />}</section>;
}
function Form({ id, close }: { id: string; close: () => void }) {
  const t = useT(), [kind, setKind] = useState(''), [description, setDescription] = useState(''), [tried, setTried] = useState(false), must = kind === 'other';
  const save = useAction(() => api.post('/provider/issues', { kind, description: description.trim(), bookingId: id }), { success: 'Sent. Our office will help you.', onSuccess: close });
  return <Dialog open onClose={close} art="support" title={t('Report a problem')} description={t('Only our office sees this. The customer does not.')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button loading={save.isPending} onClick={() => { setTried(true); if (kind && (!must || description.trim())) save.mutate(); }}>{t('Send report')}</Button></>}>
    <div className="space-y-4"><Field label={t('What happened?')} required error={tried && !kind ? 'This is required' : undefined}>{(a) => <div {...a} role="radiogroup" className="grid gap-2 sm:grid-cols-2">{KINDS.map(([k, n, I]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn('flex items-center gap-3 rounded-lg border px-3 py-3 text-left text-sm font-medium', kind === k ? 'border-brand bg-brand text-white' : 'hover:border-brand/50')}><I className={cn('size-5 shrink-0', kind === k ? 'text-gold' : k === 'behaviour' ? 'text-danger' : 'text-brand')} />{t(n)}</button>)}</div>}</Field>
      {kind === 'behaviour' && <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger"><b className="font-semibold">{t('Your safety comes first.')}</b> {t('If you do not feel safe, leave now. You will not be blamed.')} <a href="tel:112" className="font-semibold underline">{t('Call the police (112)')}</a></p>}
      <Field label={t('Tell us more')} required={must} error={tried && must && !description.trim() ? 'This is required' : undefined}>{(a) => <Textarea {...a} rows={4} value={description} maxLength={3000} onChange={(e) => setDescription(e.target.value)} />}</Field></div></Dialog>;
}
/** Everything they reported, on their profile. */
export function MyReports({ className }: { className: string }) {
  const t = useT(), list = useList<Ticket>('/provider/issues', '').data?.data;
  if (!list?.length) return null;
  return <section className={className}><h2 className="text-lg font-semibold">{t('Your reports')}</h2><ul className="mt-3 divide-y">{list.map((x) => <li key={x.id} className="py-3 text-sm"><div className="flex items-start justify-between gap-3"><span className="font-medium">{t(name(x.kind))}</span><Status value={x.status} /></div><p className="mt-0.5 text-xs text-muted">{[x.serviceName, x.bookingCode, date(x.createdAt)].filter(Boolean).join(' · ')}</p>{x.description && <p className="mt-1">{x.description}</p>}{x.resolution && <p className="mt-2 rounded-lg bg-canvas px-3 py-2"><b className="font-semibold">{t('Our answer')}:</b> {x.resolution}</p>}</li>)}</ul></section>;
}
