import { LogoMark } from '@/components/logo';
import { useT } from '@/lib/i18n';

/** Our bag and name for the peacock bar. `app` puts the name of the app under it, clearly, as on the app's icon. */
export function Brand({ note, app }: { note?: string; app?: string }) {
  const t = useT();
  return <span className="flex items-center gap-2.5"><LogoMark size={40} plain /><span className="leading-tight"><span className="block text-[20px] font-bold leading-[1.15] tracking-[-0.02em] text-white">Homiwell</span>{app ? <span className="mt-0.5 block w-fit whitespace-nowrap rounded-[5px] bg-gold px-1.5 text-[10.5px] font-bold uppercase leading-[16px] tracking-[0.06em] text-gold-ink">{t(app)}</span> : note && <span className="block whitespace-nowrap text-[11.5px] font-medium text-gold max-[379px]:hidden">{t(note)}</span>}</span></span>;
}
export const goldButton = 'bg-gold text-gold-ink hover:bg-gold-hover';
