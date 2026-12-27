import { FlaskConical } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormField } from '@/components/form-field';
import { Input } from '@/components/ui/fields';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { phoneText } from '@/lib/utils';
import { useSession } from './session';

export const bare = (s: string) => s.replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '');
/** Sends SMS codes for one purpose and counts down until another may be sent. */
export function usePhoneCode(purpose: 'register' | 'reset') {
  const { audience } = useSession();
  const [sent, setSent] = useState<{ phone: string; until: number; testCode?: string } | null>(null), [now, setNow] = useState(Date.now()), [busy, setBusy] = useState(false);
  const left = sent ? Math.max(0, Math.ceil((sent.until - now) / 1000)) : 0;
  useEffect(() => { if (!left) return; const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, [left > 0]); // eslint-disable-line
  /** Going back to fix a typo and returning does not spend another SMS while the last code is fresh. */
  const send = async (raw: string, again = false) => {
    const phone = bare(raw); if (!again && sent?.phone === phone && sent.until > Date.now()) return;
    setBusy(true);
    try { const r = await api.post<{ resendAfter: number; testCode?: string }>('/auth/code', { type: audience, phone, purpose }); setNow(Date.now()); setSent({ phone, until: Date.now() + r.resendAfter * 1000, testCode: r.testCode }); } finally { setBusy(false); }
  };
  return { sent, left, busy, send };
}
export function CodeStep({ code, onEdit, onError, note }: { code: ReturnType<typeof usePhoneCode>; onEdit: () => void; onError: (m: string) => void; note?: string }) {
  const t = useT(), { sent, left, busy, send } = code;
  const again = async () => { onError(''); try { await send(sent!.phone, true); } catch (e) { onError((e as ApiError).message); } };
  return <>
    <p className="text-sm text-muted">{note ?? t('We sent a 6-digit code to {phone}.', { phone: phoneText(sent?.phone) })} <button type="button" onClick={onEdit} className="font-medium text-brand hover:underline">{t('Change number')}</button></p>
    {sent?.testCode && <p className="flex items-start gap-2.5 rounded-lg bg-warn-soft px-3.5 py-3 text-sm text-warn"><FlaskConical className="mt-0.5 size-4 shrink-0" /><span>{t('Test mode: nothing was sent. Your code is {code}.', { code: sent.testCode })}</span></p>}
    <FormField name="code" label={t('6-digit code')} required>{(f, a) => <Input {...a} {...f} onChange={(e) => f.onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus inputMode="numeric" autoComplete="one-time-code" className="tnum text-center text-lg tracking-[0.4em]" />}</FormField>
    <p className="text-sm text-muted" aria-live="off">{left > 0 ? t('You can ask for a new code in {n} seconds.', { n: left }) : <>{t('No code yet?')} <button type="button" disabled={busy} onClick={again} className="font-medium text-brand hover:underline disabled:opacity-50">{t('Send a new code')}</button></>}</p>
  </>;
}
