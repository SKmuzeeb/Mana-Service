import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { api, ApiError } from '../lib/api';
import { inr } from '../lib/format';
import { cleanPhone, phoneError } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { origin, phone } from '../lib/phone';
import { useSession } from '../lib/session';
import type { BookingDetail, Customer } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { CircleAlert, CircleCheck, Lock, Payments, Qr, Wallet, type Icon } from '../ui/icons';
import { Button, Card, Dot, edge, Empty, Head, Input, Loading, Pill, Screen, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { Tap } from '../ui/motion';

type Order = { sessionId: string; mode: string; amount: number };
const WAYS: [Icon, string][] = [[Wallet, 'PhonePe'], [Payments, 'GPay'], [Qr, 'Paytm']];
/** The bank part belongs to Cashfree, which must show it on its own page. It opens here, inside the app, and closes by itself when the money has arrived. */
export function PayPage() {
  const { id } = useRoute<RouteProp<Pages, 'Pay'>>().params, t = useT(), nav = useGo(), cache = useQueryClient(), i = useSafeAreaInsets();
  const [booking, setBooking] = useState<BookingDetail | null>(null), [order, setOrder] = useState<Order | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [wait, setWait] = useState(false), [ready, setReady] = useState(false), was = useRef<string | undefined>(undefined), over = useRef(false);
  // Nobody pays without a phone number, so it is asked for here if we have none.
  const { user, setUser } = useSession(), [number, setNumber] = useState(''), [asked, setAsked] = useState(false), [wrong, setWrong] = useState(''), noPhone = asked || !user?.phone;
  const load = useCallback(async () => { setProblem(''); try { const b = await api.get<BookingDetail>(`/customer/bookings/${id}`); was.current = b.paymentStatus; setBooking(b); } catch (e) { setProblem((e as Error).message); } }, [id]);
  const start = async () => {
    const bad = noPhone ? (number.trim() ? phoneError(number) : 'Add your mobile number before you pay') : undefined;
    if (bad) { setProblem(''); setWrong(bad); return; }
    setProblem(''); setWait(false); setBusy(true); setReady(false);
    try { if (!booking) await load(); setOrder(await api.post<Order>(`/customer/bookings/${id}/pay`, noPhone ? { phone: cleanPhone(number) } : undefined)); if (noPhone) { setAsked(false); void api.get<Customer>('/customer/me').then(setUser, () => {}); } } catch (e) { const p = e instanceof ApiError && e.fields.phone; if (p) { setAsked(true); setWrong(p); } else setProblem((e as Error).message); } finally { setBusy(false); }
  };
  /** Only our server says whether the money arrived, never the page. */
  const check = useCallback(async () => {
    if (over.current || was.current === undefined) return over.current;
    const r = await api.post<{ paymentStatus: string }>(`/customer/bookings/${id}/pay/check`).catch(() => null);
    if (!r || r.paymentStatus === was.current || over.current) return over.current;
    over.current = true; toast('Payment received. Thank you!'); void cache.invalidateQueries(); nav.goBack();
    return true;
  }, [id, cache, nav]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const h = setInterval(() => void check(), 7000), a = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); }); // back from a UPI app
    return () => { clearInterval(h); a.remove(); };
  }, [check]);
  const ended = async (m: { type: string }) => {
    if (wait || over.current) return;
    if (m.type === 'failed') { setOrder(null); setProblem('The payment window did not open. Check your internet connection and try again.'); return; }
    setWait(true); setOrder(null);
    for (let n = 0; n < (m.type === 'done' ? 6 : 1); n++) { if (n) await new Promise<void>((ok) => setTimeout(() => ok(), 2500)); if (await check()) return; }
    setWait(false);
    setProblem(m.type === 'done' ? 'We are still waiting for the bank. This page updates by itself.' : 'You can try again or go back to your booking.');
  };
  /** The wallet pays as far as it reaches. What is left is paid as always. */
  const fromWallet = async () => { setProblem(''); setBusy(true); try { const r = await api.post<{ used: number; left: number }>(`/customer/bookings/${id}/pay/wallet`); void cache.invalidateQueries(); if (r.left <= 0) { over.current = true; toast('Paid from your wallet. Thank you!'); nav.goBack(); return; } toast('Paid from your wallet'); await load(); } catch (e) { setProblem((e as Error).message); } finally { setBusy(false); } };
  const due = booking?.payNow ?? 0, purse = booking && booking.due > 0 ? Math.min(booking.wallet, booking.due) : 0, head = <Head title={t('Payment')} sub={t('Secured in app via Cashfree')} back={() => (order ? void ended({ type: 'closed' }) : nav.goBack())} right={due > 0 ? <Pill big>{inr(due)}</Pill> : undefined} />;
  if (order) return <View style={{ flex: 1, backgroundColor: C.bg }}>{head}
    <WebView source={ready ? { uri: `${origin}/pay-app.html?v=2#${order.mode}/${encodeURIComponent(order.sessionId)}` } : { html: '' }} onLoadEnd={() => { if (!ready) void phone.payBridge().catch(() => false).finally(() => setReady(true)); }} originWhitelist={['*']} domStorageEnabled setSupportMultipleWindows={false} style={{ flex: 1, backgroundColor: C.bg, marginBottom: i.bottom }}
        onShouldStartLoadWithRequest={(r) => {
          if (/^(https?|about|blob|data):/i.test(r.url)) { if (/\/pay\/done(\?|$)/.test(r.url)) { void ended({ type: 'done' }); return false; } return true; }
          void phone.openPayApp(r.url).then((ok) => { if (!ok) toast('This payment app is not on your phone. Please choose another way to pay.', 'bad'); }); // a UPI app
          return false;
        }}
        onNavigationStateChange={(n) => { if (/\/pay\/done(\?|$)/.test(n.url)) void ended({ type: 'done' }); }}
        onMessage={(e) => { try { void ended(JSON.parse(e.nativeEvent.data)); } catch { /* not ours */ } }} onError={() => { setOrder(null); setProblem('The payment window did not open. Check your internet connection and try again.'); }} onRenderProcessGone={() => { setOrder(null); setProblem('You can try again or go back to your booking.'); }} />
  </View>;
  return <Screen head={head}>{!booking && !problem ? <Loading rows={1} height={300} /> : <>
    {booking && purse > 0 && <Card style={{ gap: 12, marginTop: 8 }}><View style={[row, { gap: 14 }]}><Dot icon={Wallet} tone="amber" /><View style={{ flex: 1 }}><T s="lead">{t('{amount} in your wallet', { amount: inr(booking.wallet) })}</T><T s="small" color={C.soft}>{purse >= booking.due ? t('It pays for all of this.') : t('Use it, and pay only {amount} more.', { amount: inr(booking.due - purse) })}</T></View></View><Button kind="gold" busy={busy} disabled={wait} onPress={() => void fromWallet()}>{t('Use {amount} from my wallet', { amount: inr(purse) })}</Button></Card>}
    {booking && due > 0 && <Card style={{ padding: 22, gap: 16, marginTop: 8 }}><View style={[row, { justifyContent: 'space-between', gap: 12, borderBottomWidth: 1, borderColor: C.line, paddingBottom: 10 }]}><View style={{ flex: 1 }}><T s="tiny" w="semi" color={C.soft}>{t(booking.advanceWaiting ? 'Shaan advance' : 'Shaan bill')}</T><T s="lead">{booking.serviceName}</T></View><View style={[row, { gap: 4 }]}><Lock size={16} color={C.sage} /><T s="tiny" w="semi" color={C.sage}>{t('Safe & encrypted')}</T></View></View>
      {noPhone && <Input name="Mobile number" need hint="Needed for the payment. The person who comes can also call you." placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={number} onChangeText={(x) => { setNumber(x); setWrong(''); }} error={wrong || undefined} />}
      <View style={{ gap: 6 }}><T s="small" w="semi">{t('Pay using any UPI app, card or bank')}</T><View style={{ flexDirection: 'row', gap: 8 }}>{WAYS.map(([I, name]) => <Tap key={name} accessibilityRole="button" disabled={busy || wait} onPress={() => void start()} android_ripple={{ color: C.low }} style={[edge, { flex: 1, minHeight: 66, borderRadius: R.s, alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' }]}><I size={22} color={C.sage} /><T s="tiny" w="semi">{name}</T></Tap>)}</View></View>
      <T s="small" color={C.soft}>{t('Choose how to pay on the next step. Your UPI app opens, then you return here. Our server confirms the payment and opens your booking automatically.')}</T>
      <Button kind="book" next busy={busy || wait} onPress={() => void start()}>{t('Confirm {amount} payment', { amount: inr(due) })}</Button></Card>}
    {wait && <T center color={C.soft}>{t('Checking with the bank…')}</T>}
    {!!problem && <View accessibilityLiveRegion="polite" style={{ backgroundColor: C.badSoft, borderWidth: 1, borderColor: C.badLine, borderRadius: R.l, padding: 16, gap: 12 }}><View style={{ flexDirection: 'row', gap: 8 }}><CircleAlert size={22} color={C.bad} /><View style={{ flex: 1, gap: 2 }}><T s="lead" color={C.badInk}>{t('Payment not finished')}</T><T s="small" color={C.badInk}>{t(problem)}</T></View></View><View style={{ flexDirection: 'row', gap: 8 }}><Button small style={{ flex: 1 }} busy={busy} onPress={() => void start()}>{t('Try again')}</Button><Button small kind="line" style={{ flex: 1 }} onPress={() => nav.goBack()}>{t('Back to my booking')}</Button></View></View>}
    {booking && due <= 0 && purse <= 0 && <Empty icon={CircleCheck} title={t('Nothing is due on this booking')} action={t('Back to my booking')} onPress={() => nav.goBack()} />}
  </>}</Screen>;
}
