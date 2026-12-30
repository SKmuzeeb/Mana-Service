import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from '@/components/pictures';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { Paged } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { cn, num } from '@/lib/utils';
import { Button } from './ui/button';
import { Checkbox } from './ui/fields';
import { ErrorState, Skeleton } from './ui/display';

export interface Column<R> { key: string; label: string; cell: (r: R) => ReactNode; sort?: string; align?: 'right'; className?: string; /** Smallest screen where the column appears in the table. */ from?: 'lg' | 'xl' | '2xl'; /** Leave out of the phone layout. */ noMobile?: boolean }
interface Props<R> {
  query: UseQueryResult<Paged<R>>; columns: Column<R>[]; empty: ReactNode;
  sort?: string; onSort?: (s: string) => void; onPage?: (p: number) => void; rowLink?: (r: R) => string; onRow?: (r: R) => void; actions?: (r: R) => ReactNode;
  selected?: Set<string>; onSelect?: (s: Set<string>) => void;
}
const FROM = { lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell', '2xl': 'hidden 2xl:table-cell' };

/** A table on wide screens and a stack of cards on phones. The first column is always the title. */
export function DataTable<R extends { id: string }>({ query, columns, empty, sort, onSort, onPage, rowLink, onRow, actions, selected, onSelect }: Props<R>) {
  const t = useT(); const go = useNavigate();
  const { data, error, isPlaceholderData, isPending } = query;
  if (error && !data) return <ErrorState error={error} retry={() => query.refetch()} />;
  const list = data?.data ?? [];
  if (data && !list.length && !isPlaceholderData) return <>{empty}</>;
  const open = (r: R) => (rowLink ? go(rowLink(r)) : onRow?.(r));
  const clickable = !!(rowLink || onRow);
  const all = list.length > 0 && list.every((r) => selected?.has(r.id)), some = list.some((r) => selected?.has(r.id));
  const toggle = (ids: string[], on: boolean) => { const s = new Set(selected); ids.forEach((i) => (on ? s.add(i) : s.delete(i))); onSelect!(s); };
  const pages = data ? Math.max(1, Math.ceil(data.meta.total / data.meta.pageSize)) : 1;
  return <div className={cn('transition-opacity', isPlaceholderData && 'opacity-60')}>
    <div className="relative hidden overflow-x-auto md:block"><table className="w-full border-collapse text-left">
      <thead><tr className="border-b text-xs text-muted">
        {onSelect && <th className="w-10 pl-5"><Checkbox checked={all ? true : some ? 'indeterminate' : false} onChange={(v) => toggle(list.map((r) => r.id), v)} aria-label={t('Select all')} /></th>}
        {columns.map((c) => { const active = c.sort && sort?.replace('-', '') === c.sort, desc = sort?.startsWith('-');
          return <th key={c.key} scope="col" aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined} className={cn('h-10 whitespace-nowrap px-3 font-medium first:pl-5 last:pr-5', c.align && 'text-right', c.from && FROM[c.from])}>
            {c.sort && onSort ? <button type="button" onClick={() => onSort(active && !desc ? `-${c.sort}` : active ? '' : c.sort!)} className={cn('group -mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-ink', active && 'text-ink')}>{c.label}{active ? desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" /> : <ChevronsUpDown className="size-3 opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-60" />}</button> : c.label}</th>; })}
        {actions && <th className="w-12"><span className="sr-only">{t('Actions')}</span></th>}
      </tr></thead>
      <tbody>{isPending ? Array.from({ length: 8 }, (_, i) => <tr key={i} className="border-b last:border-0">{onSelect && <td className="pl-5"><Skeleton className="size-4" /></td>}{columns.map((c, j) => <td key={c.key} className={cn('h-[60px] px-3 first:pl-5', c.from && FROM[c.from])}>{j ? <Skeleton className={cn('h-3.5', ['w-16', 'w-24', 'w-20'][(i + j) % 3])} /> : <div className="flex items-center gap-3"><Skeleton className="size-9 rounded-lg" /><Skeleton className={['w-36', 'w-28', 'w-44'][i % 3]} /></div>}</td>)}{actions && <td />}</tr>)
        : list.map((r) => <tr key={r.id} onClick={(e) => { if (clickable && !(e.target as HTMLElement).closest('a,button,input,[role=menuitem],[role=checkbox]') && !getSelection()?.toString()) open(r); }} className={cn('group border-b transition-colors last:border-0', clickable && 'cursor-pointer hover:bg-[#fbf9f6]', selected?.has(r.id) && 'bg-brand-soft/40 hover:bg-brand-soft/50')}>
          {onSelect && <td className="pl-5"><Checkbox checked={!!selected?.has(r.id)} onChange={(v) => toggle([r.id], v)} aria-label={t('Select row')} /></td>}
          {columns.map((c) => <td key={c.key} className={cn('h-[60px] px-3 py-2 first:pl-5 last:pr-5', c.align && 'text-right', c.from && FROM[c.from], c.className)}>{c.cell(r)}</td>)}
          {actions && <td className="pr-3 text-right">{actions(r)}</td>}
        </tr>)}</tbody>
    </table></div>
    <ul className="divide-y md:hidden">{isPending ? Array.from({ length: 5 }, (_, i) => <li key={i} className="space-y-3 p-4"><Skeleton className="h-5 w-2/3" /><Skeleton className="w-1/2" /></li>)
      : list.map((r) => <li key={r.id} onClick={(e) => { if (clickable && !(e.target as HTMLElement).closest('a,button')) open(r); }} className="p-4">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1">{columns[0]!.cell(r)}</div>{actions?.(r)}</div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">{columns.slice(1).filter((c) => !c.noMobile).map((c) => <div key={c.key} className="min-w-0"><dt className="text-2xs text-muted">{c.label}</dt><dd className="mt-0.5 truncate">{c.cell(r)}</dd></div>)}</dl>
      </li>)}</ul>
    {onPage && data && data.meta.total > 0 && <div className="flex items-center justify-between gap-4 border-t px-5 py-3 text-xs text-muted">
      <span className="tnum">{t('{from}–{to} of {total}', { from: num((data.meta.page - 1) * data.meta.pageSize + 1), to: num(Math.min(data.meta.page * data.meta.pageSize, data.meta.total)), total: num(data.meta.total) })}</span>
      {pages > 1 && <nav className="flex items-center gap-1" aria-label={t('Pagination')}><Button variant="outline" size="iconSm" disabled={data.meta.page <= 1} onClick={() => onPage(data.meta.page - 1)} aria-label={t('Previous page')}><ChevronLeft /></Button><span className="tnum px-2">{t('Page {page} of {pages}', { page: data.meta.page, pages })}</span><Button variant="outline" size="iconSm" disabled={data.meta.page >= pages} onClick={() => onPage(data.meta.page + 1)} aria-label={t('Next page')}><ChevronRight /></Button></nav>}
    </div>}
  </div>;
}
