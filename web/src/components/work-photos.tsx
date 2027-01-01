import { useT } from '@/lib/i18n';

export interface WorkPhoto { id: string; stage: 'before' | 'after'; url: string }
/** What the place looked like before and after the work. A photo opens large in its own tab. */
export function WorkPhotos({ list, title }: { list: WorkPhoto[] | undefined; title?: boolean }) {
  const t = useT();
  if (!list?.length) return null;
  return <>{title && <h2 className="mb-3 text-lg font-semibold">{t('Photos of the work')}</h2>}<div className="flex flex-wrap gap-x-8 gap-y-4">{([['before', 'Before'], ['after', 'After']] as const).map(([stage, name]) => { const mine = list.filter((p) => p.stage === stage); return mine.length > 0 && <figure key={stage}><figcaption className="mb-1.5 text-xs font-medium text-muted">{t(name)}</figcaption><div className="flex flex-wrap gap-2">{mine.map((p) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block size-24 overflow-hidden rounded-[10px] border transition-transform hover:scale-[1.03]"><img src={p.url} alt={`${t('Photos of the work')}: ${t(name)}`} loading="lazy" className="size-full object-cover" /></a>)}</div></figure>; })}</div></>;
}
