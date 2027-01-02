import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/utils';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Marks a box once it is scrolled to, and the styles bring it in. */
export function Seen({ as: As = 'div', how = 'show', late = 0, className, children }: { as?: 'div' | 'li' | 'section'; how?: 'show' | 'open'; late?: number; className?: string; children: ReactNode }) {
  const box = useRef<any>(null);
  useEffect(() => {
    const b: HTMLElement | null = box.current; if (!b) return;
    const o = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { b.dataset.seen = ''; o.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    o.observe(b); return () => o.disconnect();
  }, []);
  return <As ref={box} className={cn(how, className)} style={{ '--late': `${late}s` } as CSSProperties}>{children}</As>;
}
/**
 * Tells how far a box is scrolled, from 0 to 1. `pinned` is for a tall box whose content stays on screen;
 * otherwise it runs from entering at the bottom until its middle passes the upper third.
 */
export function useScrolled(box: RefObject<HTMLElement | null>, tell: (p: number) => void, pinned = false) {
  const last = useRef(tell); last.current = tell;
  useEffect(() => {
    let frame = 0, now = -1;
    const look = () => {
      frame = 0; const b = box.current; if (!b) return; const r = b.getBoundingClientRect(), h = innerHeight, to = clamp(pinned ? -r.top / Math.max(1, r.height - h) : (h * 0.85 - r.top) / (r.height * 0.6 + h * 0.4));
      // A pinned scene glides after the finger or the wheel, so that small jumps of the page are not seen.
      if (!pinned || now < 0 || calm() || Math.abs(to - now) < 0.0004) { if (now !== to) { now = to; last.current(now); } return; }
      now += (to - now) * 0.14; last.current(now); frame = requestAnimationFrame(look);
    };
    const ask = () => { frame ||= requestAnimationFrame(look); }, again = () => { now = -1; ask(); };
    look(); addEventListener('scroll', ask, { passive: true }); addEventListener('resize', again); addEventListener('load', again);
    return () => { cancelAnimationFrame(frame); removeEventListener('scroll', ask); removeEventListener('resize', again); removeEventListener('load', again); };
  }, [box, pinned]);
}
/** The roof of our logo, drawn as one line. */
export function Roof({ className }: { className?: string }) {
  return <svg aria-hidden viewBox="0 0 1200 420" fill="none" preserveAspectRatio="xMidYMax meet" className={cn('pointer-events-none absolute', className)}><path pathLength={1} className="draw" d="M0 410 H170 V250 L70 330 M170 250 L600 20 L1030 250 V410 H1200 M1030 250 L1130 330" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
