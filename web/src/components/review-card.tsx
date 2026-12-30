import { ChevronLeft, ChevronRight } from '@/components/pictures';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { cn, date } from '@/lib/utils';
import { Avatar, ErrorState, Skeleton, Stars } from './ui/display';
import { Button } from './ui/button';
import { Dialog } from './ui/overlays';

export interface Said { id?: string; rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string; serviceName?: string }
const STAY = 5000;
const Top = ({ r }: { r: Said }) => <div className="flex items-center gap-3"><Avatar name={r.customerName} size={40} /><div className="min-w-0 flex-1"><p className="truncate font-medium">{r.customerName}</p><p className="truncate text-xs text-muted">{[r.serviceName, date(r.createdAt)].filter(Boolean).join(' · ')}</p></div><Stars value={r.rating} /></div>;
const Answer = ({ r, by }: { r: Said; by?: string }) => r.adminResponse ? <p className="mt-2 rounded-lg bg-canvas px-3 py-2 text-sm text-muted"><span className="font-medium text-ink">{by ?? 'Homiwell'}: </span>{r.adminResponse}</p> : null;
/** One review at a time. It moves on by itself unless someone points at it, and can be swiped. `path` gives all of them. */
export function ReviewCard({ title, list, count, path, by }: { title: ReactNode; list: Said[]; count: number; path: string; by?: string }) {
  const t = useT(), box = useRef<HTMLUListElement>(null), some = list.slice(0, 10), n = some.length, [at, setAt] = useState(0), [held, setHeld] = useState(false), [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches), [all, setAll] = useState(false);
  const to = (i: number) => { const x = (i + n) % n, el = box.current; el?.scrollTo({ left: x * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); setAt(x); };
  useEffect(() => { if (held || still || all || n < 2) return; const h = setInterval(() => { if (!document.hidden) to(at + 1); }, STAY); return () => clearInterval(h); }, [at, held, still, all, n]); // eslint-disable-line
  if (!n) return null;
  return <div className="rounded-panel border bg-white p-5" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}><div className="flex items-center justify-between gap-3">{title}{count > 1 && <button type="button" className="shrink-0 text-sm font-medium text-brand hover:underline" onClick={() => setAll(true)}>{t('View all')} ({count})</button>}</div>
    <ul ref={box} aria-roledescription="carousel" onTouchStart={() => setStill(true)} onScroll={(e) => { const el = e.currentTarget, x = el.scrollLeft / el.clientWidth; if (Math.abs(x - Math.round(x)) < 0.02) setAt(Math.round(x)); }} className="mt-4 flex w-full [contain:inline-size] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{some.map((r, i) => <li key={r.id ?? i} aria-hidden={i !== at} className="w-full shrink-0 snap-start pr-px"><Top r={r} />{r.comment && <p className="mt-3 line-clamp-4 text-sm">{r.comment}</p>}</li>)}</ul>
    {n > 1 && <div className="mt-4 flex items-center justify-center gap-2"><button type="button" aria-label={t('Previous')} onClick={() => to(at - 1)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas hover:text-brand"><ChevronLeft className="size-4" /></button>{some.map((_, i) => <span key={i} aria-hidden className={cn('block h-1.5 rounded-full transition-all', i === at ? 'w-6 bg-brand' : 'w-1.5 bg-line-strong')} />)}<button type="button" aria-label={t('Next')} onClick={() => to(at + 1)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas hover:text-brand"><ChevronRight className="size-4" /></button></div>}
    {all && <All path={path} by={by} close={() => setAll(false)} />}</div>;
}
function All({ path, by, close }: { path: string; by?: string; close: () => void }) {
  const t = useT(), [list, setList] = useState<Said[]>(), [error, setError] = useState<unknown>(), [page, setPage] = useState(1), [more, setMore] = useState(false), [busy, setBusy] = useState(false);
  const load = async (p: number) => { setBusy(true); setError(undefined); try { const r = await api.page<Said>(`${path}${path.includes('?') ? '&' : '?'}pageSize=20&page=${p}`); setList((o) => [...(p > 1 ? o ?? [] : []), ...r.data.filter((x) => p === 1 || !o?.some((y) => y.id === x.id))]); setPage(p); setMore(p * 20 < r.meta.total); } catch (e) { setError(e); } finally { setBusy(false); } };
  useEffect(() => { void load(1); }, []); // eslint-disable-line
  return <Dialog open onClose={close} title={t('Reviews')}>{!list ? error ? <ErrorState error={error as Error} retry={() => void load(1)} /> : <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div> : <><ul className="divide-y">{list.map((r) => <li key={r.id} className="py-4"><Top r={r} />{r.comment && <p className="mt-2 text-sm">{r.comment}</p>}<Answer r={r} by={by} /></li>)}</ul>{(more || !!error) && <Button variant="outline" className="mt-3 w-full" loading={busy} onClick={() => void load(page + 1)}>{t('Show more')}</Button>}</>}</Dialog>;
}
