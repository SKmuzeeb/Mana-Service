import { ArrowRight, Bike, House, ShoppingBasket, Store } from '@/components/pictures';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { photo, toGroup } from '~/lib/company';
import { Seen } from './motion';
import { title } from './scenes';

const ITEMS = [['tomato', 'Tomato', '1 kg'], ['onion', 'Onion', '1 kg'], ['potato', 'Potato', '1 kg'], ['carrot', 'Carrot', '500 g'], ['brinjal', 'Brinjal', '500 g'], ['capsicum', 'Capsicum', '250 g']] as const;
const STEPS = [[ShoppingBasket, 'Order placed'], [Store, 'Packed'], [Bike, 'On the way'], [House, 'At your door']] as const;
/** An order fills up item by item, and then goes from the shop to the door. */
export function Order() {
  const t = useT();
  return <section aria-labelledby="order" className="bg-[linear-gradient(180deg,#fffaf0,#f8f6f2)] py-16 md:py-28"><div className="wrap grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)] lg:gap-14">
    <Seen><h2 id="order" className={cn(title, 'text-brand lg:text-[48px] xl:text-[60px]')}>{t('Straight from the shop to your kitchen')}</h2><p className="mt-4 max-w-md text-base text-ink-soft md:mt-6 md:text-lg">{t('Tomatoes, onions, carrots, brinjals and fruit. You choose them, and someone brings them to your door.')}</p><Link to={toGroup('veggies')} className="mt-3 inline-flex min-h-11 items-center gap-2 text-base font-semibold text-brand hover:text-bronze">{t('Order vegetables')}<ArrowRight className="size-4" /></Link></Seen>
    <Seen className="rounded-[28px] bg-white p-4 shadow-lift md:p-7"><div aria-hidden>
      <ul className="grid grid-cols-3 gap-2.5 md:gap-4">{ITEMS.map(([pic, name, much], i) => <li key={pic} className="put rounded-[18px] bg-[#fdf5e8] px-2 pb-3 pt-2 text-center" style={{ '--late': `${0.3 + i * 0.22}s` } as CSSProperties}>
        <span className="relative block aspect-[5/4]"><img src={photo(`cut/${pic}`)} alt="" loading="lazy" className="absolute inset-[9%] size-[82%] object-contain [filter:drop-shadow(0_8px_7px_rgb(88_48_14_/_0.24))]" /></span><span className="block text-sm font-semibold leading-relaxed md:text-base">{t(name)}</span><span className="tnum block text-[13px] text-muted">{t(much)}</span></li>)}</ul>
      <ol className="relative mt-7 grid grid-cols-4 md:mt-9"><li className="absolute inset-x-[12.5%] top-[21px] h-[3px] rounded-full bg-[#eee7db]"><span className="fill block h-full rounded-full bg-gold-bright" /></li>
        {STEPS.map(([I, name], i) => <li key={name} className="relative flex flex-col items-center gap-2 text-center"><span className="reach grid size-11 place-items-center rounded-full border-[3px] border-white" style={{ '--late': `${1.8 + i * 1.1}s` } as CSSProperties}><I className="size-5" /></span><span className="px-1 text-[12.5px] font-medium leading-snug text-ink-soft md:text-sm">{t(name)}</span></li>)}</ol>
    </div></Seen></div></section>;
}
