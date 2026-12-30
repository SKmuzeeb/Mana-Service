import { useRef, useState } from 'react';
import { ArrowRight } from '@/components/pictures';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { DAY, photo, toGroup } from '~/lib/company';
import { useScrolled } from './motion';

const n = DAY.length, time = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}`;
/** One day at home. Scrolling moves the clock, the sun and the sky, and each hour brings its own picture. */
export function Day() {
  const t = useT(), box = useRef<HTMLElement>(null), sun = useRef<HTMLSpanElement>(null), clock = useRef<HTMLSpanElement>(null), half = useRef<HTMLSpanElement>(null), pics = useRef<(HTMLElement | null)[]>([]), [on, setOn] = useState(0);
  useScrolled(box, (p) => {
    const x = p * (n - 1), i = Math.floor(x), part = x - i, a = DAY[i]!, b = DAY[Math.min(n - 1, i + 1)]!;
    // Each hour rests for a while, and the change to the next one happens in between.
    const go = Math.min(1, Math.max(0, (part - 0.35) / 0.5)), m = Math.round((a.at + (b.at - a.at) * go) / 5) * 5;
    if (clock.current) clock.current.textContent = time(m);
    if (half.current) half.current.textContent = m < 720 ? 'AM' : 'PM';
    if (sun.current) { const s = 0.02 + ((i + go) / (n - 1)) * 0.9; sun.current.style.transform = `translate3d(${2 + s * 94}cqw, ${Math.min(innerWidth < 768 ? 30 : 100, 104 - Math.sin(s * Math.PI) ** 0.2 * 93)}cqh, 0)`; }
    pics.current.forEach((el, k) => { if (!el) return; const g = k <= i ? 1 : k === i + 1 ? go : 0; el.style.clipPath = `inset(${(1 - g) * 100}% 0 0 0)`; (el.firstElementChild as HTMLElement).style.transform = `scale(${1.25 - g * 0.2 - (k === i ? part * 0.05 : 0)})`; });
    setOn(go > 0.5 ? Math.min(n - 1, i + 1) : i);
  }, true);
  return <section ref={box} aria-labelledby="day" className="on-navy relative" style={{ height: `${n * 85}svh` }}>
    <div className="sticky top-0 flex h-svh flex-col overflow-hidden bg-brand [container-type:size]">
      {DAY.map((d, i) => <span key={d.photo} aria-hidden className="absolute inset-0 transition-opacity duration-1000" style={{ background: d.sky, opacity: i === on ? 1 : 0 }} />)}
      <span ref={sun} aria-hidden className="absolute left-0 top-0 will-change-transform"><span className={cn('block size-24 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background-color,box-shadow] duration-1000 md:size-36', DAY[on]!.moon ? 'bg-[#e9edf7] shadow-[0_0_90px_20px_rgb(200_215_255_/_0.35)]' : 'bg-[#ffd48a] shadow-[0_0_120px_40px_rgb(255_200_110_/_0.45)]')} /></span>
      <div className="wrap relative grid flex-1 content-center gap-5 pb-20 pt-20 md:grid-cols-2 md:items-center md:gap-14 md:pb-10">
        <div className="max-md:order-2">
          <h2 id="day" className="text-base font-medium text-gold">{t('A day at home with Homiwell')}</h2>
          <p aria-hidden className="tnum mt-1 flex items-baseline gap-2 text-[52px] font-semibold leading-none tracking-[-0.04em] text-white md:mt-4 md:text-[112px]"><span ref={clock} className="leading-none">{time(DAY[0]!.at)}</span><span ref={half} className="text-[18px] font-medium leading-none tracking-normal text-white/80 md:text-[26px]">AM</span></p>
          <ul className="mt-3 grid md:mt-6">{DAY.map((d, i) => <li key={d.photo} inert={i !== on} className={cn('col-start-1 row-start-1 transition-[opacity,translate] duration-500', i === on ? 'delay-150' : i < on ? '-translate-y-6 opacity-0' : 'translate-y-6 opacity-0')}>
            <h3 className="text-[24px] font-semibold leading-tight text-white md:text-[36px]">{t(d.name)}</h3><p className="mt-1.5 max-w-md text-base text-white/90 md:mt-3">{t(d.text)}</p>
            <Link to={toGroup(d.group)} className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-gold hover:text-white md:mt-5">{t('See what we offer')}<ArrowRight className="size-4" /></Link></li>)}</ul>
        </div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] shadow-lift max-md:max-h-[38svh] md:aspect-[5/6] md:max-h-[72svh] md:w-full">{DAY.map((d, i) => <span key={d.photo} ref={(el) => { pics.current[i] = el; }} className="absolute inset-0 overflow-hidden" style={{ clipPath: i ? 'inset(100% 0 0 0)' : undefined }}><img src={photo(d.photo)} alt="" className="size-full object-cover will-change-transform" style={{ objectPosition: d.focus }} /></span>)}</div>
      </div>
    </div>
  </section>;
}
