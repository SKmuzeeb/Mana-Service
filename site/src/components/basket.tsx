import { ArrowRight, Minus, Plus, ShoppingBasket, Trash2 } from '@/components/pictures';
import { useState } from 'react';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { quantity } from '@/lib/units';
import { cn, inr } from '@/lib/utils';
import { bagOf, basket, pickBasket, useBaskets } from '~/lib/basket';
import { TwoOrders } from './mix';
import type { Card } from '~/lib/types';

const near = (n: number) => Math.round(n * 1000) / 1000;
/** Adds one step, or takes it away. Below the least amount it leaves the basket. */
export function Step({ s, wide }: { s: Card; wide?: boolean }) {
  const filled = useBaskets(), g = bagOf(s), [ask, setAsk] = useState(false), t = useT(), mine = filled[g]?.list.find((x) => x.id === s.id), p = s.pricing, step = p.step ?? 1, min = p.minQuantity ?? step, max = p.maxQuantity ?? 100, high = wide ? 'h-12 text-base' : 'h-10 text-sm';
  const set = (n: number) => { const q = near(n); if (q < min) basket.drop(g, [s.id]); else basket.put(g, { id: s.id, slug: s.slug, quantity: Math.min(q, max), amount: p.amount ?? 0, answers: mine?.answers ?? {} }, s.stallName ?? s.categoryName); };
  if (s.inStock === false && !mine) return <span className={cn('flex w-full items-center justify-center rounded-control bg-canvas font-semibold text-muted', high)}>{t('Out of stock')}</span>;
  if (!mine) return <><button type="button" aria-label={`${t('Add')}: ${s.name}`} onClick={() => (!filled[g] && Object.keys(filled).length === 1 ? setAsk(true) : set(min))} className={cn('flex w-full items-center justify-center gap-1.5 rounded-control border font-semibold transition-colors', high, wide ? 'border-brand bg-brand text-white hover:bg-brand-deep' : 'border-sand-line bg-sand text-gold-ink hover:border-gold')}><Plus className="size-4" />{t(wide ? 'Add to basket' : 'Add')}</button>{ask && <TwoOrders name={s.stallName ?? s.categoryName} group={g} onClose={() => setAsk(false)} onAdd={() => set(min)} />}</>;
  const side = 'grid h-full shrink-0 place-items-center rounded-control hover:bg-white/15 disabled:opacity-40' + (wide ? ' w-12' : ' w-9');
  return <div className={cn('flex w-full items-center rounded-control bg-brand text-white', high)}><button type="button" aria-label={`${t('Less')}: ${s.name}`} onClick={() => set(mine.quantity - step)} className={side}>{near(mine.quantity - step) < min ? <Trash2 className="size-4" /> : <Minus className="size-4" />}</button><span aria-live="polite" className="tnum min-w-0 flex-1 whitespace-nowrap text-center font-semibold">{quantity(mine.quantity, p.unit, t)}</span><button type="button" aria-label={`${t('More')}: ${s.name}`} disabled={near(mine.quantity + step) > max} onClick={() => set(mine.quantity + step)} className={side}><Plus className="size-4" /></button></div>;
}
/** Always at hand while something is in a basket. */
export function BasketBar({ className, group }: { className?: string; group?: string }) {
  const t = useT(), b = useBaskets(), g = pickBasket(b, group), list = g ? b[g]!.list : [];
  if (!g) return null;
  return <Link to={`/basket?group=${g}`} className={cn('fixed inset-x-4 z-40 flex items-center gap-3 rounded-panel border border-gold/50 bg-brand px-4 py-2.5 text-white shadow-lift sm:left-auto sm:right-6 sm:w-96', className)}>
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold text-gold-ink"><ShoppingBasket className="size-5" /></span><span className="min-w-0 flex-1"><span className="tnum block font-semibold">{inr(Math.round(list.reduce((n, x) => n + x.amount * x.quantity, 0) * 100) / 100)}</span><span className="block truncate text-xs text-white/80">{[t(list.length === 1 ? '{n} item' : '{n} items', { n: list.length }), b[g]!.name, Object.keys(b).length > 1 && t('{n} orders', { n: Object.keys(b).length })].filter(Boolean).join(' • ')}</span></span>
    <span className="flex items-center gap-1.5 text-sm font-semibold text-gold">{t('See basket')}<ArrowRight className="size-4" /></span></Link>;
}
