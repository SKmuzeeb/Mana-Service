import { ArrowRight } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n';
import { inApp } from './get-app';
import { useConfig } from './shell';

const LINKS = [
  ['customer', 'For customers', 'Book a repair, cleaning or home help and see who is coming.', 'Book a service'],
  ['provider', 'For providers', 'Get jobs in your area and manage them from your phone.', 'Find work'],
] as const;
/** The two ways into Seva Connect, each with a code to scan from another phone. */
export function TwoLinks() {
  const t = useT(), sites = useConfig()?.sites;
  if (inApp || !sites) return null;
  return <section className="wrap pt-16" aria-labelledby="links"><h2 id="links" className="text-[22px] font-semibold">{t('Scan to open Seva Connect')}</h2><p className="mt-1 text-sm text-muted">{t('Point your phone camera at a code, or share it with someone.')}</p>
    <ul className="mt-5 grid gap-4 md:grid-cols-2">{LINKS.map(([k, title, text, action]) => { const to = k === 'provider' ? `${sites[k]}/` : sites[k];
      return <li key={k} className="flex flex-col gap-5 rounded-panel bg-brand-soft p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="shrink-0 self-start rounded-[12px] bg-white p-3"><QRCodeSVG value={to} size={132} level="M" fgColor="#17251B" title={`${t(title)}: ${to}`} /></div>
        <div className="min-w-0"><h3 className="text-lg font-semibold text-brand-deep">{t(title)}</h3><p className="mt-1 text-sm text-[#3f5546]">{t(text)}</p><p className="mt-2 break-all text-xs text-[#4f6456]">{to.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
          <Button asChild variant="outline" className="mt-4"><a href={k === 'customer' ? `${to}/services` : to}>{t(action)}<ArrowRight /></a></Button></div></li>; })}</ul></section>;
}
