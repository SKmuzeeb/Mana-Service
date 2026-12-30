import { Logo } from '@/components/logo';
import { useT } from '@/lib/i18n';

/** Our logo for the peacock bar. `app` puts the name of the app under it, clearly, as on the app's icon. */
export function Brand({ note, app }: { note?: string; app?: string }) {
  const t = useT();
  return <span className="flex items-center"><span className="leading-tight"><span className="block"><Logo height={25} light className="-ml-0.5 block" /></span>{app ? <span className="mt-1 block w-fit whitespace-nowrap rounded-[5px] bg-gold px-1.5 text-[10.5px] font-bold uppercase leading-[16px] tracking-[0.06em] text-gold-ink">{t(app)}</span> : note && <span className="mt-0.5 block whitespace-nowrap text-[11.5px] font-medium text-gold max-[379px]:hidden">{t(note)}</span>}</span></span>;
}
export const goldButton = 'bg-gold text-gold-ink hover:bg-gold-hover';
