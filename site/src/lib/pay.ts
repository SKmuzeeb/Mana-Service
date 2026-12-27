// Cashfree's own payment window: UPI apps on phones, a QR code on computers, cards and net banking. Card details never reach us.
type Result = { error?: { message?: string }; redirect?: boolean; paymentDetails?: object };
type Factory = (o: { mode: string }) => { checkout: (o: { paymentSessionId: string; redirectTarget: '_modal' }) => Promise<Result> };
const cashfree = () => (window as unknown as { Cashfree?: Factory }).Cashfree;
let loading: Promise<void> | null = null;

function load() {
  if (cashfree()) return Promise.resolve();
  return loading ??= new Promise<void>((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.async = true; s.onload = () => ok();
    s.onerror = () => { loading = null; s.remove(); fail(new Error('The payment window did not open. Check your internet connection and try again.')); };
    document.head.append(s);
  });
}
/** Resolves when the window closes. Whether money arrived is for the server to say. */
export async function openPayment(mode: string, session: string): Promise<{ tried: boolean }> {
  await load();
  const r = await cashfree()!({ mode }).checkout({ paymentSessionId: session, redirectTarget: '_modal' });
  if (r.error && /domain|not enabled|approved/i.test(r.error.message ?? '')) throw new Error('Online payment is not available right now. You can pay after the visit.');
  return { tried: !!r.paymentDetails || !!r.redirect };
}
