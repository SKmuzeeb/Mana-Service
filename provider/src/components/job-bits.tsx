import { Clock3, TriangleAlert } from '@/components/pictures';
import { Badge } from '@/components/ui/display';
import { spoken, useT } from '@/lib/i18n';
import type { Me } from '~/lib/types';

const STATUS = { provider_assigned: ['blue', 'To do'], in_progress: ['blue', 'Started'], completed: ['green', 'Done'], cancelled: ['red', 'Cancelled'] } as const;
/** Job states in the provider's words. "Provider assigned" means nothing to the provider. */
export function JobStatus({ value, delivery }: { value: string; delivery?: boolean }) { const t = spoken(useT(), 'provider', delivery), [tone, text] = STATUS[value as keyof typeof STATUS] ?? (['gray', value] as const); return <Badge tone={tone}>{t(text)}</Badge>; }

/** Says why no jobs are coming, for anyone who cannot receive them now. */
export function AccountNotice({ me }: { me: Me }) {
  const t = useT(), goods = me.kind === 'goods';
  const says: Record<string, [string, string]> = {
    pending: ['We are reviewing your application', goods ? 'We will tell you when you are approved. Until then, add your working hours.' : 'We will let you know here when you are approved. Until then, add your services, areas and hours in your profile.'],
    rejected: ['Your application was not accepted', 'Please call our office if you have questions.'],
    suspended: ['Your account is on hold', 'You cannot start or finish jobs. Please call our office.'],
    inactive: ['You are not taking new jobs', 'You can still finish the jobs you have. Turn new jobs on again in your profile.'],
  };
  const s = says[me.status], off = [...new Set(me.services.filter((x) => x.on === false).map((x) => x.group ?? x.name))];
  if (!s && off.length) return <div role="status" className="mt-5 flex items-start gap-3 rounded-panel bg-warn-soft p-4 text-sm text-warn"><TriangleAlert className="mt-0.5 size-5 shrink-0" /><div><p className="font-semibold">{t('{name} is switched off for now', { name: off.join(', ') })}</p><p className="mt-0.5">{t('You will not get new jobs for it. Jobs you already have stay yours. We tell you when it is on again.')}</p></div></div>;
  if (!s && !me.kind) return <div role="status" className="mt-5 flex items-start gap-3 rounded-panel bg-warn-soft p-4 text-sm text-warn"><TriangleAlert className="mt-0.5 size-5 shrink-0" /><div><p className="font-semibold">{t('What work will you do?')}</p><p className="mt-0.5">{t('Choose service work or deliveries in your profile.')}</p></div></div>;
  if (!s) return null;
  const bad = ['rejected', 'suspended'].includes(me.status), I = bad ? TriangleAlert : Clock3;
  return <div role="status" className={`mt-5 flex items-start gap-3 rounded-panel p-4 text-sm ${bad ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}><I className="mt-0.5 size-5 shrink-0" /><div><p className="font-semibold">{t(s[0])}</p>{bad && me.statusReason && <p className="mt-0.5">{me.statusReason}</p>}<p className="mt-0.5">{t(s[1])}</p></div></div>;
}
