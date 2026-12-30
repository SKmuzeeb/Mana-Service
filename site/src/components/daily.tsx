import { ArrowRight, Pause, Play } from '@/components/pictures';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { DAILY, photo, toGroup } from '~/lib/company';

const STAY = 3600, GLIDE = 900, n = DAILY.length;

/** What homes need every day, one picture after another. It can be held, swiped, paused or picked from the small pictures. */
export function Daily() {
  // The first picture stands once more at the end, so that the row always moves forward.
  const t = useT(), [at, setAt] = useState(0), [glide, setGlide] = useState(true), [held, setHeld] = useState(false), [stopped, setStopped] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const from = useRef<number | null>(null), swiped = useRef(false), now = at % n;
  const show = (i: number) => { setGlide(true); setAt(i); };
  useEffect(() => { if (held || stopped || at >= n) return; const h = setTimeout(function next() { if (document.hidden) { h2 = setTimeout(next, STAY); return; } setGlide(true); setAt(at + 1); }, STAY); let h2: ReturnType<typeof setTimeout> | undefined; return () => { clearTimeout(h); clearTimeout(h2); }; }, [at, held, stopped]);
  useEffect(() => { if (at < n) return; const h = setTimeout(() => { setGlide(false); setAt(0); }, GLIDE + 40); return () => clearTimeout(h); }, [at]);
  const down = (e: PointerEvent) => { from.current = e.clientX; swiped.current = false; };
  const up = (e: PointerEvent) => { if (from.current === null) return; const d = e.clientX - from.current; from.current = null; if (Math.abs(d) > 40) { swiped.current = true; show((now + (d < 0 ? 1 : n - 1)) % n); } };
  return <section aria-roledescription="carousel" aria-label={t('What we bring and do every day')} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)} className="min-w-0">
    <div className="relative overflow-hidden rounded-[28px] shadow-lift">
      <ul className="flex touch-pan-y" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; }} style={{ transform: `translate3d(${-at * 100}%, 0, 0)`, transition: glide ? `transform ${GLIDE}ms cubic-bezier(0.45, 0, 0.15, 1)` : 'none' }}>
        {[...DAILY, DAILY[0]!].map((d, i) => <li key={i} inert={i !== at} className="w-full shrink-0"><Link to={toGroup(d.group)} draggable={false} onClick={(e) => { if (swiped.current) e.preventDefault(); }} className="relative block aspect-[4/3] sm:aspect-[16/10] lg:aspect-[8/7]">
          <img src={photo(d.photo)} alt="" draggable={false} fetchPriority={i ? 'low' : 'high'} className={cn('absolute inset-0 size-full object-cover', now === i % n && 'drift')} style={{ objectPosition: d.focus }} />
          <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#04222c]/85 via-[#04222c]/20 via-45% to-transparent p-5 pr-16 sm:p-7 sm:pr-20"><span className={cn('text-[24px] font-semibold leading-tight text-white sm:text-[28px]', now === i % n && 'lift-in [animation-delay:.35s]')}>{t(d.name)}</span><span className={cn('mt-1 inline-flex items-center gap-1.5 text-sm text-gold', now === i % n && 'lift-in [animation-delay:.5s]')}>{t(d.line)}<ArrowRight className="size-4 shrink-0" /></span></span>
        </Link></li>)}
      </ul>
      <button type="button" onClick={() => setStopped(!stopped)} aria-label={t(stopped ? 'Play' : 'Pause')} className="absolute bottom-5 right-5 grid size-10 place-items-center rounded-full bg-white/15 text-white backdrop-blur-sm hover:bg-white/30 sm:bottom-7">{stopped ? <Play className="size-4" /> : <Pause className="size-4" />}</button>
    </div>
    <div className="mt-3 grid grid-cols-8 gap-1.5 sm:gap-2.5">{DAILY.map((d, i) => <button key={d.photo} type="button" aria-label={t(d.name)} aria-current={i === now} onClick={() => show(i)} className={cn('overflow-hidden rounded-[10px] ring-2 ring-offset-2 ring-offset-[#fef6e7] transition duration-300 sm:rounded-[14px]', i === now ? 'ring-brand' : 'opacity-55 ring-transparent hover:opacity-100')}><img src={photo(`${d.photo}-small`)} alt="" className="aspect-square w-full object-cover" /></button>)}</div>
  </section>;
}
