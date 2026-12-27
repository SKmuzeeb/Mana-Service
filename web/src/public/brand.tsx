import { LogoMark } from '@/components/logo';
import { useT } from '@/lib/i18n';

/** Our logo in gold and the name in white, straight on the dark blue bar. */
export function Brand({ note }: { note: string }) {
  const t = useT();
  return <span className="flex items-center gap-2.5"><span aria-hidden className="shrink-0 [&_path]:fill-gold-bright"><LogoMark size={38} /></span><span className="leading-tight"><span className="block text-[19px] font-semibold tracking-tight text-white">Homiwell</span><span className="block whitespace-nowrap text-[11.5px] font-medium text-gold max-[379px]:hidden">{t(note)}</span></span></span>;
}
export const goldButton = 'bg-gold text-gold-ink hover:bg-gold-hover';
