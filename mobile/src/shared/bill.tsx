import { inr } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Sums } from '../lib/types';
import { Info } from '../ui/kit';

/** What the price is made of. A part that costs nothing is not shown. */
export function Breakdown({ b, first, offer }: { b: Sums; /** What stands for the work itself, when it is not simply its price. */ first?: React.ReactNode; offer?: string | null }) {
  const t = useT();
  return <>{first ?? <Info name={t('Service price')}>{inr(b.price)}</Info>}
    {b.discount > 0 && <Info bronze name={offer ?? t('Discount')}>{`−${inr(b.discount)}`}</Info>}
    {!!b.doorstepFee && <Info name={t('Doorstep cost')}>{inr(b.doorstepFee)}</Info>}
    {!!b.gst && <Info name={t('GST ({n}%)', { n: b.gstPercent ?? 0 })}>{inr(b.gst)}</Info>}</>;
}
