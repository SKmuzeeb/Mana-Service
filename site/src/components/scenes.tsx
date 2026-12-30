import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowRight } from '@/components/pictures';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { photo, toGroup, AC, CLEAN, FIX } from '~/lib/company';
import { calm, useScrolled } from './motion';

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n)), part = (p: number, a: number, b: number) => clamp((p - a) / (b - a)), soft = (x: number) => x * x * (3 - 2 * x);
const title = 'text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[64px] [html:lang(hi)_&]:leading-[1.3] [html:lang(te)_&]:leading-[1.34]';
/** A tall part of the page whose picture stays on the screen while it is scrolled through. */
function Scene({ box, id, tall, className, children }: { box: RefObject<HTMLElement | null>; id: string; tall: number; className?: string; children: ReactNode }) {
  return <section ref={box} aria-labelledby={id} className="relative" style={{ height: `${tall}svh` }}><div className={cn('sticky top-0 h-svh overflow-hidden', className)}>{children}</div></section>;
}
const More = ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => <Link to={to} className={cn('inline-flex min-h-11 items-center gap-2 text-sm font-semibold', className)}>{children}<ArrowRight className="size-4" /></Link>;

/* ---- Vegetables fall out of a paper bag, bounce and come to rest on the table ---- */
// name, its longest side, where it leaves the bag, where it lands across the table, how near it lies, its turn at the start and at rest
const FALL: [string, number, number, number, number, number, number][] = [
  ['potato', 128, 0.12, 0.44, 0.15, -60, 14], ['tomato', 118, 0.16, 0.6, 0.5, 90, 0], ['carrot', 270, 0.2, 0.25, 0.4, -120, -8], ['onion', 132, 0.25, 0.75, 0.2, 60, -10], ['capsicum', 142, 0.29, 0.5, 0.85, -140, 12],
  ['lemon', 96, 0.33, 0.36, 0.75, 200, -6], ['brinjal', 250, 0.37, 0.87, 0.62, 100, 18], ['pepper', 150, 0.41, 0.13, 0.6, -80, 6], ['potato', 112, 0.45, 0.68, 0.9, 160, 60], ['tomato', 106, 0.49, 0.22, 0.95, -170, -6],
  ['aubergine', 230, 0.53, 0.56, 0.25, 40, 98], ['apple', 122, 0.57, 0.81, 0.95, 120, 4], ['onion', 118, 0.61, 0.06, 0.3, -100, 16], ['tomato', 112, 0.65, 0.94, 0.3, 140, 10], ['lemon', 88, 0.68, 0.43, 0.98, -220, 24],
];
export function Basket() {
  const t = useT(), box = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), bag = useRef<HTMLDivElement>(null), things = useRef<(HTMLImageElement | null)[]>([]), shades = useRef<(HTMLSpanElement | null)[]>([]), words = useRef<HTMLDivElement>(null);
  useScrolled(box, (p) => {
    const s = stage.current!, W = s.clientWidth, H = s.clientHeight, u = clamp(W / 1300, 0.52, 1.15), wide = W >= 768;
    // The bag swings in, tips over, trembles while it empties and swings back a little.
    const come = soft(part(p, 0, 0.1)), tip = soft(part(p, 0.05, 0.2)), end = soft(part(p, 0.78, 0.95)), shake = tip * (1 - end) * Math.sin(p * 190) * 1.6;
    const bx = W * (wide ? 0.74 : 0.66), by = H * (wide ? 0.31 : 0.42) - (1 - come) * H * 0.25, turn = -12 - tip * 112 + end * 14 + shake;
    bag.current!.style.transform = `translate3d(${bx}px, ${by}px, 0) translate(-50%, -50%) rotate(${turn}deg) scale(${u})`;
    // Things start at the mouth of the bag, wherever it is turned.
    const r = (turn * Math.PI) / 180, mx = bx + Math.sin(r) * 120 * u, my = by - Math.cos(r) * 120 * u;
    FALL.forEach(([, size, at, land, near, a0, a1], i) => {
      const el = things.current[i], sh = shades.current[i]; if (!el || !sh) return;
      const g = part(p, at, at + 0.24), tall = el.naturalHeight / (el.naturalWidth || 1) || 1, w = (size * u) / Math.max(1, tall), h = w * tall, floor = H * (wide ? 0.7 : 0.66) + near * H * (wide ? 0.2 : 0.15), flat = Math.min(w, h) * 0.46, lx = clamp(W * land, w * 0.45, W - w * 0.45);
      // It falls for a bit more than half of its time, and then bounces twice, lower each time.
      const drop = clamp(g / 0.55), b1 = part(g, 0.55, 0.82), b2 = part(g, 0.82, 1), up = b1 > 0 && b1 < 1 ? 4 * b1 * (1 - b1) * H * 0.1 : b2 > 0 && b2 < 1 ? 4 * b2 * (1 - b2) * H * 0.025 : 0;
      const x = mx + (lx - mx) * (1 - (1 - g) ** 1.6), y = my + (floor - flat - my) * drop * drop - up, high = clamp((floor - flat - y) / (H * 0.5)), k = 0.86 + near * 0.26;
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${a0 + (a1 - a0) * (1 - (1 - g) ** 2)}deg) scale(${(g ? 0.75 + 0.25 * part(g, 0, 0.2) : 0.6) * k})`; el.style.opacity = g ? '1' : '0'; el.style.width = `${w}px`; el.style.zIndex = String(g > 0.3 ? 10 + Math.round(near * 20) : 4);
      const long = Math.max(w * (Math.abs(Math.sin((a1 * Math.PI) / 180)) > 0.7 ? h / w : 1), Math.min(w, h));
      sh.style.transform = `translate3d(${x + high * 60 * u + 7 * u}px, ${floor - 2}px, 0) translate(-50%, -50%) scale(${1 + high * 0.9})`; sh.style.opacity = String(g ? part(g, 0.12, 0.4) * (1 - high * 0.8) : 0); sh.style.width = `${long * k * 1.12}px`; sh.style.height = `${Math.min(w, h) * 0.34 * k}px`;
    });
    words.current!.style.transform = `translate3d(0, ${(1 - come) * 30}px, 0)`;
  }, true);
  return <Scene box={box} id="basket" tall={340} className="bg-[linear-gradient(180deg,#fdf8f0,#f6e6d0_58%,#e9cfae_59%,#f1dcc0)]"><div ref={stage} className="absolute inset-0">
    <span aria-hidden className="absolute inset-0 bg-[linear-gradient(112deg,transparent_18%,rgb(255_255_255_/_0.55)_19%_30%,transparent_31%_34%,rgb(255_255_255_/_0.45)_35%_46%,transparent_47%)] blur-md" /><span aria-hidden className="absolute inset-x-0 top-[59%] h-24 bg-gradient-to-b from-[#b98a58]/30 to-transparent" />
    <div className="wrap relative pt-24 md:pt-[17svh]"><div ref={words} className="md:max-w-[52%]"><h2 id="basket" className={cn(title, 'text-brand')}>{t('Straight from the shop to your kitchen')}</h2><p className="mt-3 max-w-sm text-sm text-ink-soft max-md:hidden md:mt-5 md:text-base">{t('Tomatoes, onions, carrots, brinjals and fruit. You choose them, and someone brings them to your door.')}</p><More to={toGroup('veggies')} className="mt-2 text-brand hover:text-bronze md:mt-4">{t('Order vegetables')}</More></div></div>
    {FALL.map((f, i) => <span key={i} ref={(el) => { shades.current[i] = el; }} aria-hidden className="absolute left-0 top-0 z-[3] rounded-[50%] bg-[radial-gradient(closest-side,rgb(58_30_8_/_0.75),rgb(58_30_8_/_0.32)_55%,transparent)] opacity-0 will-change-transform" />)}
    <div ref={bag} aria-hidden className="absolute left-0 top-0 z-[6] w-[230px] will-change-transform [filter:drop-shadow(26px_34px_22px_rgb(88_48_14_/_0.34))]"><img src={photo('cut/bag')} alt="" className="w-full" /><span className="absolute inset-x-0 top-[44%] grid place-items-center text-[30px] font-semibold tracking-tight text-[#5b3413]/85 mix-blend-multiply">Homiwell</span></div>
    {FALL.map(([n], i) => <img key={i} ref={(el) => { things.current[i] = el; }} src={photo(`cut/${n}`)} alt="" className="absolute left-0 top-0 opacity-0 will-change-transform" />)}
  </div></Scene>;
}

/* ---- A hot room cools down ---- */
export function Cool() {
  const t = useT(), box = useRef<HTMLElement>(null), heat = useRef<HTMLSpanElement>(null), cold = useRef<HTMLSpanElement>(null), deg = useRef<HTMLSpanElement>(null), pic = useRef<HTMLImageElement>(null), air = useRef<HTMLCanvasElement>(null), power = useRef(0), [cool, setCool] = useState(false);
  useScrolled(box, (p) => {
    const c = soft(part(p, 0.18, 0.82)); power.current = part(p, 0.12, 0.45);
    heat.current!.style.opacity = String(1 - c); cold.current!.style.opacity = String(c); deg.current!.textContent = String(Math.round(39 - c * 15)); pic.current!.style.transform = `scale(${1.18 - p * 0.16})`; setCool(c > 0.5);
  }, true);
  // The air is drawn as fine threads that leave the machine, spread and sink into the room.
  useEffect(() => {
    const c = air.current!, g = c.getContext('2d')!; let frame = 0, on = false; const N = innerWidth < 768 ? 70 : 150, S = Array.from({ length: N }, () => ({ at: Math.random(), go: Math.random(), v: 0.0022 + Math.random() * 0.003, w: 0.6 + Math.random() * 2, d: Math.random() }));
    const draw = () => {
      const W = (c.width = c.clientWidth), H = (c.height = c.clientHeight), k = Math.max(W / 1900, H / 1267), ix = (W - 1900 * k) * FOCUS, iy = (H - 1267 * k) * 0.35, zoom = Number(/scale\(([\d.]+)/.exec(pic.current!.style.transform)?.[1] ?? 1);
      const at = (x: number, y: number) => [W / 2 + (ix + x * 1900 * k - W / 2) * zoom, H / 2 + (iy + y * 1267 * k - H / 2) * zoom] as const;
      const n = Math.round(N * power.current); g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const s = S[i]!; s.go += s.v; if (s.go > 1) { s.go = 0; s.at = Math.random(); }
        const [x, y] = at(0.37 + s.at * 0.35, 0.56 - s.at * 0.125), long = H * (0.65 + s.d * 0.4), fan = (s.at - 0.62) * W * 0.5;
        const p = (q: number) => [x + fan * q ** 1.3 - W * 0.12 * q + Math.sin(q * 6 + s.d * 9 + s.go * 3) * 34 * q, y + long * q ** 1.15] as const;
        const a = Math.max(0, s.go - 0.16), fade = Math.sin(s.go * Math.PI) * 0.55 * power.current;
        g.beginPath(); for (let j = 0; j <= 8; j++) { const [px, py] = p(a + ((s.go - a) * j) / 8); j ? g.lineTo(px, py) : g.moveTo(px, py); } g.strokeStyle = `rgb(226 243 255 / ${fade})`; g.lineWidth = s.w * (1 + s.go * 2); g.stroke();
      }
      frame = on && !calm() ? requestAnimationFrame(draw) : 0;
    };
    const o = new IntersectionObserver(([e]) => { on = e!.isIntersecting; if (on && !frame) frame = requestAnimationFrame(draw); }); o.observe(c);
    return () => { on = false; cancelAnimationFrame(frame); o.disconnect(); };
  }, []);
  return <Scene box={box} id="cool" tall={300} className="on-navy bg-brand">
    <img ref={pic} src={photo('cool')} alt="" loading="lazy" className="absolute inset-0 size-full object-cover will-change-transform" style={{ objectPosition: `${FOCUS * 100}% 35%` }} />
    <span ref={heat} aria-hidden className="absolute inset-0 bg-[linear-gradient(200deg,#ff9d3c,#e8551c)] mix-blend-multiply" /><span ref={cold} aria-hidden className="absolute inset-0 bg-[linear-gradient(200deg,#cfeaff,#3f8fd0)] opacity-0 mix-blend-multiply" /><canvas ref={air} aria-hidden className="absolute inset-0 size-full" /><span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(9_27_58_/_0.92),rgb(9_27_58_/_0.5)_38%,transparent_66%)]" />
    <div className="wrap absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-x-10 gap-y-2 pb-24 md:pb-16"><div className="max-w-2xl"><h2 id="cool" className={cn(title, 'text-white')}>{t('From a hot room to a cool one')}</h2><p className="mt-3 max-w-md text-sm text-white/90 md:mt-5 md:text-base">{t('AC service, repair and fitting, at your home.')}</p><More to={toGroup(AC)} className="mt-1 text-gold hover:text-white md:mt-3">{t('Book an AC visit')}</More></div>
      <p aria-hidden className={cn('tnum text-[84px] font-semibold leading-none tracking-[-0.05em] transition-colors duration-700 max-md:order-first md:text-[190px]', cool ? 'text-[#cfeaff]' : 'text-[#ffd0a1]')}><span ref={deg}>39</span>°</p></div>
  </Scene>;
}
const FOCUS = 0.6;

/* ---- A dirty wall is wiped clean, and the words appear under the cloth ---- */
export function Wipe() {
  const t = useT(), box = useRef<HTMLElement>(null), dirt = useRef<HTMLCanvasElement>(null), hand = useRef<HTMLImageElement>(null);
  const old = useMemo(() => { let seed = 7; return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }, []), layer = useRef<HTMLCanvasElement | null>(null);
  const soil = (W: number, H: number) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = 'rgb(133 112 84 / 0.975)'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) { const x = old() * W, y = old() * H, r = 40 + old() * 220, b = g.createRadialGradient(x, y, 0, x, y, r), d = old() > 0.45; b.addColorStop(0, d ? 'rgb(74 56 34 / 0.34)' : 'rgb(186 164 130 / 0.3)'); b.addColorStop(1, 'transparent'); g.fillStyle = b; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 26; i++) { const x = old() * W, y = old() * H * 0.6, l = 60 + old() * 260, b = g.createLinearGradient(0, y, 0, y + l); b.addColorStop(0, 'rgb(62 46 26 / 0.4)'); b.addColorStop(1, 'transparent'); g.fillStyle = b; g.fillRect(x, y, 2 + old() * 7, l); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgb(50 36 20 / ${0.1 + old() * 0.35})`; g.beginPath(); g.arc(old() * W, old() * H, old() * 2.4, 0, 7); g.fill(); }
    return c;
  };
  useScrolled(box, (p) => {
    const c = dirt.current!, W = c.clientWidth, H = c.clientHeight; if (!W) return; if (!layer.current || layer.current.width !== W || layer.current.height !== H) { layer.current = soil(W, H); c.width = W; c.height = H; }
    const g = c.getContext('2d')!, rows = W < 768 ? 6 : 5, band = H / rows, go = part(p, 0.06, 0.86) * rows; g.globalCompositeOperation = 'copy'; g.drawImage(layer.current, 0, 0); g.globalCompositeOperation = 'destination-out';
    // The cloth goes to and fro in a slight arc, one band lower each time.
    const spot = (q: number) => { const r = Math.min(rows - 1, Math.floor(q)), f = q - r, k = soft(f), x = r % 2 ? 1 - k : k; return [W * (-0.1 + x * 1.2), band * (r + 0.32 + f * 0.62) - Math.sin(f * Math.PI) * band * 0.3] as const; };
    if (go > 0) { g.beginPath(); for (let q = 0; q <= go; q += 0.02) { const [x, y] = spot(q); q ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineCap = g.lineJoin = 'round'; for (let i = 0; i < 9; i++) { g.lineWidth = band * (1.72 - i * 0.045); g.strokeStyle = `rgb(0 0 0 / ${0.12 + i * 0.11})`; g.stroke(); } }
    c.style.opacity = String(1 - part(p, 0.84, 0.92));
    const [x, y] = spot(clamp(go, 0, rows - 0.001)), out = part(p, 0.86, 0.98), size = clamp(W * 1.35, 1050, 1900), h = (size * 311) / 1500; hand.current!.style.width = `${size}px`;
    hand.current!.style.transform = `translate3d(${x - size * 0.915 - out * W * 1.3}px, ${y - h * 0.42}px, 0) rotate(${(x / W - 0.5) * 7 - 5}deg)`;
  }, true);
  return <Scene box={box} id="wipe" tall={360} className="bg-white">
    <img src={photo('tiles')} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /><span aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,transparent_35%,rgb(120_150_175_/_0.22))]" />
    <div className="wrap relative grid h-full place-content-center justify-items-center text-center"><h2 id="wipe" className={cn(title, 'max-w-3xl text-brand md:text-[84px]')}>{t('Clean again, down to the last tile')}</h2><p className="mt-4 max-w-md text-base text-ink-soft md:mt-6 md:text-lg">{t('Bathroom, kitchen and the whole house, by people who clean every day.')}</p><More to={toGroup(CLEAN)} className="mt-2 text-bronze hover:text-brand md:mt-5 md:text-base">{t('Book a cleaning')}</More></div>
    <canvas ref={dirt} aria-hidden className="pointer-events-none absolute inset-0 size-full" /><img ref={hand} src={photo('cut/hand')} alt="" className="pointer-events-none absolute left-0 top-0 max-w-none origin-[91.5%_42%] will-change-transform [filter:drop-shadow(10px_22px_14px_rgb(30_20_10_/_0.35))]" />
  </Scene>;
}

/* ---- The light comes back ---- */
export function Light() {
  const t = useT(), box = useRef<HTMLElement>(null), lit = useRef<HTMLImageElement>(null), glow = useRef<HTMLSpanElement>(null), [on, setOn] = useState(false);
  useScrolled(box, (p) => {
    // It flickers twice before it stays on, and then the light fills the room.
    const blink = p > 0.24 && p < 0.27 ? 0.55 : p > 0.31 && p < 0.35 ? 0.8 : p >= 0.4 ? 1 : 0, r = p >= 0.4 ? 14 + soft(part(p, 0.4, 0.85)) * 130 : 13; lit.current!.style.opacity = String(blink); lit.current!.style.maskImage = `radial-gradient(circle at 66% 55%, #000 ${r * 0.55}%, transparent ${r}%)`;
    glow.current!.style.opacity = String(blink * (0.25 + soft(part(p, 0.4, 0.85)) * 0.75)); setOn(p >= 0.4);
  }, true);
  const say = (show: boolean, a: string, b: string, h?: string) => <div inert={!show} className={cn('col-start-1 row-start-1 transition-[opacity,translate] duration-700', show ? 'delay-200' : 'translate-y-5 opacity-0')}>{h ? <h2 id={h} className={cn(title, 'text-white')}>{t(a)}</h2> : <p className={cn(title, 'text-white/85')}>{t(a)}</p>}<p className="mt-3 max-w-md text-base text-white/85 md:mt-5">{t(b)}</p></div>;
  return <Scene box={box} id="light" tall={280} className="on-navy bg-[#05080f]"><span ref={glow} aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_74%_52%,#c8792f,#5a2f10_45%,#1d0f06_85%)] opacity-0" />
    <div className="absolute inset-x-0 top-0 h-[62%] md:inset-y-0 md:left-[46%] md:h-full [mask-image:linear-gradient(to_bottom,#000_60%,transparent)] md:[mask-image:linear-gradient(to_right,transparent,#000_32%)]">{(['lamp-off', 'lamp-on'] as const).map((n) => <img key={n} ref={n === 'lamp-on' ? lit : undefined} src={photo(n)} alt="" loading="lazy" className={cn('absolute inset-0 size-full object-cover', n === 'lamp-on' && 'opacity-0')} style={{ objectPosition: '60% 58%' }} />)}</div>
    <div className="wrap relative flex h-full flex-col justify-end pb-24 md:justify-center md:pb-0"><div className="grid md:max-w-[52%]">{say(!on, 'No light at home?', 'A switch, a fuse or the wiring. You do not have to find out alone.')}{say(on, 'An electrician brings it back', 'Someone from your area comes with the tools, finds the fault and repairs it.', 'light')}</div><More to={toGroup(FIX)} className="mt-2 self-start text-gold hover:text-white md:mt-5">{t('Book an electrician')}</More></div>
  </Scene>;
}
