import { Minus, Plus } from '@/components/pictures';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { useT } from '@/lib/i18n';
import type { Pricing } from '@/lib/types';
import { quantity } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { Ask } from '~/lib/types';

const near = (n: number) => Math.round(n * 1000) / 1000;
export const Choice = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) => <button type="button" aria-pressed={on} onClick={onClick} className={cn('min-h-10 rounded-full border px-4 text-sm font-medium transition-colors', on ? 'border-brand bg-brand text-white' : 'bg-white hover:bg-canvas')}>{children}</button>;
/** More or less, in the steps our office chose. */
export function Amount({ p, value, onChange }: { p: Pricing; value: number; onChange: (n: number) => void }) {
  const t = useT(), step = p.step ?? 1, min = p.minQuantity ?? step, max = p.maxQuantity ?? 100, quick = [...new Set([min, near(min + step), near(min + 3 * step), near(min + 7 * step)])].filter((n) => n <= max);
  return <div className="flex flex-wrap items-center gap-x-6 gap-y-3"><div className="flex items-center gap-3 rounded-panel border border-sand-line bg-sand p-2"><Button variant="outline" size="icon" aria-label={t('Less')} disabled={value <= min} onClick={() => onChange(near(Math.max(min, value - step)))}><Minus /></Button><span className="tnum min-w-24 text-center text-lg font-semibold" aria-live="polite">{quantity(value, p.unit, t)}</span><Button size="icon" aria-label={t('More')} disabled={value + step > max + 1e-9} onClick={() => onChange(near(value + step))}><Plus /></Button></div>
    {quick.length > 2 && <div className="flex flex-wrap gap-2">{quick.map((n) => <Choice key={n} on={n === value} onClick={() => onChange(n)}>{quantity(n, p.unit, t)}</Choice>)}</div>}</div>;
}
/** The questions our office wrote for this group. */
export function Questions({ list, value, onChange, tried }: { list: Ask[]; value: Record<string, string>; onChange: (v: Record<string, string>) => void; tried: boolean }) {
  const t = useT(), id = useId();
  return <>{list.map((q) => { const v = value[q.key] ?? '', put = (x: string) => onChange({ ...value, [q.key]: x }), bad = tried && q.required && !v.trim(), box = `${id}${q.key}`, typed = q.type === 'text' || q.type === 'number';
    return <div key={q.key} role={typed ? undefined : 'group'} aria-labelledby={typed ? undefined : box}><label id={box} htmlFor={typed ? `${box}i` : undefined} className="mb-1.5 block text-sm font-medium">{q.label}{q.required && <span className="text-danger"> *</span>}</label>
      {typed ? <Input id={`${box}i`} value={v} maxLength={q.type === 'number' ? 10 : 200} inputMode={q.type === 'number' ? 'decimal' : 'text'} aria-invalid={bad || undefined} onChange={(e) => put(e.target.value)} /> : <div className="flex flex-wrap gap-2">{(q.type === 'yesno' ? [{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }] : q.options).map((o) => <Choice key={o.value} on={v === o.value} onClick={() => put(v === o.value && !q.required ? '' : o.value)}>{o.label}</Choice>)}</div>}
      {bad && <p role="alert" className="mt-1.5 text-xs text-danger">{t('Please answer this')}</p>}</div>; })}</>;
}
