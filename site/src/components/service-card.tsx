import { Clock } from 'lucide-react';
import { Link } from 'react-router';
import { Thumb } from '@/components/icons';
import { Rating, Skeleton } from '@/components/ui/display';
import { useT } from '@/lib/i18n';
import { price } from '@/lib/utils';
import { duration } from '~/lib/site';
import type { Card } from '~/lib/types';

export function ServiceCard({ s }: { s: Card }) {
  const t = useT();
  return <Link to={`/services/${s.slug}`} className="group flex h-full flex-col rounded-panel border bg-white p-4 transition-colors hover:border-brand/50">
    <div className="flex gap-3.5"><Thumb src={s.thumbnailUrl} icon={s.categoryIcon} className="size-14 rounded-[10px]" />
      <div className="min-w-0"><h3 className="text-base font-semibold leading-snug group-hover:text-brand">{s.name}</h3><p className="mt-0.5 text-xs text-muted">{s.categoryName}</p></div></div>
    {s.shortDescription && <p className="mt-3 line-clamp-2 text-sm text-muted">{s.shortDescription}</p>}
    <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-xs text-muted"><span className="tnum mr-auto text-sm font-semibold text-ink">{price(s.pricing, t)}</span>
      {s.ratingCount > 0 && <Rating value={s.ratingAvg} count={s.ratingCount} />}{s.durationMinutes && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{duration(s.durationMinutes, t)}</span>}</div>
  </Link>;
}
export const Grid = ({ list }: { list?: Card[] }) => <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list ? list.map((s) => <li key={s.id}><ServiceCard s={s} /></li>)
  : [1, 2, 3, 4, 5, 6].map((i) => <li key={i} aria-hidden className="rounded-panel border p-4"><div className="flex gap-3.5"><Skeleton className="size-14 rounded-[10px]" /><div className="flex-1 space-y-2 pt-1"><Skeleton className="w-3/4" /><Skeleton className="h-3 w-1/3" /></div></div><Skeleton className="mt-4" /><Skeleton className="mt-6 w-24" /></li>)}</ul>;
