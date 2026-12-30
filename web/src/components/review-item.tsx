import { EyeOff, Flag, MessageSquareReply, RotateCcw } from '@/components/pictures';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { date } from '@/lib/utils';
import { Button } from './ui/button';
import { Avatar, Stars, Status } from './ui/display';
import { Textarea } from './ui/fields';
import { useConfirm } from './ui/overlays';

export function ReviewItem({ r, bare }: { r: any; bare?: boolean }) {
  const t = useT(); const can = useCan()('reviews.moderate'); const confirm = useConfirm();
  const [reply, setReply] = useState<string | null>(null);
  const mod = useAction((b: { status: string; reason?: string }) => api.patch(`/admin/reviews/${r.id}`, b), { success: 'Review updated' });
  const send = useAction(() => api.put(`/admin/reviews/${r.id}/response`, { response: reply }), { success: 'Reply saved', onSuccess: () => setReply(null) });
  return <article className="flex gap-4 px-5 py-5"><Avatar name={r.customerName} size={36} /><div className="min-w-0 flex-1">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-medium">{r.customerName}</span><Stars value={r.rating} />{r.status !== 'published' && <Status value={r.status} />}<time className="ml-auto text-xs text-muted">{date(r.createdAt)}</time></div>
    {!bare && <div className="mt-0.5 text-xs text-muted"><Link to={`/services/${r.serviceId}`} className="hover:text-brand">{r.serviceName}</Link>{r.providerName && <> · <Link to={`/providers/${r.providerId}`} className="hover:text-brand">{r.providerName}</Link></>} · <Link to={`/bookings/${r.bookingId}`} className="tnum hover:text-brand">{r.bookingCode}</Link></div>}
    <p className={r.comment ? 'mt-2 max-w-[70ch]' : 'mt-2 text-muted'}>{r.comment || t('No comment')}</p>
    {r.status === 'hidden' && r.hiddenReason && <p className="mt-2 text-xs text-muted">{t('Hidden')}: {r.hiddenReason}</p>}
    {r.adminResponse && reply === null && <div className="mt-3 max-w-[70ch] rounded-[10px] bg-canvas px-4 py-3"><div className="text-xs font-medium text-muted">{t('Homiwell replied')}</div><p className="mt-0.5">{r.adminResponse}</p></div>}
    {reply !== null && <form className="mt-3 max-w-[70ch]" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) send.mutate(); }}><Textarea autoFocus value={reply} onChange={(e) => setReply(e.target.value)} aria-label={t('Reply')} maxLength={1000} placeholder={t('Your reply is public.')} /><div className="mt-2 flex gap-2"><Button size="sm" type="submit" disabled={!reply.trim()} loading={send.isPending}>{t('Save reply')}</Button><Button size="sm" variant="ghost" onClick={() => setReply(null)}>{t('Cancel')}</Button></div></form>}
    {can && reply === null && <div className="-ml-2.5 mt-2 flex flex-wrap"><Button size="sm" variant="ghost" onClick={() => setReply(r.adminResponse ?? '')}><MessageSquareReply />{t(r.adminResponse ? 'Edit reply' : 'Reply')}</Button>{r.status === 'published' && <Button size="sm" variant="ghost" onClick={() => mod.mutate({ status: 'flagged' })}><Flag />{t('Flag')}</Button>}{r.status !== 'hidden' ? <Button size="sm" variant="ghost" onClick={() => confirm({ title: t('Hide this review?'), body: t('It disappears from the apps and no longer counts towards ratings.'), confirm: t('Hide'), reason: { label: t('Reason'), required: true, placeholder: t('For example, abusive language') }, run: (reason) => mod.mutateAsync({ status: 'hidden', reason }) })}><EyeOff />{t('Hide')}</Button> : null}{r.status !== 'published' && <Button size="sm" variant="ghost" onClick={() => mod.mutate({ status: 'published' })}><RotateCcw />{t('Publish')}</Button>}</div>}
  </div></article>;
}
