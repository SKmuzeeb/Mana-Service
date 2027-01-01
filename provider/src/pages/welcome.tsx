import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { People } from '@/public/people';
import { useT } from '@/lib/i18n';
import { useConfig, useTitle } from '@/public/shell';
import { goldButton } from '@/public/brand';
import { TwoLinks } from '@/public/two-links';

const STEPS = [['Apply with your email and mobile number', 'Tell us what you do and where you work.'], ['We review your application', 'Our office checks your details and approves you.'], ['Get jobs near you', 'See the address, start the job and finish it with the code from the customer.']];
export default function Welcome() {
  const t = useT(), c = useConfig(); useTitle(t('For providers'));
  return <><section className="bg-[linear-gradient(to_bottom,#D7EBDF,#F1F7F3)]"><div className="wrap grid items-center gap-10 py-10 md:grid-cols-[1.1fr_1fr] md:gap-14 md:py-14">
      <div><h1 className="max-w-xl text-[36px] font-semibold leading-[1.1] tracking-tight text-ink md:text-[50px]">{t('Work with {name}', { name: c?.businessName ?? 'Shaan' })}</h1><p className="mt-4 max-w-md text-base text-ink-soft md:text-lg">{t('Get repair, cleaning and home service jobs in your area. We find the customers, you do the work.')}</p>
      <div className="mt-7 flex flex-wrap gap-3"><Button asChild size="lg" className={goldButton}><Link to="/sign-up">{t('Apply now')}</Link></Button><Button asChild size="lg" variant="outline"><Link to="/sign-in">{t('Sign in')}</Link></Button></div></div>
      <People few className="mx-auto w-full max-w-[460px]" /></div></section>
    <section className="wrap pt-12"><h2 className="text-xl font-semibold tracking-tight">{t('How it works')}</h2><ol className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">{STEPS.map(([a, b], i) => <li key={a} className="border-t-2 border-bronze pt-4"><p className="tnum text-sm font-medium text-bronze">{i + 1}</p><h3 className="mt-1 text-base font-semibold">{t(a!)}</h3><p className="mt-1 text-sm text-muted">{t(b!)}</p></li>)}</ol></section><TwoLinks /></>;
}
