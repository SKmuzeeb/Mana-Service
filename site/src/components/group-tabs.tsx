import { useEffect, useRef } from 'react';
import { CategoryIcon } from '@/components/icons';
import { CUTS } from '@/components/pictures';
import { cn } from '@/lib/utils';
import type { Category } from '~/lib/types';

/** The group services. The chosen one grows out of the page below it, and always slides to the middle. */
export function GroupTabs({ list, value, onChange }: { list: Category[]; value: string; onChange: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), first = useRef(true);
  useEffect(() => {
    const b = box.current, on = b?.querySelector<HTMLElement>('[aria-selected=true]'); if (!b || !on) return;
    b.scrollTo({ left: on.offsetLeft - (b.clientWidth - on.offsetWidth) / 2, behavior: first.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); first.current = false;
  }, [value, list.length]);
  const step = (by: number) => { const n = list[(list.findIndex((g) => g.id === value) + by + list.length) % list.length]!; onChange(n.id); box.current?.querySelector<HTMLElement>(`[data-id="${n.id}"]`)?.focus({ preventScroll: true }); };
  return <div ref={box} role="tablist" onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }} className="relative flex overflow-x-auto px-[calc(50%-54px)] [scrollbar-width:none] md:justify-center md:px-6">{list.map((g) => { const on = g.id === value, free = g.coverUrl ? (g.coverUrl.includes('/cccccccc-') ? g.coverUrl : undefined) : CUTS[g.icon]; return <button key={g.id} data-id={g.id} type="button" role="tab" aria-selected={on} aria-controls="group" tabIndex={on ? 0 : -1} onClick={() => onChange(g.id)}
    className={cn('group relative flex w-27 shrink-0 flex-col items-center gap-1.5 rounded-t-[24px] px-2 pb-3 pt-2.5 text-sm font-semibold transition-colors duration-200 md:w-36', on ? 'bg-gradient-to-b from-[#fff6e9] to-[#f7e7d1] text-brand' : 'text-white hover:bg-white/10')}>
    {on && <><span aria-hidden className="absolute -left-4 bottom-0 size-4 bg-[radial-gradient(circle_at_0_0,transparent_15.5px,#f7e7d1_16px)]" /><span aria-hidden className="absolute -right-4 bottom-0 size-4 bg-[radial-gradient(circle_at_100%_0,transparent_15.5px,#f7e7d1_16px)]" /></>}
    {free ? <img src={free} alt="" className={cn('h-14 w-16 object-contain transition-transform duration-200 md:h-16 md:w-20', on ? 'scale-110' : 'scale-90')} /> : <span className={cn('grid size-14 place-items-center overflow-hidden rounded-full border-2 border-white bg-brand-soft text-brand shadow-card transition-transform duration-200 md:size-16', !on && 'scale-90')}>{g.coverUrl ? <img src={g.coverUrl} alt="" className="size-full object-cover" /> : <CategoryIcon name={g.icon} className="size-6" />}</span>}<span className="w-full text-center leading-tight">{g.name}</span></button>; })}</div>;
}
