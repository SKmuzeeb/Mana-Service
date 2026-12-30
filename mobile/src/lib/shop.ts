import { clock, qty, weekdayDate } from './format';
import type { JobDetail } from './types';

/** The shop has no app of its own, so it gets the order as a ready-made WhatsApp message. It never names the customer. */
export function orderMessage(j: JobDetail) {
  const plain = (k: string) => k, lines = (j.items ?? []).map((x) => `• ${x.name} – ${qty(x.quantity, x.unit, plain)}${x.details.length ? ` (${x.details.map((d) => d.value).join(', ')})` : ''}`);
  return `https://wa.me/91${j.stall!.phone}?text=${encodeURIComponent(`Homiwell order ${j.code}\n\n${lines.join('\n')}\n\n${j.instant ? 'Please pack it now.' : `Please keep it ready by ${clock(j.startTime)}, ${weekdayDate(j.scheduledDate)}.`} I will collect it. Thank you.`)}`;
}
