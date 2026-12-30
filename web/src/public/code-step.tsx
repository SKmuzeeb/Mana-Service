import { FlaskConical } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { FormField } from '@/components/form-field';
import { Input } from '@/components/ui/fields';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from './session';

export const bare = (s: string) => s.replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '');
/** Asks for a code by email for a forgotten password, and counts down until another may be sent. */
export function useEmailCode() {
  const { audience } = useSession();
  const [sent, setSent] = useState<{ login: string; until: number; testCode?: string } | null>(null), [now, setNow] = useState(Date.now()), [busy, setBusy] = useState(false);
  const left = sent ? Math.max(0, Math.ceil((sent.until - now) / 1000)) : 0;
  useEffect(() => { if (!left) return; const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, [left > 0]); // eslint-disable-line
  /** Going back to fix a typo and returning does not send another email while the last code is fresh. */
  const send = async (raw: string, again = false) => {
    const login = raw.trim(); if (!again && sent?.login === login && sent.until > Date.now()) return;
    setBusy(true);
    try { const r = await api.post<{ resendAfter: number; testCode?: string }>('/auth/code', { type: audience, login }); setNow(Date.now()); setSent({ login, until: Date.now() + r.resendAfter * 1000, testCode: r.testCode }); } finally { setBusy(false); }
  };
  return { sent, left, busy, send };
}
export function CodeStep({ code, onEdit, onError }: { code: ReturnType<typeof useEmailCode>; onEdit: () => void; onError: (m: string) => void }) {
  const t = useT(), { sent, left, busy, send } = code, who = sent?.login ?? '';
  const again = async () => { onError(''); try { await send(who, true); } catch (e) { onError((e as ApiError).message); } };
  return <>
    <p className="text-sm text-muted [overflow-wrap:anywhere]">{t(who.includes('@') ? 'If {who} has an account, a 6-digit code is in its inbox.' : 'If {who} has an account, a 6-digit code is in the inbox of its email address.', { who })} <button type="button" onClick={onEdit} className="font-medium text-brand hover:underline">{t('Use another email or number')}</button></p>
    {sent?.testCode ? <p className="flex items-start gap-2.5 rounded-lg bg-warn-soft px-3.5 py-3 text-sm text-warn"><FlaskConical className="mt-0.5 size-4 shrink-0" /><span>{t('Test mode: nothing was sent. Your code is {code}.', { code: sent.testCode })}</span></p> : <p className="text-sm text-muted">{t('It can take a minute. Please also look in your spam folder.')}</p>}
    <FormField name="code" label={t('6-digit code')} required>{(f, a) => <Input {...a} {...f} onChange={(e) => f.onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus inputMode="numeric" autoComplete="one-time-code" className="tnum text-center text-lg tracking-[0.4em]" />}</FormField>
    <p className="text-sm text-muted" aria-live="off">{left > 0 ? t('You can ask for a new code in {n} seconds.', { n: left }) : <>{t('No code yet?')} <button type="button" disabled={busy} onClick={again} className="font-medium text-brand hover:underline disabled:opacity-50">{t('Send a new code')}</button></>}</p>
  </>;
}
