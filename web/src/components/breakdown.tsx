import { useT } from '@/lib/i18n';
import { inr } from '@/lib/utils';

export interface Sums { price: number | null; discount: number; /** Coming to the door. */ doorstepFee?: number; gstPercent?: number; gst?: number; total: number | null }
/** What comes on top of the price, or off it. A part that costs nothing is not shown. */
export function Breakdown({ b, offer, className = 'flex justify-between gap-4' }: { b: Sums; offer?: string | null; className?: string }) {
  const t = useT(), line = (name: string, value: string, off?: boolean) => <div className={className}><dt className={off ? 'text-brand' : 'text-muted'}>{name}</dt><dd className={off ? 'tnum text-brand' : 'tnum'}>{value}</dd></div>;
  return <>{b.discount > 0 && line(offer ?? t('Discount'), `−${inr(b.discount)}`, true)}{!!b.doorstepFee && line(t('Doorstep cost'), inr(b.doorstepFee))}{!!b.gst && line(t('GST ({n}%)', { n: b.gstPercent ?? 0 }), inr(b.gst))}</>;
}
