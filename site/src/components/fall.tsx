import { useEffect, useRef } from 'react';
import { ArrowRight } from '@/components/pictures';
import { Link } from 'react-router';
import { LogoMark } from '@/components/logo';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { photo, toGroup } from '~/lib/company';
import { calm } from './motion';
import { title } from './scenes';

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n)), soft = (t: number, a: number, b: number) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); }, rad = (d: number) => (d * Math.PI) / 180;
/** Of each picture: half its height when it lies on the table, the width of its shadow (both as a part of its longest side), and how freely it rolls. */
const KIND: Record<string, [number, number, number]> = { tomato: [0.43, 0.8, 1], potato: [0.44, 0.84, 0.9], onion: [0.46, 0.84, 0.9], capsicum: [0.45, 0.84, 0.9], lemon: [0.33, 0.86, 0.5], carrot: [0.09, 0.96, 0.12], brinjal: [0.17, 0.92, 0.12], aubergine: [0.13, 0.94, 0.12], pepper: [0.48, 0.66, 0.7], apple: [0.45, 0.8, 0.95] };
// In the order they leave the bag: name, longest side, where it comes to rest across the table, how near it lies, its turn at rest.
const FALL: [string, number, number, number, number][] = [
  ['tomato', 124, 0.3, 0.1, 0], ['potato', 134, 0.52, 0.05, 14], ['onion', 134, 0.09, 0.22, -10], ['capsicum', 146, 0.41, 0.5, 12], ['carrot', 270, 0.21, 0.72, -5], ['lemon', 98, 0.6, 0.42, -6], ['pepper', 156, 0.68, 0.08, 2], ['brinjal', 250, 0.86, 0.3, 28],
  ['tomato', 116, 0.055, 0.82, -8], ['apple', 126, 0.77, 0.66, 4], ['potato', 118, 0.36, 0.96, 62], ['aubergine', 220, 0.62, 0.9, 98], ['onion', 122, 0.94, 0.78, 12], ['tomato', 112, 0.49, 0.99, 10], ['lemon', 90, 0.83, 1, 20],
];
const NAMES = [...new Set(FALL.map((f) => f[0]))], POUR = 1, EACH = 0.17, OVER = POUR + FALL.length * EACH + 4;

/** Vegetables fall out of a paper bag, bounce, roll and come to rest on the table. They always stay clear of the words. */
export function Basket() {
  const t = useT(), stage = useRef<HTMLDivElement>(null), bag = useRef<HTMLDivElement>(null), far = useRef<HTMLCanvasElement>(null), near = useRef<HTMLCanvasElement>(null), words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const s = stage.current!, one = document.createElement('canvas'), pen = one.getContext('2d')!, pics: Record<string, HTMLImageElement> = {};
    let began = 0, frame = 0, seen = false;
    const draw = (now: number) => {
      const W = s.clientWidth, H = s.clientHeight, dpr = Math.min(2, devicePixelRatio || 1), wide = W >= 768, u = clamp(Math.min(W / 1300, H / 760), 0.5, 1.15), time = calm() ? OVER : (now - began) / 1000, G = H * 3.4;
      const [back, front] = [far, near].map((r) => { const c = r.current!; if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); } const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); return g; }) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
      const box = words.current!.getBoundingClientRect(), at = s.getBoundingClientRect(), right = box.right - at.left, below = box.bottom - at.top + 16;
      // The bag swings in, tips over, trembles while it empties and swings back a little.
      const come = soft(time, 0, 0.7), tip = soft(time, 0.45, 1.15), end = soft(time, POUR + FALL.length * EACH + 0.2, OVER - 2), shake = tip * (1 - end) * Math.sin(time * 34) * 1.7;
      const bx = Math.max(W * (wide ? 0.77 : 0.64), wide ? right + 190 * u : 0), by = (wide ? H * 0.3 : Math.max(H * 0.42, below + 118 * u)) - (1 - come) * H * 0.35, turn = -10 - tip * 114 + end * 16 + shake;
      bag.current!.style.transform = `translate3d(${bx}px, ${by}px, 0) translate(-50%, -50%) rotate(${turn}deg) scale(${u})`; bag.current!.style.opacity = String(come);
      const mx = bx + Math.sin(rad(-124)) * 96 * u, my = by - Math.cos(rad(-124)) * 96 * u, top = H * (wide ? 0.72 : 0.7), bottom = H * (wide ? 0.94 : 0.85);
      const list = FALL.map(([name, size, land, depth, rest], i) => {
        const [half, wideness, rolls] = KIND[name]!, k = (0.86 + depth * 0.24) * u, L = size * k, h = half * L, w = wideness * L, x3 = clamp(W * land, w * 0.52, W - w * 0.52), left = wide && x3 - w / 2 < right;
        // What rests under the words lies low enough to leave them free, and only bounces as high as there is room.
        const floor = Math.max(top + depth * (bottom - top), left ? Math.min(below + 2 * h + 6, H - 6) : 0), D = floor - h - my, room = left ? Math.max(0, floor - 2 * h - below) : Infinity, clear = wide ? right + L * 0.55 : 0;
        const x0 = Math.max(mx + (x3 - mx) * 0.3, left ? Math.min(clear, mx) : 0), x1 = Math.max(x0 + (x3 - x0) * 0.4, left ? Math.min(clear, x0) : 0), x2 = x1 + (x3 - x1) * 0.42, xr = x1 + (x3 - x1) * 0.62;
        const highs = [D * (0.15 + (i % 3) * 0.025), Math.min(D * 0.045, room), Math.min(D * 0.012, room)], T = [Math.sqrt((2 * D) / G), ...highs.map((q) => 2 * Math.sqrt((2 * q) / G)), 0.45 + Math.abs(x3 - xr) / (W * 0.55)], go = time - POUR - i * EACH;
        if (go < 0) return null;
        let q = go, step = 0; while (step < 4 && q > T[step]!) q -= T[step++]!;
        const f = clamp(q / (T[step] || 1)), hop = step > 0 && step < 4 ? 4 * f * (1 - f) * highs[step - 1]! : 0, y = step ? floor - h - hop : my + D * f * f, x = step === 0 ? mx + (x0 - mx) * f : step === 1 ? x0 + (x1 - x0) * f : step === 2 ? x1 + (x2 - x1) * f : step === 3 ? x2 + (xr - x2) * f : xr + (x3 - xr) * (1 - (1 - f) ** 2);
        const turned = rad(rest) + ((x - x3) / (L * 0.45)) * rolls + (step ? 0 : (1 - f) * (i % 2 ? 1.6 : -1.3)) + (step === 1 ? Math.sin(f * Math.PI) * 0.12 * (i % 2 ? 1 : -1) : 0);
        return { name, L, w, x, y, floor, high: clamp((floor - h - y) / (H * 0.45)), turned, young: step === 0 && f < 0.3, grow: step ? 1 : 0.8 + 0.2 * clamp(f * 3) };
      }).filter((v) => v !== null).sort((a, b) => a.floor - b.floor);
      // A dark line where it touches the table, and a longer soft shadow away from the window.
      const oval = (x: number, y: number, a: number, b: number, dark: number) => { front.save(); front.translate(x, y); front.scale(a, b); const r = front.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, `rgb(58 30 8 / ${dark})`); r.addColorStop(0.5, `rgb(58 30 8 / ${dark * 0.55})`); r.addColorStop(1, 'rgb(58 30 8 / 0)'); front.fillStyle = r; front.fillRect(-1, -1, 2, 2); front.restore(); };
      for (const v of list) { const c = 1 - v.high * 0.85, z = 1 + v.high * 0.8; oval(v.x + v.L * 0.2 + v.high * 70 * u, v.floor - v.L * 0.035, v.w * 0.74 * z, v.L * 0.15 * z, 0.4 * c); oval(v.x, v.floor - 1, v.w * 0.47, v.L * 0.06, 0.85 * c * c * c); }
      for (const v of list) {
        const pic = pics[v.name]; if (!pic?.naturalWidth) continue;
        const L = v.L * v.grow, m = Math.max(pic.naturalWidth, pic.naturalHeight), pw = (L * pic.naturalWidth) / m, ph = (L * pic.naturalHeight) / m, S = Math.ceil(Math.hypot(pw, ph) * dpr) + 4;
        one.width = S; one.height = S; pen.translate(S / 2, S / 2); pen.scale(dpr, dpr); pen.rotate(v.turned); pen.imageSmoothingQuality = 'high'; pen.drawImage(pic, -pw / 2, -ph / 2, pw, ph);
        // The light of the room stays above, however the thing turns.
        pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalCompositeOperation = 'source-atop'; const e = (v.L * KIND[v.name]![0] * dpr) , l = pen.createLinearGradient(S / 2 - e * 0.35, S / 2 - e, S / 2 + e * 0.35, S / 2 + e); l.addColorStop(0, 'rgb(255 246 224 / 0.16)'); l.addColorStop(0.45, 'rgb(90 45 10 / 0)'); l.addColorStop(1, 'rgb(66 28 4 / 0.42)'); pen.fillStyle = l; pen.fillRect(0, 0, S, S);
        (v.young ? back : front).drawImage(one, v.x - S / 2 / dpr, v.y - S / 2 / dpr, S / dpr, S / dpr);
      }
      frame = seen && time < OVER ? requestAnimationFrame(draw) : 0;
    };
    const again = () => { if (began && !frame) frame = requestAnimationFrame(draw); };
    for (const n of NAMES) { const p = new Image(); p.onload = again; p.src = photo(`cut/${n}`); pics[n] = p; }
    // It starts when half of the scene is on the screen, and is ready to start again once it has left.
    const o = new IntersectionObserver(([e]) => { seen = e!.isIntersecting; if (!seen) began = 0; else if (!began && e!.intersectionRatio > 0.5) { began = performance.now(); } again(); }, { threshold: [0, 0.5, 0.55] });
    o.observe(s); addEventListener('resize', again);
    return () => { cancelAnimationFrame(frame); o.disconnect(); removeEventListener('resize', again); };
  }, []);
  return <section aria-labelledby="basket" className="relative h-[190svh] bg-[#fdf8f0]"><div ref={stage} className="sticky top-0 h-svh overflow-hidden bg-[linear-gradient(180deg,#fdf8f0,#f8ebd8_58%,#ecd5b6_59%,#f3e1c8)]">
    <span aria-hidden className="absolute inset-0 bg-[linear-gradient(112deg,transparent_18%,rgb(255_255_255_/_0.55)_19%_30%,transparent_31%_34%,rgb(255_255_255_/_0.45)_35%_46%,transparent_47%)] blur-md" /><span aria-hidden className="absolute inset-x-0 top-[59%] h-24 bg-gradient-to-b from-[#b98a58]/30 to-transparent" />
    <canvas ref={far} aria-hidden className="absolute inset-0 size-full" />
    <div ref={bag} aria-hidden className="absolute left-0 top-0 w-[230px] opacity-0 will-change-transform [filter:drop-shadow(26px_34px_22px_rgb(88_48_14_/_0.34))]">
      <span className="absolute inset-x-[5%] -top-[3.5%] h-[14%] bg-[linear-gradient(#a06a35,#4d2c10)]" /><span className="relative block [clip-path:polygon(0_2%,4%_0,8%_2%,12%_0,16%_2%,20%_0,24%_2%,28%_0,32%_2%,36%_0,40%_2%,44%_0,48%_2%,52%_0,56%_2%,60%_0,64%_2%,68%_0,72%_2%,76%_0,80%_2%,84%_0,88%_2%,92%_0,96%_2%,100%_0,98%_100%,2%_100%)]"><img src={photo('cut/bag')} alt="" className="w-full" />
        <span className="absolute inset-0 bg-[linear-gradient(90deg,rgb(74_38_8_/_0.62),rgb(74_38_8_/_0.34)_15%,rgb(74_38_8_/_0.05)_16%,transparent_60%,rgb(74_38_8_/_0.32))] mix-blend-multiply" /><span className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-[#4a2608]/35 to-transparent mix-blend-multiply" /></span>
      <span className="absolute inset-x-0 left-[14%] top-[34%] grid justify-items-center gap-2 opacity-95"><LogoMark size={80} /><span className="text-[27px] font-semibold tracking-tight text-[#004b60]">Homiwell</span></span></div>
    <canvas ref={near} aria-hidden className="absolute inset-0 size-full" />
    <div className="wrap pointer-events-none relative pt-24 md:pt-[15svh]"><div ref={words} className="w-fit md:max-w-[50%]"><h2 id="basket" className={cn(title, 'text-brand')}>{t('Straight from the shop to your kitchen')}</h2><p className="mt-3 max-w-sm text-sm text-ink-soft max-md:hidden md:mt-5 md:text-base">{t('Tomatoes, onions, carrots, brinjals and fruit. You choose them, and someone brings them to your door.')}</p><Link to={toGroup('veggies')} className="pointer-events-auto mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand hover:text-bronze md:mt-3">{t('Order vegetables')}<ArrowRight className="size-4" /></Link></div></div>
  </div></section>;
}
