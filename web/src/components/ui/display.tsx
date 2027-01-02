import { ArrowDown, ArrowUp, CircleAlert, Star } from '@/components/pictures';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { spoken, useT } from '@/lib/i18n';
import { cn, label } from '@/lib/utils';
import { Button } from './button';

const TONES = { green: 'bg-ok-soft text-ok', amber: 'bg-warn-soft text-warn', red: 'bg-danger-soft text-danger', blue: 'bg-info-soft text-info', gray: 'bg-hover text-ink-soft' };
type Tone = keyof typeof TONES;
const DOTS: Record<Tone, string> = { green: 'bg-ok', amber: 'bg-star', red: 'bg-danger', blue: 'bg-info', gray: 'bg-faint' };
const STATUS: Record<string, Tone> = {
  published: 'green', draft: 'gray', archived: 'amber', pending: 'amber', approved: 'green', active: 'green', inactive: 'gray', rejected: 'red', suspended: 'red',
  requested: 'amber', pending_confirmation: 'amber', confirmed: 'blue', provider_assigned: 'blue', in_progress: 'blue', completed: 'green', cancelled: 'red',
  unpaid: 'amber', partially_paid: 'amber', paid: 'green', refunded: 'gray', verified: 'green', not_submitted: 'gray', flagged: 'amber', hidden: 'gray', open: 'amber', resolved: 'green', live: 'green', scheduled: 'blue', ended: 'gray',
};
export const Badge = ({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) => <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-medium', TONES[tone], className)}>{children}</span>;
export function Status({ value, delivery }: { value: string; delivery?: 'customer' | 'provider' | false }) { const t = spoken(useT(), delivery || 'customer', !!delivery); const tone = STATUS[value] ?? 'gray'; return <Badge tone={tone}><span className={cn('size-1.5 rounded-full', DOTS[tone])} />{t(label(value))}</Badge>; }

const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
export function Avatar({ name, src, size = 32 }: { name: string; src?: string | null; size?: number }) {
  return src ? <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-avatar font-medium text-gold-ink" style={{ width: size, height: size, fontSize: size * 0.36 }}>{initials(name)}</span>;
}
export function Rating({ value, count }: { value: number; count?: number }) {
  if (count === 0) return <span className="text-muted">–</span>;
  return <span className="tnum inline-flex items-center gap-1"><Star className="size-3.5 fill-star text-star" /><span className="font-medium">{value.toFixed(1)}</span>{count != null && <span className="text-muted">({count})</span>}</span>;
}
export function Stars({ value }: { value: number }) { const t = useT(); return <span className="inline-flex gap-0.5" role="img" aria-label={t('{n} out of 5', { n: value })}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn('size-3.5', i <= value ? 'fill-star text-star' : 'text-line-strong')} />)}</span>; }
export function Delta({ now, before }: { now: number; before: number }) {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return <span className={cn('tnum inline-flex items-center gap-0.5 text-xs font-medium', p >= 0 ? 'text-brand' : 'text-danger')}>{p >= 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{Math.abs(p)}%</span>;
}
export const Panel = ({ className, ...p }: ComponentProps<'section'>) => <section className={cn('rounded-panel border bg-white', className)} {...p} />;
export function PanelHead({ title, hint, action, className }: { title: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={cn('flex items-start justify-between gap-4 px-5 pb-3 pt-4', className)}><div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>{action}</div>;
}
export function PageHead({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4"><div className="min-w-0"><h1 className="text-[22px] font-semibold leading-tight">{title}</h1>{description && <div className="mt-1.5 text-sm text-muted">{description}</div>}</div>{actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}</header>;
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton h-4', className)} />;
export const DetailSkeleton = () => <div aria-hidden className="space-y-5"><div className="flex gap-4"><Skeleton className="size-14 rounded-full" /><div className="flex-1 space-y-2.5 pt-1"><Skeleton className="h-5 w-56" /><Skeleton className="w-80 max-w-full" /></div></div><div className="grid gap-5 lg:grid-cols-[1fr_320px]"><Skeleton className="h-80 rounded-panel" /><Skeleton className="h-80 rounded-panel" /></div></div>;
/** Definition row used on every detail page. */
export const Info = ({ label: l, children }: { label: string; children: ReactNode }) => <div className="flex items-baseline justify-between gap-6 border-b border-line/70 py-2.5 last:border-0"><dt className="shrink-0 text-muted">{l}</dt><dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{children}</dd></div>;

/** Muggu: the line patterns drawn at the threshold of village homes. Our mark for "welcome, nothing here yet". */
export function Muggu({ className, cell = 40, dots = true }: { className?: string; cell?: number; dots?: boolean }) {
  const id = useId();
  return <svg aria-hidden className={className} width="100%" height="100%"><defs><pattern id={id} width={cell} height={cell} patternUnits="userSpaceOnUse">
    {[[0, 0], [cell, 0], [0, cell], [cell, cell]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={cell * 0.7} fill="none" stroke="currentColor" strokeWidth="1.1" />)}
    {dots && <><circle cx={cell / 2} cy={cell / 2} r="1.8" fill="currentColor" />{[[0, 0], [cell, 0], [0, cell], [cell, cell]].map(([x, y]) => <circle key={`d${x}${y}`} cx={x} cy={y} r="1.8" fill="currentColor" />)}</>}
  </pattern></defs><rect width="100%" height="100%" fill={`url(#${id})`} /></svg>;
}
export function Empty({ icon, title, children, action, compact }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return <div className={cn('relative flex flex-col items-center overflow-hidden px-6 text-center', compact ? 'py-10' : 'py-20')}>
    <div className="absolute inset-x-0 top-0 h-full text-brand/12 [mask-image:radial-gradient(closest-side,black,transparent)]"><Muggu cell={36} /></div>
    <div className={cn('relative grid place-items-center rounded-full bg-sand text-brand', compact ? 'size-20 [&_svg]:size-10' : 'size-28 [&_svg]:size-14')}>{icon ?? <CircleAlert />}</div>
    <h3 className="relative mt-4 text-sm font-semibold">{title}</h3>{children && <p className="relative mt-1 max-w-sm text-sm text-muted">{children}</p>}{action && <div className="relative mt-5">{action}</div>}
  </div>;
}
export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) { const t = useT(); return <Empty icon={<CircleAlert />} title={t('This could not be loaded')} action={retry && <Button variant="outline" onClick={retry}>{t('Try again')}</Button>}>{error.message}</Empty>; }

export function Tabs({ value, onChange, items, className }: { value: string; onChange: (v: string) => void; className?: string; items: { value: string; label: string; count?: number }[] }) {
  return <div role="tablist" className={cn('flex gap-5 overflow-x-auto border-b [scrollbar-width:none]', className)}>{items.map((i) => <button key={i.value} role="tab" type="button" aria-selected={value === i.value} onClick={() => onChange(i.value)}
    className={cn('-mb-px flex shrink-0 items-center gap-1.5 border-b-2 pb-2.5 pt-1 text-sm transition-colors focus-visible:outline-offset-[-2px]', value === i.value ? 'border-brand font-medium text-ink' : 'border-transparent text-muted hover:text-ink')}>{i.label}{i.count != null && <span className={cn('tnum rounded-full px-1.5 text-2xs', value === i.value ? 'bg-brand-soft text-brand-deep' : 'bg-hover text-muted')}>{i.count}</span>}</button>)}</div>;
}
