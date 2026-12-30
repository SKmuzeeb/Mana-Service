import { quantity } from './units';
import { clock, shortDate } from './utils';

/** The shop has no app of its own, so it gets each order as a ready-made WhatsApp message. It never names the customer. */
export function orderMessage(b: { code: string; stall: { phone?: string | null } | null; items: { name: string; quantity: number; unit: string; details: { value: string }[] }[]; instant?: boolean; scheduledDate: string; startTime: string }) {
  if (!b.stall?.phone) return null;
  const lines = b.items.map((x) => `• ${x.name} – ${quantity(x.quantity, x.unit)}${x.details.length ? ` (${x.details.map((d) => (typeof d.value === 'string' ? d.value : (d.value as { en: string }).en)).join(', ')})` : ''}`);
  return `https://wa.me/91${b.stall.phone}?text=${encodeURIComponent(`Homiwell order ${b.code}\n\n${lines.join('\n')}\n\n${b.instant ? 'Please pack it now.' : `Please keep it ready by ${clock(b.startTime)}, ${shortDate(b.scheduledDate)}.`} Our delivery person will collect it. Thank you.`)}`;
}
