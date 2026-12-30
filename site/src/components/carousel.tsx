import { ChevronLeft, ChevronRight, ExternalLink, Pause, Play } from '@/components/pictures';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { cn, date, inr } from '@/lib/utils';
import type { Promotion } from '~/lib/types';

const STAY = 5200, GLIDE = 1200;
interface Item { key: string; to?: string; href?: string; image: string | null; title?: string; text?: string; badge?: string; ad?: boolean }

/** Banners and campaigns from Admin. They glide past slowly by themselves, and can be swiped, held or paused. */
export function Banners({ list }: { list: Promotion[] }) {
  const t = useT(), items: Item[] = list.filter((p) => p.type !== 'banner' || p.bannerUrl).map((p) => {
    const own = p.type === 'banner', to = `/services${p.allServices ? '' : `?ids=${p.serviceIds.join(',')}`}`;
    return { key: p.id, image: p.bannerUrl, ad: !!p.linkUrl, ...(p.linkUrl ? { href: p.linkUrl } : { to }), title: p.name, ...(own ? {} : { text: [p.minOrder > 0 ? t('On bookings of {amount} or more', { amount: inr(p.minOrder) }) : p.description, t('Until {date}', { date: date(p.endsAt) })].filter(Boolean).join(' · '), badge: p.discountValue != null ? t('Save {amount}', { amount: p.discountType === 'percent' ? `${p.discountValue}%` : inr(p.discountValue) }) : undefined }) };
  });
  // Three copies side by side, so that it never has to run back to the start.
  const n = items.length, many = n > 1, all = many ? [...items, ...items, ...items] : items;
  const [at, setAt] = useState(many ? n : 0), [glide, setGlide] = useState(true), [held, setHeld] = useState(false), [stopped, setStopped] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches), [drag, setDrag] = useState(0), from = useRef<{ x: number; id: number } | null>(null), moved = useRef(false);
  const step = (by: number) => { setGlide(true); setAt((x) => x + by); };
  useEffect(() => { setGlide(false); setAt(many ? n : 0); }, [n, many]);
  useEffect(() => { if (!many || held || stopped) return; const h = setInterval(() => { if (!document.hidden) step(1); }, STAY); return () => clearInterval(h); }, [many, held, stopped, at]);
  // Once a copy is reached, it jumps to the same picture in the middle. Nobody can see that.
  useEffect(() => { if (!many || (at >= n && at < 2 * n)) return; const h = setTimeout(() => { setGlide(false); setAt((x) => ((x % n) + n) % n + n); }, GLIDE + 40); return () => clearTimeout(h); }, [at, n, many]);
  if (!n) return null;
  const down = (e: PointerEvent) => { moved.current = false; if (many && e.pointerType !== 'mouse') { from.current = { x: e.clientX, id: e.pointerId }; setHeld(true); } };
  const move = (e: PointerEvent) => { if (from.current?.id === e.pointerId) { const d = e.clientX - from.current.x; if (Math.abs(d) > 8) moved.current = true; setGlide(false); setDrag(d); } };
  const up = () => { if (!from.current) return; from.current = null; setHeld(false); setGlide(true); if (Math.abs(drag) > 44) step(drag < 0 ? 1 : -1); setDrag(0); };
  const now = ((at % n) + n) % n;
  return <section aria-roledescription="carousel" aria-label={t('Offers and news')} className="wrap pt-8 md:pt-10" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <div className={cn('group/c relative', many && '[--w:100%] md:[--w:calc((100%-20px)/2)]')}><div className="-mx-1 overflow-hidden rounded-[22px] px-1 pb-4"><ul className="flex touch-pan-y gap-5" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ transform: many ? `translate3d(calc(${-at} * (var(--w) + 20px) + ${drag}px), 0, 0)` : undefined, transition: glide ? `transform ${GLIDE}ms cubic-bezier(0.45, 0, 0.15, 1)` : 'none' }}>
      {all.map((x, i) => <li key={i} aria-hidden={many && (i < n || i >= 2 * n) ? true : undefined} className={cn('shrink-0', many ? 'w-(--w)' : 'w-full')}><Slide x={x} wide={!many} tab={many && (i < n || i >= 2 * n) ? -1 : undefined} stop={() => moved.current} tone={i % n} /></li>)}</ul></div>
      {many && <><button type="button" aria-label={t('Previous')} onClick={() => step(-1)} className="absolute -left-4 top-[calc(50%-28px)] hidden size-10 place-items-center rounded-full bg-white text-brand opacity-0 shadow-lift transition-opacity focus-visible:opacity-100 group-hover/c:opacity-100 md:grid"><ChevronLeft className="size-5" /></button><button type="button" aria-label={t('Next')} onClick={() => step(1)} className="absolute -right-4 top-[calc(50%-28px)] hidden size-10 place-items-center rounded-full bg-white text-brand opacity-0 shadow-lift transition-opacity focus-visible:opacity-100 group-hover/c:opacity-100 md:grid"><ChevronRight className="size-5" /></button></>}</div>
    {many && <div className="flex items-center justify-center gap-1.5">{items.map((x, i) => <button key={x.key} type="button" aria-label={`${i + 1} / ${n}`} aria-current={i === now} onClick={() => step(i - now)} className="grid h-6 place-items-center px-0.5"><span className={cn('block h-1.5 rounded-full transition-all duration-500', i === now ? 'w-7 bg-brand' : 'w-1.5 bg-line-strong')} /></button>)}<button type="button" onClick={() => setStopped(!stopped)} aria-label={t(stopped ? 'Play' : 'Pause')} className="ml-1 grid size-6 place-items-center text-muted hover:text-brand">{stopped ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}</button></div>}
  </section>;
}
function Slide({ x, wide, tab, stop, tone }: { x: Item; wide: boolean; tab?: number; stop: () => boolean; tone: number }) {
  const t = useT(), look = cn('relative block w-full overflow-hidden rounded-[20px] shadow-card transition-shadow hover:shadow-lift aspect-[2/1]', wide && x.text != null && 'md:aspect-[3/1]', !x.image && (tone % 2 ? 'bg-gradient-to-br from-sand to-gold' : 'on-navy bg-gradient-to-br from-brand to-[#0a7790]'));
  const p = { className: look, tabIndex: tab, draggable: false, onClick: (e: { preventDefault: () => void }) => { if (stop()) e.preventDefault(); } }, words = x.text != null, light = !x.image && tone % 2 === 1;
  const inside = <>{x.image && <img src={x.image} alt={words ? '' : x.title} draggable={false} className="absolute inset-0 size-full object-cover" />}{!x.image && <><span aria-hidden className="absolute -right-10 -top-16 size-56 rounded-full border border-gold-bright/40" /><span aria-hidden className="absolute -right-24 -top-28 size-80 rounded-full border border-gold-bright/20" /></>}
    {x.ad && <span className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-2xs font-medium text-white">{t('Ad')}<ExternalLink className="size-3" /></span>}
    {words && <span className={cn('absolute inset-0 flex flex-col justify-end p-5 md:p-7', x.image && 'bg-gradient-to-t from-brand via-brand/45 to-transparent')}>{x.badge && <span className={cn('mb-auto self-start rounded-full px-3 py-1 text-sm font-semibold', light ? 'bg-bronze text-white' : 'bg-gold text-gold-ink')}>{x.badge}</span>}<span className={cn('text-[21px] font-semibold leading-tight tracking-tight md:text-[26px]', light ? 'text-gold-ink' : 'text-white')}>{x.title}</span>{x.text && <span className={cn('mt-1 line-clamp-2 text-sm', light ? 'text-gold-ink/80' : 'text-white/80')}>{x.text}</span>}</span>}</>;
  return x.href ? <a href={x.href} target="_blank" rel="noreferrer nofollow sponsored" {...p}>{inside}</a> : <Link to={x.to!} {...p}>{inside}</Link>;
}
