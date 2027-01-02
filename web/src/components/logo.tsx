import { useId } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ABOVE, ALONE, band, GLOW, HALO, NAME, name, onLight, onSage, RATIO, SOFT, TILE } from './logo-shapes';

function Name({ light, halo }: { light?: boolean; halo?: boolean }) {
  const id = useId(), c = light ? onSage : onLight;
  return <><defs><linearGradient id={id} x2="0" y2="1">{GLOW.map((g) => <stop key={g.at} offset={g.at} stopColor={g.color} stopOpacity={g.opacity} />)}</linearGradient>{halo && <radialGradient id={`${id}h`}>{HALO.stops.map((g) => <stop key={g.at} offset={g.at} stopColor={g.color} stopOpacity={g.opacity} />)}</radialGradient>}</defs>{halo && <ellipse cx={HALO.cx} cy={HALO.cy} rx={HALO.rx} ry={HALO.ry} fill={`url(#${id}h)`} />}{name.map((s) => { const ink = s.tone === 'light' ? `url(#${id})` : c[s.tone]; return <path key={s.k} className={`logo-${s.k}`} d={s.d} fill={s.line && s.tone !== 'mango' ? 'none' : ink} stroke={s.line ? ink : undefined} strokeWidth={s.line} strokeLinecap="round" strokeLinejoin="round" />; })}</>;
}
/** Our name on its tile. `plain` leaves the tile away, for our sage bars. `app` adds the band with the name of that app. */
export function LogoMark({ size = 32, plain, app }: { size?: number; plain?: boolean; app?: keyof typeof band }) {
  if (plain) return <svg viewBox={NAME} width={size * RATIO} height={size} aria-hidden className="shrink-0"><Name light /></svg>;
  const b = app && band[app];
  return <svg viewBox={TILE} width={size} height={size} aria-hidden className="shrink-0" style={{ borderRadius: size * 0.227 }}><rect width="512" height="512" fill={SOFT} /><g transform={b ? ABOVE : ALONE}><Name halo /></g>{b && <><path d="M0 342H512V512H0Z" fill={b.fill} /><path d={b.d} fill={b.ink} /></>}</svg>;
}
/** The full logo. `light` is for our sage bars. */
export const Logo = ({ height = 40, light, className }: { height?: number; light?: boolean; className?: string }) => <svg viewBox={NAME} width={height * RATIO} height={height} role="img" aria-label="Shaan" className={cn('shrink-0', className)}><Name light={light} /></svg>;
/** Shown while a page loads. It looks like the first paint in `brand/splash.ts`, which also holds its styles. */
export const BrandLoader = () => { const t = useT(); return <div role="status" className="brand-loader brand-loader-in grid min-h-[60vh] place-content-center"><Logo height={110} /><p>{t('We make your home happy')}</p><i /></div>; };
