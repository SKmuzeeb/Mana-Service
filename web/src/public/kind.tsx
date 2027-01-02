import { Circle, CircleCheck, Truck, Wrench } from '@/components/pictures';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type Kind = 'visit' | 'goods';
const KINDS = [['visit', Wrench, 'Service work', 'Repairs, cleaning and other work at homes. You earn from every job.'], ['goods', Truck, 'Deliveries', 'Bring orders from shops to homes. You get a monthly salary.']] as const;
/** Service work or deliveries: one person does one of them. */
export function KindPick({ value, onChange }: { value: Kind | null; onChange: (k: Kind) => void }) {
  const t = useT();
  return <div role="radiogroup" aria-label={t('What work will you do?')} className="grid gap-2.5">{KINDS.map(([k, I, name, text]) => { const on = value === k, O = on ? CircleCheck : Circle; return <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onChange(k)} className={cn('flex items-center gap-3 rounded-panel border-2 p-3.5 text-left transition-colors', on ? 'border-brand bg-brand-soft' : 'border-line bg-white hover:border-brand/40')}><span className="grid size-10 shrink-0 place-items-center rounded-full bg-sand text-bronze"><I className="size-5" /></span><span className="min-w-0 flex-1"><b className="block font-semibold text-brand">{t(name)}</b><span className="block text-sm text-muted">{t(text)}</span></span><O className={cn('size-5 shrink-0', on ? 'text-brand' : 'text-line')} /></button>; })}</div>;
}
