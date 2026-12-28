import { LogoMark } from '@/components/logo';
import { useT } from '@/lib/i18n';

/** Our logo on a light tile and the name in white, for the dark blue bar. */
export function Brand({ note }: { note: string }) {
  const t = useT();
  return <span className="flex items-center gap-2.5"><span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-[#fcf9f5]"><LogoMark size={27} /></span><span className="leading-tight"><span className="block text-[19px] font-semibold tracking-tight text-white">Homiwell</span><span className="block whitespace-nowrap text-[11.5px] font-medium text-gold max-[379px]:hidden">{t(note)}</span></span></span>;
}
export const goldButton = 'bg-gold text-gold-ink hover:bg-gold-hover';
