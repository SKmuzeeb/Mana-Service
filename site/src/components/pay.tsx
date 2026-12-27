import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { inr } from '@/lib/utils';
import { inApp } from '@/public/get-app';
import { openPayment } from '~/lib/pay';
import type { BookingDetail } from '~/lib/types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** `start` opens the payment at once, straight after booking. */
export function PayNow({ b, start }: { b: BookingDetail; start?: boolean }) {
  const t = useT(), cache = useQueryClient(), [busy, setBusy] = useState(false), [note, setNote] = useState(''), away = useRef(false), started = useRef(false);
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
    setBusy(true); setNote('');
    try {
      const s = await api.post<{ sessionId: string; mode: string }>(`/customer/bookings/${b.id}/pay`);
      if (inApp) { away.current = true; location.assign(`${import.meta.env.BASE_URL}pay/google#${s.mode}/${encodeURIComponent(s.sessionId)}`); setTimeout(() => setBusy(false), 4000); return; }
      const { tried } = await openPayment(s.mode, s.sessionId);
      if (!(await check(tried ? 6 : 1)) && tried) setNote('We are still waiting for the bank. This page updates by itself.');
    } catch (e) { toast.error(t((e as Error).message)); await cache.invalidateQueries(); }
    setBusy(false);
  };
  useEffect(() => { if (start && !started.current) { started.current = true; void pay(); } }, [start]); // eslint-disable-line
  return <div className={b.advanceWaiting ? 'mt-4' : 'mt-4 border-t pt-4'}><Button size="lg" className="w-full" loading={busy} onClick={pay}>{t(b.advanceWaiting ? 'Pay {amount} and book' : 'Pay {amount} now', { amount: inr(b.payNow) })}</Button>
    {note && <p role="status" className="mt-3 text-sm">{t(note)}</p>}
    <p className="mt-3 flex gap-2 text-xs text-muted"><ShieldCheck className="size-4 shrink-0 text-brand" />{t(b.advanceWaiting ? 'UPI, card or net banking, through Cashfree.' : 'UPI, card or net banking, through Cashfree. You can also pay after the visit.')}</p></div>;
}
