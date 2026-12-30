import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { ABOVE, ALONE, band, CREAM, MANGO, MARK, MARK_RATIO, mark, PEACOCK, type Shape, TILE, WORD, WORD_RATIO, word } from './logo-shapes';

const Shapes = ({ of, ink }: { of: Shape[]; ink: string }) => of.map((s) => <path key={s.k} className={`logo-${s.k}`} d={s.d} fill={s.accent ? MANGO : ink} />);
/** Our name on two lines, on its tile, for small spaces. `plain` leaves the tile away, for our peacock bars. `app` adds the band with the name of that app. */
export function LogoMark({ size = 32, plain, app }: { size?: number; plain?: boolean; app?: keyof typeof band }) {
  if (plain) return <svg viewBox={MARK} width={size * MARK_RATIO} height={size} aria-hidden className="shrink-0"><Shapes of={mark} ink={CREAM} /></svg>;
  const b = app && band[app];
  return <svg viewBox={TILE} width={size} height={size} aria-hidden className="shrink-0" style={{ borderRadius: size * 0.227 }}><rect width="512" height="512" fill={PEACOCK} /><g transform={b ? ABOVE : ALONE}><Shapes of={mark} ink={CREAM} /></g>{b && <><path d="M0 342H512V512H0Z" fill={b.fill} /><path d={b.d} fill={b.ink} /></>}</svg>;
}
/** The full logo: our name on one line. `light` is for our peacock bars. */
export const Logo = ({ height = 40, light, className }: { height?: number; light?: boolean; className?: string }) => <svg viewBox={WORD} width={height * WORD_RATIO} height={height} role="img" aria-label="Homiwell" className={cn('shrink-0', className)}><Shapes of={word} ink={light ? CREAM : PEACOCK} /></svg>;
/** Shown while a page loads. It looks like the first paint in `brand/splash.ts`, which also holds its styles. */
export const BrandLoader = () => { const t = useT(); return <div role="status" className="brand-loader brand-loader-in grid min-h-[60vh] place-content-center"><Logo height={48} /><p>{t('We make your home happy')}</p><i /></div>; };
