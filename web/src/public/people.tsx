import bring from './people/bring.webp';
import clean from './people/clean.webp';
import cook from './people/cook.webp';
import rider from './people/rider.webp';
import home from './people/home.webp';
import repair from './people/repair.webp';
import { cn } from '@/lib/utils';
import './people.css';

/** Our people at work, the calm home they leave behind, and the one who brings the order. */
const CURVES = [
  { photos: [home, clean], className: 'mt-[18%]', wait: '0s' },
  { photos: [repair, cook], className: '', wait: '-2.5s' },
  { photos: [rider, bring], className: 'mt-[28%]', wait: '-1.2s' },
];
/** Photos under curves in the light of our lamp, for the free side of a page. `few` leaves one curve away. */
export function People({ few, className }: { few?: boolean; className?: string }) {
  return <div aria-hidden className={cn('flex items-start gap-4 xl:gap-5', className)}>{(few ? CURVES.slice(0, 2) : CURVES).map((c, i) => <div key={i} className={cn('people-in relative min-w-0 flex-1 overflow-hidden rounded-[50%_50%_26px_26px/30%_30%_26px_26px] bg-brand-soft shadow-[0_16px_32px_-12px_rgb(20_60_42_/_0.3)]', c.className)} style={{ animationDelay: `${i * 0.12}s` }}>
    <div className="aspect-[3/5]">{c.photos.map((p, n) => <img key={p} src={p} alt="" className={cn('absolute inset-0 size-full object-cover', p === home && 'object-[72%_50%]', n > 0 && 'people-turn')} style={n ? { animationDelay: c.wait } : undefined} />)}</div>
    <span className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-5%,rgb(255_200_110_/_0.4),transparent_52%)]" /></div>)}</div>;
}
