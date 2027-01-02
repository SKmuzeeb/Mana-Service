import { Clock } from '@/components/pictures';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/icons';
import { Rating, Skeleton } from '@/components/ui/display';
import { useT } from '@/lib/i18n';
import { cn, price } from '@/lib/utils';
import { duration } from '~/lib/site';
import { inBasket } from '~/lib/basket';
import type { Card } from '~/lib/types';
import { Step } from './basket';

/** A photo that fills its box, or the category icon on a soft background when there is none. */
export function Photo({ src, icon, className }: { src?: string | null; icon?: string | null; className?: string }) {
  return <span className={cn('grid place-items-center overflow-hidden bg-brand-soft text-brand', className)}>{src ? <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none" /> : <CategoryIcon name={icon} className="size-9" />}</span>;
}
export function ServiceCard({ s }: { s: Card }) {
  const t = useT();
  return <div className="flex h-full flex-col overflow-hidden rounded-panel bg-white shadow-card transition-shadow duration-200 hover:shadow-lift"><Link to={`/services/${s.slug}`} className="group flex flex-1 flex-col">
    <Photo src={s.thumbnailUrl} icon={s.categoryIcon} className="aspect-[3/2] w-full" />
    <div className="flex flex-1 flex-col p-3 sm:p-4"><h3 className="text-sm font-semibold leading-snug group-hover:text-brand sm:text-base">{s.name}</h3>{s.stallName && <p className="mt-0.5 truncate text-xs text-muted">{s.stallName}</p>}
      {s.shortDescription && <p className="mt-1.5 line-clamp-2 text-sm text-muted max-sm:hidden">{s.shortDescription}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2.5 text-xs text-muted"><span className="tnum mr-auto text-sm font-semibold text-ink">{price(s.pricing, t)}</span>
        {s.ratingCount > 0 && <Rating value={s.ratingAvg} count={s.ratingCount} />}{s.durationMinutes && s.pricing?.model !== 'unit' && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{duration(s.durationMinutes, t)}</span>}</div></div>
  </Link>{inBasket(s) && <div className="px-3 pb-3 sm:px-4 sm:pb-4"><Step s={s} /></div>}</div>;
}
export const Grid = ({ list, className = 'lg:grid-cols-3' }: { list?: Card[]; className?: string }) => <ul className={cn('grid grid-cols-2 gap-3 sm:gap-4', className)}>{list ? list.map((s) => <li key={s.id} className="min-w-0"><ServiceCard s={s} /></li>)
  : [1, 2, 3, 4, 5, 6].map((i) => <li key={i} aria-hidden className="overflow-hidden rounded-panel bg-white shadow-card"><Skeleton className="aspect-[3/2] w-full rounded-none" /><div className="space-y-2 p-4"><Skeleton className="w-3/4" /><Skeleton className="h-3 w-1/2" /></div></li>)}</ul>;
