import { Check, ChevronDown, Eye, EyeOff, Minus, Search, X } from '@/components/pictures';
import { Checkbox as C, Select as S, Switch as W } from 'radix-ui';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const control = 'w-full rounded-control border border-line-strong bg-white text-sm text-ink transition-colors placeholder:text-faint hover:border-line-hover focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/12 disabled:bg-canvas disabled:text-muted aria-invalid:border-danger aria-invalid:focus:ring-danger/12';
export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input className={cn(control, 'h-control px-3', className)} {...p} />;
export const Textarea = ({ className, rows = 3, ...p }: ComponentProps<'textarea'>) => <textarea rows={rows} className={cn(control, 'resize-y px-3 py-2 leading-relaxed', className)} {...p} />;
export function PasswordInput(p: ComponentProps<'input'>) {
  const [show, set] = useState(false); const t = useT();
  return <div className="relative"><Input {...p} type={show ? 'text' : 'password'} className={cn('pr-10', p.className)} />
    <button type="button" onClick={() => set(!show)} aria-label={t(show ? 'Hide password' : 'Show password')} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted hover:text-ink">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>;
}
/** Number input that yields a number or null, never NaN. */
export function NumberInput({ value, onChange, prefix, suffix, className, ...p }: Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'prefix'> & { value: number | null | undefined; onChange: (v: number | null) => void; prefix?: string; suffix?: string }) {
  return <div className="relative">
    {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted">{prefix}</span>}
    <Input type="number" inputMode="decimal" step="any" min={0} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} onWheel={(e) => e.currentTarget.blur()} className={cn('tnum [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none', prefix && 'pl-7', suffix && 'pr-16', className)} {...p} />
    {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-xs text-muted">{suffix}</span>}
  </div>;
}
export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  const t = useT();
  return <div className={cn('relative', className)}>
    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand" />
    <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="border-brand px-9 placeholder:text-muted [&::-webkit-search-cancel-button]:hidden" />
    {value && <button type="button" onClick={() => onChange('')} aria-label={t('Clear')} className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted hover:text-ink"><X className="size-3.5" /></button>}
  </div>;
}
/** Label, hint and error around one control. The error replaces the hint. */
export function Field({ label, hint, error, required, children, className }: { label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; className?: string; children: (a: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId(); const t = useT();
  const note = error || hint;
  return <div className={cn('min-w-0', className)}>
    <label htmlFor={id} className="mb-1.5 flex items-baseline gap-1 text-sm font-medium">{label}{required && <span className="text-danger" title={t('Required')}>*</span>}</label>
    {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(note ? { 'aria-describedby': `${id}-n` } : {}) })}
    {note && <p id={`${id}-n`} role={error ? 'alert' : undefined} className={cn('mt-1.5 text-xs', error ? 'text-danger' : 'text-muted')}>{error ? t(error) : note}</p>}
  </div>;
}
export interface Option { value: string; label: string; icon?: ReactNode }
export function Select({ value, onChange, options, placeholder, className, size = 'md', ...a }: { value: string | null | undefined; onChange: (v: string) => void; options: Option[]; placeholder?: string; className?: string; size?: 'sm' | 'md'; id?: string; disabled?: boolean; 'aria-label'?: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) {
  const { disabled, ...rest } = a;
  return <S.Root value={value ?? ''} onValueChange={onChange} disabled={disabled}>
    <S.Trigger {...rest} className={cn(control, 'flex items-center justify-between gap-2 px-3 text-left data-[placeholder]:text-faint [&>span]:truncate', size === 'sm' ? 'h-8 text-xs' : 'h-control', className)}>
      <S.Value placeholder={placeholder} /><S.Icon><ChevronDown className="size-4 text-muted" /></S.Icon>
    </S.Trigger>
    <S.Portal><S.Content position="popper" sideOffset={4} className="z-60 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-[10px] border bg-white shadow-pop animate-in fade-in-0 zoom-in-98">
      <S.Viewport className="p-1">{options.map((o) => <S.Item key={o.value} value={o.value} className="relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 pl-2.5 pr-8 text-sm outline-none data-[highlighted]:bg-hover">
        {o.icon}<S.ItemText>{o.label}</S.ItemText><S.ItemIndicator className="absolute right-2"><Check className="size-4 text-brand" /></S.ItemIndicator></S.Item>)}</S.Viewport>
    </S.Content></S.Portal>
  </S.Root>;
}
/** Dropdown filter with an "All" choice. */
export function FilterSelect({ value, onChange, all, options }: { value?: string; onChange: (v?: string) => void; all: string; options: Option[] }) {
  return <Select value={value || '__all'} onChange={(v) => onChange(v === '__all' ? undefined : v)} options={[{ value: '__all', label: all }, ...options]} aria-label={all} className={cn('w-auto min-w-36 max-w-56', value && 'border-brand/50 bg-brand-soft/60 text-brand-deep')} />;
}
export function Checkbox({ checked, onChange, ...p }: { checked: boolean | 'indeterminate'; onChange: (v: boolean) => void; id?: string; disabled?: boolean; 'aria-label'?: string }) {
  return <C.Root checked={checked} onCheckedChange={(v) => onChange(v === true)} {...p} className="grid size-4 shrink-0 place-items-center rounded-[5px] border border-line-hover bg-white transition-colors hover:border-brand data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=indeterminate]:border-brand data-[state=indeterminate]:bg-brand disabled:opacity-50">
    <C.Indicator className="text-white">{checked === 'indeterminate' ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}</C.Indicator></C.Root>;
}
export function Switch({ checked, onChange, ...p }: { checked: boolean; onChange: (v: boolean) => void; id?: string; disabled?: boolean; 'aria-label'?: string }) {
  return <W.Root checked={checked} onCheckedChange={onChange} {...p} className="h-5 w-9 shrink-0 rounded-full bg-switch p-0.5 transition-colors data-[state=checked]:bg-brand disabled:opacity-50"><W.Thumb className="block size-4 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4" /></W.Root>;
}
export function SwitchRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return <div className="flex items-start justify-between gap-6 py-3"><label htmlFor={id} className="min-w-0"><span className="block text-sm font-medium">{label}</span>{hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}</label><Switch id={id} checked={checked} onChange={onChange} disabled={disabled} /></div>;
}
/** Radio cards for a small set of choices that deserve an explanation. */
export function Choice({ value, onChange, options, label, columns = 3 }: { value: string; onChange: (v: string) => void; label: string; columns?: 2 | 3; options: { value: string; label: string; hint?: string; icon?: ReactNode }[] }) {
  return <div role="radiogroup" aria-label={label} className={cn('grid gap-2', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
    {options.map((o, i) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} tabIndex={value === o.value ? 0 : -1} onClick={() => onChange(o.value)}
      onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (i + d + options.length) % options.length; onChange(options[n]!.value); (e.currentTarget.parentElement!.children[n] as HTMLElement).focus(); }}
      className={cn('flex items-start gap-3 rounded-[10px] border p-3 text-left transition-colors', value === o.value ? 'border-brand bg-brand-soft/50 ring-1 ring-brand' : 'border-line-strong bg-white hover:border-line-hover')}>
      {o.icon && <span className={cn('mt-0.5 [&_svg]:size-4', value === o.value ? 'text-brand' : 'text-muted')}>{o.icon}</span>}
      <span className="min-w-0"><span className="block text-sm font-medium">{o.label}</span>{o.hint && <span className="mt-0.5 block text-xs text-muted">{o.hint}</span>}</span></button>)}
  </div>;
}
/** Free-text chips: type, then Enter or comma. */
export function TagInput({ value, onChange, placeholder, id }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id?: string }) {
  const [draft, set] = useState(''); const t = useT();
  const add = () => { const v = draft.trim().replace(/,$/, ''); if (v && !value.includes(v)) onChange([...value, v]); set(''); };
  return <div className={cn(control, 'flex min-h-9 flex-wrap items-center gap-1.5 px-2 py-1.5 focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/12')}>
    {value.map((v) => <span key={v} className="inline-flex items-center gap-1 rounded-md bg-brand-soft py-0.5 pl-2 pr-1 text-xs text-brand-deep">{v}<button type="button" aria-label={`${t('Remove')} ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded p-0.5 hover:bg-brand/10"><X className="size-3" /></button></span>)}
    <input id={id} value={draft} onChange={(e) => set(e.target.value)} onBlur={add} placeholder={value.length ? '' : placeholder} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !draft) onChange(value.slice(0, -1)); }} className="min-w-28 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-faint" />
  </div>;
}
