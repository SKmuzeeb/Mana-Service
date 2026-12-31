import { Logo } from '@/components/logo';
import { useT } from '@/lib/i18n';

/** Our logo for the peacock bar. `app` puts the name of the app beside it, clearly, as on the app's icon. */
export function Brand({ note, app }: { note?: string; app?: string }) {
  const t = useT();
  return <span className="flex items-center gap-2.5"><Logo height={42} light className="block" />{app ? <span className="block w-fit whitespace-nowrap rounded-[5px] bg-gold px-1.5 text-[10.5px] font-bold uppercase leading-[18px] tracking-[0.06em] text-gold-ink">{t(app)}</span> : note && <span className="block whitespace-nowrap border-l border-white/25 pl-2.5 text-[12px] font-medium text-gold max-sm:hidden">{t(note)}</span>}</span>;
}
export const goldButton = 'bg-gold text-gold-ink hover:bg-gold-hover';
