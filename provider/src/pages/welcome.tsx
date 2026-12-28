import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Muggu } from '@/components/ui/display';
import { useT } from '@/lib/i18n';
import { useConfig, useTitle } from '@/public/shell';
import { goldButton } from '@/public/brand';
import { TwoLinks } from '@/public/two-links';

const STEPS = [['Apply with your email and mobile number', 'Tell us what you do and where you work.'], ['We review your application', 'Our office checks your details and approves you.'], ['Get jobs near you', 'See the address, start the job and finish it with the code from the customer.']];
export default function Welcome() {
  const t = useT(), c = useConfig(); useTitle(t('For providers'));
  return <><section className="relative overflow-hidden rounded-b-[28px] bg-brand"><div aria-hidden className="absolute inset-y-0 right-0 w-1/2 text-gold/20 [mask-image:linear-gradient(to_left,black,transparent)]"><Muggu cell={64} /></div>
    <div className="wrap relative py-14 md:py-20"><h1 className="max-w-xl text-[32px] font-semibold leading-tight tracking-tight text-white md:text-[42px]">{t('Work with {name}', { name: c?.businessName ?? 'Homiwell' })}</h1><p className="mt-4 max-w-md text-base text-[#cfd3da]">{t('Get repair, cleaning and home service jobs in your area. We find the customers, you do the work.')}</p>
      <div className="mt-7 flex flex-wrap gap-3"><Button asChild size="lg" className={goldButton}><Link to="/sign-up">{t('Apply now')}</Link></Button><Button asChild size="lg" variant="outline" className="border-white/30 bg-transparent text-white hover:border-white/60 hover:bg-white/10"><Link to="/sign-in">{t('Sign in')}</Link></Button></div></div></section>
    <section className="wrap pt-12"><h2 className="text-xl font-semibold tracking-tight">{t('How it works')}</h2><ol className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">{STEPS.map(([a, b], i) => <li key={a} className="border-t-2 border-bronze pt-4"><p className="tnum text-sm font-medium text-bronze">{i + 1}</p><h3 className="mt-1 text-base font-semibold">{t(a!)}</h3><p className="mt-1 text-sm text-muted">{t(b!)}</p></li>)}</ol></section><TwoLinks /></>;
}
