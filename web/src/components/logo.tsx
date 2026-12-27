import { useId } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { FULL, FULL_W, HEIGHT, INK, MARK_W, name, PIN, pin, type Shape } from './logo-shapes';

function Shapes({ of }: { of: Record<string, Shape> }) {
  const id = useId(), all = Object.entries(of);
  return <><defs>{all.map(([k, s]) => s.stops && <linearGradient key={k} id={id + k} gradientUnits="userSpaceOnUse" x1={s.line![0]} y1={s.line![1]} x2={s.line![2]} y2={s.line![3]}>{s.stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>)}</defs>
    {all.map(([k, s]) => <path key={k} className={`logo-${k}`} fillRule="evenodd" fill={s.stops ? `url(#${id + k})` : INK} d={s.d} />)}</>;
}
/** The house on its own, for small spaces. */
export const LogoMark = ({ size = 32 }: { size?: number }) => <svg viewBox={PIN} width={size * MARK_W / HEIGHT} height={size} aria-hidden className="shrink-0"><Shapes of={pin} /></svg>;
/** The full logo: house and name. */
export const Logo = ({ height = 40, className }: { height?: number; className?: string }) => <svg viewBox={FULL} width={height * FULL_W / HEIGHT} height={height} role="img" aria-label="Homiwell" className={cn('shrink-0', className)}><Shapes of={{ ...pin, ...name }} /></svg>;
/** Shown while a page loads. It looks like the first paint in `brand/splash.ts`, which also holds its styles. */
export const BrandLoader = () => { const t = useT(); return <div role="status" className="brand-loader brand-loader-in grid min-h-[60vh] place-content-center"><Logo height={64} /><p>{t('We make your home happy')}</p><i /></div>; };
