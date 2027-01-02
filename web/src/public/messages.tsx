import { Send } from '@/components/pictures';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn, dateTime } from '@/lib/utils';
import { useSession } from './session';

export interface Message { id: string; senderType: string; senderName: string; body: string; createdAt: string }
/** The conversation on one booking. Customer, provider and office all read the same one. */
export function Messages({ id, list, closed }: { id: string; list: Message[]; /** The work is over: read only. */ closed?: boolean }) {
  const { audience } = useSession();
  const t = useT(), [body, setBody] = useState('');
  const send = useAction(() => api.post(`/${audience}/bookings/${id}/messages`, { body: body.trim() }), { onSuccess: () => setBody('') });
  const submit = (e: FormEvent) => { e.preventDefault(); if (body.trim()) send.mutate(); };
  return <section className="rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Messages')}</h2>
    {list.length ? <ul className="mt-4 space-y-3">{list.map((m) => { const me = m.senderType === audience; return <li key={m.id} className={cn('flex flex-col', me && 'items-end')}><div className={cn('max-w-[85%] whitespace-pre-line rounded-[14px] px-3.5 py-2.5 text-sm [overflow-wrap:anywhere]', me ? 'bg-brand-soft' : 'bg-canvas')}>{m.body}</div><p className="mt-1 text-2xs text-muted">{me ? t('You') : m.senderName} · {dateTime(m.createdAt)}</p></li>; })}</ul> : <p className="mt-1 text-sm text-muted">{t(audience === 'customer' ? 'Questions? Write to us here.' : 'The customer and our office can both read what you write here.')}</p>}
    {closed ? <p className="mt-4 text-sm text-muted">{t('This booking is over, so messages are closed. For help, open a ticket.')}</p> : <form onSubmit={submit} className="mt-4 flex gap-2"><Input aria-label={t('Write a message')} placeholder={t('Write a message')} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} /><Button type="submit" size="icon" aria-label={t('Send')} loading={send.isPending} disabled={!body.trim()}>{!send.isPending && <Send />}</Button></form>}</section>;
}
