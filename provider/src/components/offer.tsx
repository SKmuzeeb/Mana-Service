import { Check, ChevronRight, Clock, Plus, Search } from '@/components/pictures';
import { useMemo, useState } from 'react';
import { CategoryIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton } from '@/components/ui/display';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useAction, useGet, useList } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Me } from '~/lib/types';

interface Offer { id: string; name: string; categoryId: string; categoryName: string; categoryIcon: string; thumbnailUrl: string | null }
interface Group { id: string; name: string; icon: string; photo: string | null; all: Offer[]; list: Offer[] }
const Picture = ({ src, icon, className }: { src: string | null; icon: string; className: string }) => <span className={cn('block shrink-0 overflow-hidden bg-brand-soft text-brand', className)}>{src ? <img src={src} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center"><CategoryIcon name={icon} className="size-9" /></span>}</span>;

/** Each kind of work is a card with a photo. It opens to show the services in it, and one button saves. */
export function Offers({ me }: { me: Me }) {
  const t = useT(), q = useList<Offer>('/public/services', '?sort=name&pageSize=100&kind=visit'), list = q.data?.data, [picked, setPicked] = useState<string[] | null>(null), [term, setTerm] = useState(''), [open, setOpen] = useState<string | null>(null), find = term.trim().toLowerCase(), covers = new Map((useGet<{ id: string; coverUrl: string | null }[]>('/public/categories').data ?? []).map((c) => [c.id, c.coverUrl]));
  const mine = me.services.map((s) => s.id), now = picked ?? mine, changed = !!picked && (picked.length !== mine.length || mine.some((s) => !picked.includes(s))), status = (id: string) => me.services.find((m) => m.id === id)?.status;
  const save = useAction(() => api.put<{ added: number; waiting: number }>('/provider/services', { serviceIds: now }), { success: (r) => (r.waiting ? 'Saved. Our office approves new services before jobs ring.' : 'Changes saved'), onSuccess: () => setPicked(null) });
  const press = (id: string) => setPicked(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  const groups = useMemo(() => {
    const out = new Map<string, Group>(), own = (s: Offer) => mine.includes(s.id);
    for (const s of list ?? []) { const g = out.get(s.categoryId) ?? { id: s.categoryId, name: s.categoryName, icon: s.categoryIcon, photo: null, all: [], list: [] }; g.photo ??= s.thumbnailUrl; g.all.push(s); if (!find || `${s.name} ${s.categoryName}`.toLowerCase().includes(find)) g.list.push(s); out.set(g.id, g); }
    return [...out.values()].filter((g) => g.list.length).sort((a, b) => Number(b.all.some(own)) - Number(a.all.some(own)) || a.name.localeCompare(b.name)); // what they already do comes first
  }, [list, find, mine.join()]); // eslint-disable-line
  return <div className="mt-5"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{t('Services you offer')}</h3><p className="mt-1 text-sm text-muted">{t('Our office approves each service before sending you jobs for it.')}</p></div><span className="shrink-0 rounded-full bg-gold px-3 py-1 text-xs font-semibold text-gold-ink">{t('{n} chosen', { n: now.length })}</span></div>
    {q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !list ? <div className="mt-4 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div> : <>
      <div className="relative mt-4"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input aria-label={t('Search services')} placeholder={t('Search services')} value={term} onChange={(e) => setTerm(e.target.value)} className="pl-9" /></div>
      {groups.length ? <ul className="mt-4 space-y-3">{groups.map((g) => { const on = !!find || open === g.id, chosen = g.all.filter((s) => now.includes(s.id)), waiting = chosen.some((s) => status(s.id) === 'pending'), added = !chosen.some((s) => status(s.id) === 'approved'); return <li key={g.id} className={cn('overflow-hidden rounded-panel border bg-white shadow-card', on && 'border-gold-bright')}>
        <button type="button" aria-expanded={on} disabled={!!find} onClick={() => setOpen(open === g.id ? null : g.id)} className="flex w-full items-center gap-3 p-3 text-left enabled:hover:bg-canvas"><Picture src={covers.get(g.id) ?? g.photo} icon={g.icon} className="h-16 w-[72px] rounded-[10px]" />
          <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3"><span className="max-w-full truncate font-semibold leading-snug text-brand">{g.name}</span>
          <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', !chosen.length || (added && !waiting) ? 'bg-info-soft text-info' : waiting ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok')}>{waiting ? <Clock className="size-3.5" /> : <span className="size-2 rounded-full bg-current" />}{t(!chosen.length ? 'Select' : waiting ? 'Pending' : added ? 'New' : 'Approved')}</span></span>
          {!find && <ChevronRight className={cn('size-5 shrink-0 text-brand transition-transform motion-reduce:transition-none', on && 'rotate-90')} />}</button>
        {on && <div className="border-t bg-canvas p-3"><div className="flex justify-between gap-3 text-sm font-semibold text-brand"><p>{t('Tap the work you do')}</p><p className="tnum">{t('{n} of {all} chosen', { n: chosen.length, all: g.all.length })}</p></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${(chosen.length / g.all.length) * 100}%` }} /></div><ul className="-mx-3 mt-3 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 [scrollbar-width:thin]">{g.list.map((s) => { const yes = now.includes(s.id), st = yes ? status(s.id) : undefined; return <li key={s.id} className="w-[44%] min-w-[134px] shrink-0 snap-start sm:w-[30%]"><button type="button" aria-pressed={yes} onClick={() => press(s.id)} className={cn('flex h-full w-full flex-col overflow-hidden rounded-[12px] border-2 bg-white text-left transition-colors', yes ? 'border-brand' : 'border-line hover:border-brand/40')}>
          <span className="relative block w-full"><Picture src={s.thumbnailUrl} icon={s.categoryIcon} className="aspect-[3/2] w-full" />{yes && <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-gold-bright text-brand"><Check className="size-4" strokeWidth={3} /></span>}</span>
          <span className="flex flex-1 flex-col gap-2 p-2.5"><span className="flex-1 text-sm font-semibold leading-snug">{s.name}</span><span className={cn('flex items-center justify-center gap-1.5 rounded-control px-1 py-1.5 text-center text-xs font-semibold', st === 'rejected' ? 'bg-danger-soft text-danger' : st === 'pending' ? 'bg-warn-soft text-warn' : yes ? 'bg-ok-soft text-ok' : 'bg-info-soft text-info')}>{st === 'pending' ? <Clock className="size-3.5" /> : yes ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}{t(st === 'rejected' ? 'Not approved' : st === 'pending' ? 'Pending' : yes ? 'You do this' : 'Add this')}</span></span></button></li>; })}</ul></div>}</li>; })}</ul> : <p className="mt-4 text-sm text-muted">{t('No matches')}</p>}</>}
    {changed && <div className="sticky bottom-20 z-10 mt-5 flex gap-2 rounded-panel border bg-white p-3 shadow-lift md:bottom-4"><Button variant="outline" disabled={save.isPending} onClick={() => setPicked(null)}>{t('Undo')}</Button><Button className="flex-1" loading={save.isPending} onClick={() => save.mutate()}>{t('Save {n} services', { n: now.length })}</Button></div>}</div>;
}
