import { Logo } from '@/components/logo';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Our logo for the sage bar, or `dark` for a light one. `app` puts the name of the app beside it, clearly, as on the app's icon. */
export function Brand({ note, app, dark }: { note?: string; app?: string; dark?: boolean }) {
  const t = useT();
  return <span className="flex items-center gap-2.5"><Logo height={42} light={!dark} className="block" />{app ? <span className="block w-fit whitespace-nowrap rounded-[5px] bg-gold px-1.5 text-[10.5px] font-bold uppercase leading-[18px] tracking-[0.06em] text-gold-ink">{t(app)}</span> : note && <span className={cn('block whitespace-nowrap border-l pl-2.5 text-[12px] font-medium max-sm:hidden', dark ? 'border-brand/30 text-brand' : 'border-white/25 text-gold')}>{t(note)}</span>}</span>;
}
export const goldButton = 'bg-gold-bright text-[#2a1a00] hover:bg-[#ffae42]';
