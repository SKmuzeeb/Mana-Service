import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ABOVE, BAG, bag, band, FULL, FULL_W, name, PEACOCK, TILE } from './logo-shapes';

const Bag = () => bag.map((s) => <path key={s.k} className={`logo-${s.k}`} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.line} strokeLinejoin="round" strokeLinecap="round" />);
/** The bag on its tile, for small spaces. `plain` leaves the tile away, for our peacock bars. `app` adds the band with the name of that app. */
export function LogoMark({ size = 32, plain, app }: { size?: number; plain?: boolean; app?: keyof typeof band }) {
  if (plain) return <svg viewBox={BAG} width={size * 344 / 396} height={size} aria-hidden className="shrink-0"><Bag /></svg>;
  const b = app && band[app];
  return <svg viewBox={TILE} width={size} height={size} aria-hidden className="shrink-0" style={{ borderRadius: size * 0.227 }}><rect width="512" height="512" fill={PEACOCK} />{b ? <><g transform={ABOVE}><Bag /></g><path d="M0 342H512V512H0Z" fill={b.fill} /><path d={b.d} fill={b.ink} /></> : <Bag />}</svg>;
}
/** The full logo: the tile and our name. */
export const Logo = ({ height = 40, className }: { height?: number; className?: string }) => <svg viewBox={FULL} width={height * FULL_W / 512} height={height} role="img" aria-label="Homiwell" className={cn('shrink-0', className)}><rect width="512" height="512" rx="116" fill={PEACOCK} /><Bag /><path d={name} fill={PEACOCK} /></svg>;
/** Shown while a page loads. It looks like the first paint in `brand/splash.ts`, which also holds its styles. */
export const BrandLoader = () => { const t = useT(); return <div role="status" className="brand-loader brand-loader-in grid min-h-[60vh] place-content-center"><Logo height={64} /><p>{t('We make your home happy')}</p><i /></div>; };
