import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from '@/components/pictures';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/fields';
import { api, ApiError } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { inr } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { inApp } from '@/public/get-app';
import { phone } from '@/public/sign-in';
import { useAuth } from '~/lib/auth';
import { openPayment } from '~/lib/pay';
import type { BookingDetail, Me } from '~/lib/types';

/** The wallet pays as far as it reaches. What is left is paid as always. */
export function UseWallet({ b }: { b: BookingDetail }) {
  const t = useT(), sum = Math.min(b.wallet, b.due), use = useAction(() => api.post(`/customer/bookings/${b.id}/pay/wallet`), { success: 'Paid from your wallet' });
  if (!(sum > 0)) return null;
  return <div className="mt-4 rounded-panel border border-sand-line bg-sand p-4"><p className="font-semibold text-gold-ink">{t('{amount} in your wallet', { amount: inr(b.wallet) })}</p><p className="text-sm text-gold-ink">{sum >= b.due ? t('It pays for all of this.') : t('Use it, and pay only {amount} more.', { amount: inr(b.due - sum) })}</p><Button className={`mt-3 w-full ${goldButton}`} loading={use.isPending} onClick={() => use.mutate()}>{t('Use {amount} from my wallet', { amount: inr(sum) })}</Button></div>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** `start` opens the payment at once, straight after booking. Nobody pays without a phone number, so it is asked for here if we have none. */
export function PayNow({ b, start }: { b: BookingDetail; start?: boolean }) {
  const t = useT(), cache = useQueryClient(), { user, setUser } = useAuth(), [number, setNumber] = useState(''), [asked, setAsked] = useState(false), [wrong, setWrong] = useState(''), noPhone = asked || !user?.phone, [busy, setBusy] = useState(false), [note, setNote] = useState(''), away = useRef(false), started = useRef(false);
  const check = useCallback(async (tries: number) => {
    for (let i = 0; i < tries; i++) {
      if (i) await wait(2500);
      const { paymentStatus } = await api.post<{ paymentStatus: string }>(`/customer/bookings/${b.id}/pay/check`);
      if (paymentStatus !== b.paymentStatus) { toast.success(t('Payment received. Thank you!')); await cache.invalidateQueries(); return true; }
    }
    return false;
  }, [b.id, b.paymentStatus, cache, t]);
  useEffect(() => { check(1).catch(() => {}); }, [b.id]); // eslint-disable-line -- an earlier payment may have gone through after the page was closed
  useEffect(() => { // back in our Android app after paying in the phone's browser
    const seen = () => { if (document.visibilityState !== 'visible' || !away.current) return; away.current = false; void check(4).catch(() => {}).finally(() => setBusy(false)); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [check]);
  const pay = async () => {
    if (noPhone && !phone.safeParse(number).success) { setWrong(number.trim() ? 'Enter a 10-digit Indian mobile number' : 'Add your mobile number before you pay'); return; }
    setBusy(true); setNote(''); setWrong('');
    try {
      const s = await api.post<{ sessionId: string; mode: string }>(`/customer/bookings/${b.id}/pay`, noPhone ? { phone: number } : undefined);
      if (noPhone) { setAsked(false); void api.get<Me>('/customer/me').then(setUser, () => {}); }
      if (inApp) { away.current = true; location.assign(`${import.meta.env.BASE_URL}pay/google#${s.mode}/${encodeURIComponent(s.sessionId)}`); setTimeout(() => setBusy(false), 4000); return; }
      const { tried } = await openPayment(s.mode, s.sessionId);
      if (!(await check(tried ? 6 : 1)) && tried) setNote('We are still waiting for the bank. This page updates by itself.');
    } catch (e) {
      const bad = e instanceof ApiError && e.fields.phone;
      if (bad) { setAsked(true); setWrong(bad); setBusy(false); return; }
      toast.error(t((e as Error).message)); await cache.invalidateQueries(); }
    setBusy(false);
  };
  useEffect(() => { if (start && !noPhone && !started.current) { started.current = true; void pay(); } }, [start]); // eslint-disable-line
  return <div className={b.advanceWaiting ? 'mt-4' : 'mt-4 border-t pt-4'}>{noPhone && <Field label={t('Mobile number')} required error={wrong || undefined} hint={t('Needed for the payment. The person who comes can also call you.')} className="mb-4">{(a) => <Input {...a} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={number} onChange={(e) => { setNumber(e.target.value); setWrong(''); }} onKeyDown={(e) => { if (e.key === 'Enter') void pay(); }} />}</Field>}<Button size="lg" className="w-full" loading={busy} onClick={pay}>{t(b.advanceWaiting ? 'Pay {amount} and book' : 'Pay {amount} now', { amount: inr(b.payNow) })}</Button>
    {note && <p role="status" className="mt-3 text-sm">{t(note)}</p>}
    <p className="mt-3 flex gap-2 text-xs text-muted"><ShieldCheck className="size-4 shrink-0 text-brand" />{t('UPI, card or net banking, through Cashfree.')}</p></div>;
}
