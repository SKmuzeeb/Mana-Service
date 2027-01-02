import { Thumb } from '@/components/icons';
import { useT } from '@/lib/i18n';
import { quantity } from '@/lib/units';
import { inr } from '@/lib/utils';

export interface Item { serviceId: string; slug: string; groupId: string; stallId?: string | null; stallName?: string | null; name: string; thumbnailUrl: string | null; icon: string; published: boolean; quantity: number; unit: string; price: number; details: { label: string; value: string }[] }
/** Everything in one order, with how much of it and what they chose. */
export function Items({ list, prices }: { list: Item[]; prices?: boolean }) {
  const t = useT();
  return <ul className="divide-y">{list.map((x) => <li key={x.serviceId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><Thumb src={x.thumbnailUrl} icon={x.icon} className="size-11" /><div className="min-w-0 flex-1"><p className="text-sm font-medium">{x.name}</p>{x.details.map((d) => <p key={d.label} className="text-xs text-muted">{d.label.replace(/[?:]$/, '')}: {d.value}</p>)}</div>
    <div className="shrink-0 text-right"><p className="tnum text-sm font-semibold">{quantity(x.quantity, x.unit, t)}</p>{prices && list.length > 1 && <p className="tnum text-xs text-muted">{inr(x.price)}</p>}</div></li>)}</ul>;
}
