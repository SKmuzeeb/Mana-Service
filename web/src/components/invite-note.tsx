import { Copy, MailCheck, MailWarning, Send } from '@/components/pictures';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago, cn, date } from '@/lib/utils';

export interface Invite { state: 'none' | 'no_email' | 'sending' | 'sent' | 'expired' | 'failed' | 'test'; email?: string; sentAt?: string | null; expiresAt?: string; link?: string }
const SAY: Record<Invite['state'], string> = {
  none: 'They cannot sign in yet. Send them an email with a link to choose their password.', no_email: 'They cannot sign in yet. Add their email address with Edit, and we email them a link.', sending: 'The invitation is on its way to {email}.',
  sent: 'We emailed {email} a link to choose their password. They have not used it yet.', expired: 'The link we emailed to {email} ran out. Send a new one.', failed: 'The email to {email} could not be delivered. Check the address, then send it again.', test: 'This is a test environment, so no email leaves it. Copy the link and open it yourself.',
};
/** Shown on a profile until that person has chosen a password. */
export function InviteNote({ of, id, invite, manage, who }: { /** Said first, where the page is not about the person. */ who?: string; of: 'providers' | 'customers' | 'stalls'; id: string; invite: Invite | null; manage: boolean }) {
  const t = useT(), again = useAction(() => api.post(`/admin/${of}/${id}/invite`), { success: 'Invitation sent' });
  if (!invite) return null;
  const bad = ['no_email', 'expired', 'failed', 'none'].includes(invite.state), I = bad ? MailWarning : MailCheck;
  const copy = () => (navigator.clipboard?.writeText(invite.link!) ?? Promise.reject()).then(() => toast.success(t('Copied')), () => window.prompt(t('Copy link'), invite.link));
  return <section role="status" className={cn('mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-panel border p-4', bad ? 'border-warn/30 bg-warn-soft' : 'bg-white')}><I className={cn('size-5 shrink-0', bad ? 'text-warn' : 'text-brand')} />
    <div className="min-w-60 flex-1"><p className="font-medium">{who && `${who}: `}{t(bad ? 'No sign-in yet' : 'Invited by email')}</p><p className="text-sm text-muted [overflow-wrap:anywhere]">{t(SAY[invite.state], { email: invite.email ?? '' })}{invite.state === 'sent' && invite.sentAt && ` ${ago(invite.sentAt)} · ${t('Works until {date}', { date: date(invite.expiresAt!) })}`}</p></div>
    {manage && <div className="flex flex-wrap gap-2">{invite.link && <Button size="sm" variant="outline" onClick={copy}><Copy />{t('Copy link')}</Button>}{invite.state !== 'no_email' && <Button size="sm" variant={bad ? 'primary' : 'outline'} loading={again.isPending} onClick={() => again.mutate()}><Send />{t(invite.state === 'none' ? 'Send invitation' : 'Send again')}</Button>}</div>}</section>;
}
