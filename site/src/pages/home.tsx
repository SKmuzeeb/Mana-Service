import { ArrowRight, Bike, House, Search } from '@/components/pictures';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { qs } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { goldButton } from '@/public/brand';
import { inApp } from '@/public/get-app';
import { Daily } from '~/components/daily';
import { Day } from '~/components/day';
import { Roof, Seen, useScrolled } from '~/components/motion';
import { Order } from '~/components/order';
import { Cool, Light, Wipe } from '~/components/scenes';
import { ComingSoon, DetectButton, PlaceField } from '~/components/place';
import { APPS, FACTS, NAMES, photo, STEPS, toGroup, WORK } from '~/lib/company';
import { usePlace, useTitle } from '~/lib/site';

const big = 'text-[30px] font-semibold leading-[1.12] tracking-[-0.025em] md:text-[44px] [html:lang(hi)_&]:leading-[1.3] [html:lang(te)_&]:leading-[1.34]';
export default function Home() {
  const t = useT(); useTitle(t('Home services in Macherla and Manikonda'));
  return <><Hero /><section className="wrap py-10 md:py-16"><Daily /></section><Names /><Order /><Day /><Work /><Cool /><Wipe /><Light /><About /><How />{!inApp && <Apps />}<End /></>;
}
function Hero() {
  const t = useT(), go = useNavigate(), { soon } = usePlace(), [term, setTerm] = useState('');
  const search = (e: FormEvent) => { e.preventDefault(); go(`/services${qs({ search: term.trim() })}`); };
  return <><section className="relative overflow-hidden bg-[linear-gradient(180deg,#d7ebdf,#f1f7f3)]">
    <div className="wrap relative grid items-center gap-9 py-9 md:py-14 lg:grid-cols-[minmax(0,1fr)_480px] lg:gap-14">
      <div className="min-w-0"><h1 className="max-w-xl whitespace-pre-line text-[38px] font-semibold leading-[1.12] tracking-[-0.03em] text-ink md:text-[60px] [html:lang(hi)_&]:text-[32px] [html:lang(hi)_&]:leading-[1.35] [html:lang(te)_&]:text-[30px] [html:lang(te)_&]:leading-[1.4] md:[html:lang(hi)_&]:text-[46px] md:[html:lang(te)_&]:text-[42px]"><span className="lift-in block">{t('You rest.\nWe’ll do the rest.')}</span></h1>
        <p className="lift-in mt-3 max-w-lg text-base text-ink-soft [animation-delay:.4s] md:mt-5">{t('Vegetables, milk and meat come to your door. For cleaning, repairs and house help, someone from your area comes home.')}</p>
        <form onSubmit={search} role="search" className="lift-in relative z-10 mt-7 grid gap-2 rounded-panel bg-white p-2 shadow-lift [animation-delay:.55s] md:grid-cols-[1fr_200px_auto]">
          <label className="relative"><span className="sr-only">{t('What do you need?')}</span><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-brand" /><input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('What do you need?')} className="h-control w-full rounded-control bg-transparent pl-9 pr-3 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-brand/30" /></label>
          <PlaceField /><Button type="submit" className={cn(goldButton, 'px-6')}>{t('Search')}</Button>
        </form><DetectButton className="mt-3" /></div>
      <div className="lift-in relative min-w-0 overflow-hidden rounded-b-[32px] rounded-t-[240px] shadow-lift [animation-delay:.3s]"><img src={photo('home')} alt="" fetchPriority="high" className="aspect-[5/4] w-full object-cover object-[62%_50%]" /><span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-10%,rgb(255_200_110_/_0.5),transparent_58%)]" /></div>
    </div></section>
    {soon && <div className="wrap pt-8 md:pt-10"><ComingSoon key={soon.latitude} soon={soon} /></div>}</>;
}
/** The names of what we do, passing by without an end. */
const Names = () => { const t = useT(); return <div aria-hidden className="overflow-hidden border-b bg-white py-4 md:py-5"><div className="run flex w-max hover:[animation-play-state:paused]">{[0, 1].map((k) => <span key={k} className="flex shrink-0">{NAMES.map((w) => <span key={w} className="flex items-center whitespace-nowrap text-[17px] font-semibold text-brand md:text-[20px]"><span className="px-5 md:px-7">{t(w)}</span><span className="size-1.5 rotate-45 bg-gold-bright" /></span>)}</span>)}</div></div>; };
function Work() {
  const t = useT();
  return <section className="wrap py-16 md:py-28" aria-labelledby="work"><Seen className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3"><h2 id="work" className={cn(big, 'max-w-2xl')}>{t('One company for the whole house')}</h2><Link to="/services" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand hover:text-bronze">{t('See all services')}<ArrowRight className="size-4" /></Link></Seen>
    <ul className="mt-7 grid gap-4 sm:grid-cols-2 md:mt-10 md:gap-5 lg:grid-cols-12">{WORK.map((w, i) => <Seen as="li" how="open" late={[0, 0.12, 0, 0.12, 0.24, 0, 0.12][i]} key={w.name} className={cn(w.wide, i === 0 && 'sm:max-lg:col-span-2')}><Link to={toGroup(w.group)} className="group relative block h-64 overflow-hidden rounded-[24px] md:h-80">
      <img src={photo(w.photo)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-[1400ms] ease-out group-hover:scale-110" style={{ objectPosition: w.photo === 'cook' ? '80% 30%' : w.photo === 'milk' ? '50% 75%' : undefined }} />
      <span className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-[#0b2a1c]/90 via-[#0b2a1c]/30 via-55% to-transparent p-5 md:p-6"><span className="flex items-center gap-2 text-[22px] font-semibold leading-tight text-white md:text-[26px]">{t(w.name)}<ArrowRight className="size-5 -translate-x-2 text-gold opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" /></span><span className="mt-1.5 max-w-md text-sm text-white/90">{t(w.text)}</span></span></Link></Seen>)}</ul></section>;
}
/** What we are, in one sentence that lights up word by word. */
function About() {
  const t = useT(), text = useRef<HTMLParagraphElement>(null), words = t('Shaan is a home services company from your own area. The electrician, the cleaner, the cook and the vegetable shop are people who live near you. We bring them together, so that your home gets help the same easy way every time.').split(' ');
  useScrolled(text, (p) => { const k = p * 1.25 * words.length; Array.from(text.current!.children).forEach((w, i) => { (w as HTMLElement).style.opacity = String(Math.min(1, Math.max(0.22, k - i))); }); });
  return <section id="about" className="wrap pt-20 md:pt-32" aria-labelledby="who"><h2 id="who" className="text-base font-semibold text-bronze">{t('About us')}</h2>
    <p ref={text} className="mt-4 text-[26px] font-semibold leading-[1.3] tracking-[-0.02em] text-brand md:text-[42px] md:leading-[1.22]">{words.map((w, i) => <span key={i}>{w} </span>)}</p>
    <dl className="mt-12 grid gap-x-14 md:mt-16 md:grid-cols-2">{FACTS.map(([a, b], i) => <Seen key={a} late={(i % 2) * 0.12} className="border-t border-line-strong py-5 md:py-6"><dt className="text-sm text-muted">{t(a)}</dt><dd className="mt-1 text-[18px] font-semibold leading-snug md:text-[20px]">{t(b)}</dd></Seen>)}</dl></section>;
}
/** From the booking to the finished work. Scrolling sends the rider along the road, and each stop lights up. */
function How() {
  const t = useT(), road = useRef<HTMLOListElement>(null), [at, setAt] = useState(-1), n = STEPS.length;
  useScrolled(road, (p) => { road.current!.style.setProperty('--go', String(p)); setAt(Math.floor(p * n - 0.02)); });
  return <section id="how" className="mt-20 bg-sand py-16 md:mt-32 md:py-24" aria-labelledby="steps"><div className="wrap"><h2 id="steps" className={cn(big, 'max-w-2xl')}>{t('From your phone to your door')}</h2>
    <ol ref={road} className="relative mt-10 grid gap-10 pl-16 md:mt-14 md:grid-cols-4 md:gap-8 md:pl-0 md:pt-20">
      <span aria-hidden className="absolute bottom-0 left-[21px] top-0 w-0.5 bg-gold md:inset-x-0 md:bottom-auto md:top-[21px] md:h-0.5 md:w-auto"><span className="absolute inset-0 origin-top bg-bronze [transform:scaleY(var(--go))] md:origin-left md:[transform:scaleX(var(--go))]" />
        <span className="absolute -left-[21px] top-[calc(var(--go)*(100%-44px))] grid size-11 place-items-center rounded-full bg-brand text-gold shadow-lift md:-top-[21px] md:left-[calc(var(--go)*(100%-44px))]">{at >= n - 1 ? <House className="size-5" /> : <Bike className="size-5" />}</span></span>
      {STEPS.map(([a, b], i) => <li key={a} className={cn('transition-opacity duration-500', i <= at ? '' : 'opacity-60')}><span className={cn('tnum text-[34px] font-semibold leading-none transition-colors duration-500', i <= at ? 'text-bronze' : 'text-line-hover')}>{i + 1}</span><h3 className="mt-3 text-[19px] font-semibold leading-snug">{t(a)}</h3><p className="mt-2 text-sm text-ink-soft">{t(b)}</p></li>)}
    </ol></div></section>;
}
function Apps() {
  const t = useT();
  return <section id="apps" className="wrap pt-20 md:pt-32" aria-labelledby="our-apps"><Seen><h2 id="our-apps" className={big}>{t('Three apps, one Shaan')}</h2><p className="mt-3 max-w-xl text-base text-muted max-md:hidden">{t('Point your phone camera at a code to get the app.')}</p></Seen>
    <ul className="mt-8 grid gap-5 md:mt-10 md:grid-cols-3">{APPS.map((a, i) => <Seen as="li" key={a.name} late={i * 0.12} className="flex flex-col overflow-hidden rounded-[24px] bg-white shadow-card"><span className="relative block h-48 overflow-hidden"><img src={photo(a.photo)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" style={{ objectPosition: a.focus }} /></span>
      <div className="flex flex-1 flex-col p-5 md:p-6"><p className="text-sm font-medium text-bronze">{t(a.who)}</p><h3 className="mt-1 text-[22px] font-semibold leading-tight">{a.name}</h3><p className="mt-2 text-sm text-muted">{t(a.text)}</p>
        <div className="mt-auto flex items-end justify-between gap-4 pt-6"><Button asChild variant="outline"><a href={a.to}>{t('Get the app')}<ArrowRight /></a></Button><QRCodeSVG value={location.origin + a.to} size={84} level="M" fgColor="#2F7A5A" title={`${a.name}: ${location.origin}${a.to}`} className="max-md:hidden" /></div></div></Seen>)}</ul></section>;
}
/** The roof is drawn when somebody gets here. */
function End() {
  const t = useT(), box = useRef<HTMLElement>(null);
  useScrolled(box, (p) => box.current!.style.setProperty('--draw', String(1 - Math.min(1, p * 1.3))));
  return <section ref={box} className="relative mt-20 overflow-hidden bg-[linear-gradient(180deg,#e0f0e6,#cbe4d5)] py-20 text-center md:mt-32 md:py-32"><Roof className="-bottom-1 left-1/2 w-[1300px] max-w-none -translate-x-1/2 text-brand/35 [&_path]:![animation:none] [&_path]:[stroke-dashoffset:var(--draw)]" />
    <Seen className="wrap relative"><h2 className={cn(big, 'mx-auto max-w-2xl text-brand md:text-[52px]')}>{t('What does your home need today?')}</h2><div className="mt-8 flex flex-wrap justify-center gap-3"><Button asChild size="lg"><Link to="/services">{t('See all services')}<ArrowRight /></Link></Button><Button asChild size="lg" variant="outline" className="border-brand/40 bg-transparent"><Link to="/contact">{t('Contact us')}</Link></Button></div></Seen></section>;
}
