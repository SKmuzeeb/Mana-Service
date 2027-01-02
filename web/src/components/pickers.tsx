import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import { Check, ChevronsUpDown, ImagePlus, LoaderCircle, Trash2, X } from '@/components/pictures';
import { useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { api, qs } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { Category, Ref } from '@/lib/types';
import { cn, label, phoneText } from '@/lib/utils';
import { CategoryIcon } from './icons';
import { Popover } from './ui/overlays';

/* ---------- searchable pickers ---------- */
const SOURCES = {
  service: { path: '/admin/services', params: { sort: 'name' }, map: (r: any): Ref => ({ id: r.id, name: r.name, hint: r.categoryName }) },
  provider: { path: '/admin/providers', params: { sort: 'name' }, map: (r: any): Ref => ({ id: r.id, name: r.fullName, hint: r.place ?? phoneText(r.phone) }) },
  customer: { path: '/admin/customers', params: { sort: 'name' }, map: (r: any): Ref => ({ id: r.id, name: r.fullName, hint: r.phone ? phoneText(r.phone) : r.email }) },
  location: { path: '/admin/locations', params: {}, map: (r: any): Ref => ({ id: r.id, name: r.name, hint: [label(r.type), r.place && r.place !== r.name ? r.place.split(', ').slice(1).join(', ') : ''].filter(Boolean).join(' · ') }) },
  /** Public lists, for people who are not staff. */
  offering: { path: '/public/services', params: { sort: 'name' }, map: (r: any): Ref => ({ id: r.id, name: r.name, hint: r.categoryName }) },
  area: { path: '/public/locations', params: { type: 'district,mandal,city,town,village,locality' }, map: (r: any): Ref => ({ id: r.id, name: r.name, hint: [label(r.type), r.within].filter(Boolean).join(' · ') }) },
  place: { path: '/public/locations', params: { type: 'village,town,city,locality' }, map: (r: any): Ref => ({ id: r.id, name: r.name, hint: [r.within, r.pincode].filter(Boolean).join(' · ') }) },
};
type Source = keyof typeof SOURCES;
interface Base { source: Source; params?: Record<string, string>; placeholder: string; id?: string; 'aria-invalid'?: true; 'aria-describedby'?: string; disabled?: boolean }
type Props = Base & ({ multiple: true; value: Ref[]; onChange: (v: Ref[]) => void } | { multiple?: false; value: Ref | null; onChange: (v: Ref | null) => void });

/** Finds records by typing. Works for a handful of services or for lakhs of villages, because the server does the search. */
export function Picker(p: Props) {
  const t = useT();
  const [open, setOpen] = useState(false), [term, setTerm] = useState('');
  const search = useDebounced(term);
  const src = SOURCES[p.source];
  const { data, isFetching } = useQuery({ queryKey: ['picker', p.source, search, p.params], enabled: open, queryFn: async () => (await api.page(src.path + qs({ ...src.params, ...p.params, search, pageSize: 25 }))).data.map(src.map) });
  const chosen = p.multiple ? p.value : p.value ? [p.value] : [];
  const has = (id: string) => chosen.some((c) => c.id === id);
  const pick = (r: Ref) => { if (p.multiple) p.onChange(has(r.id) ? p.value.filter((x) => x.id !== r.id) : [...p.value, r]); else { p.onChange(r); setOpen(false); } };
  return <div>
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setTerm(''); }} align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0" trigger={
      <button type="button" id={p.id} disabled={p.disabled} aria-invalid={p['aria-invalid']} aria-describedby={p['aria-describedby']} className="flex h-control w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-white px-3 text-left text-sm hover:border-line-hover aria-invalid:border-danger disabled:bg-canvas">
        <span className={cn('truncate', (p.multiple || !p.value) && 'text-faint')}>{!p.multiple && p.value ? p.value.name : p.placeholder}</span>
        {!p.multiple && p.value && !p.disabled ? <X role="button" aria-label={t('Clear')} className="size-4 shrink-0 text-muted hover:text-ink" onClick={(e) => { e.stopPropagation(); p.onChange(null); }} onPointerDown={(e) => e.stopPropagation()} /> : <ChevronsUpDown className="size-4 shrink-0 text-muted" />}
      </button>}>
      <Command shouldFilter={false} label={p.placeholder}>
        <div className="flex items-center border-b px-3"><Command.Input autoFocus value={term} onValueChange={setTerm} placeholder={t('Type to search')} className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-faint" />{isFetching && <LoaderCircle className="size-4 animate-spin text-muted" />}</div>
        <Command.List className="max-h-64 overflow-y-auto p-1">
          {!data ? <div className="space-y-2 p-2">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-8" />)}</div> : <Command.Empty className="px-3 py-6 text-center text-sm text-muted">{t('No matches')}</Command.Empty>}
          {data?.map((r) => <Command.Item key={r.id} value={r.id} onSelect={() => pick(r)} className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 data-[selected=true]:bg-hover"><span className="min-w-0 flex-1"><span className="block truncate text-sm">{r.name}</span>{r.hint && <span className="block truncate text-xs text-muted">{r.hint}</span>}</span>{has(r.id) && <Check className="size-4 shrink-0 text-brand" />}</Command.Item>)}
        </Command.List>
      </Command>
    </Popover>
    {p.multiple && p.value.length > 0 && <ul className="mt-2 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">{p.value.map((v) => <li key={v.id} className="inline-flex items-center gap-1 rounded-md bg-brand-soft py-1 pl-2.5 pr-1 text-xs text-brand-deep"><span title={v.hint}>{v.name}</span><button type="button" onClick={() => p.multiple && p.onChange(p.value.filter((x) => x.id !== v.id))} aria-label={`${t('Remove')} ${v.name}`} className="rounded p-0.5 hover:bg-brand/10"><X className="size-3" /></button></li>)}</ul>}
  </div>;
}

/** Categories in tree order with their depth. */
export function flatten(list: Category[], parent: string | null = null, depth = 0): (Category & { depth: number })[] {
  return list.filter((c) => c.parentId === parent).flatMap((c) => [{ ...c, depth }, ...flatten(list, c.id, depth + 1)]);
}
export const categoryOptions = (list: Category[] | undefined, except?: string) => {
  const skip = new Set<string>(); const all = flatten(list ?? []);
  if (except) { skip.add(except); for (const c of all) if (c.parentId && skip.has(c.parentId)) skip.add(c.id); }
  return all.filter((c) => !skip.has(c.id)).map((c) => ({ value: c.id, label: '\u2003'.repeat(c.depth) + c.name, icon: <CategoryIcon name={c.icon} className="size-4 text-muted" /> }));
};

/* ---------- images ---------- */
/** Makes every photo small here, turned the right way: the server only checks it, and customers' phones load it faster. */
async function shrink(file: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(file), scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
    const pen = c.getContext('2d')!; pen.imageSmoothingQuality = 'high'; pen.drawImage(img, 0, 0, c.width, c.height); img.close();
    const as = (type: string) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, 0.82));
    let small = await as('image/webp');
    if (small?.type !== 'image/webp' && file.type === 'image/jpeg') small = await as('image/jpeg'); // Safari cannot write WebP and gives a large PNG
    if (small && small.size <= 4 * 1024 * 1024) return small;
  } catch { /* not an image the browser can read */ }
  throw new Error('That image could not be read. Try another one.');
}
async function upload(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use a JPEG, PNG or WebP image');
  const f = new FormData(); f.append('file', await shrink(file));
  return (await api.post<{ url: string }>('/admin/uploads', f)).url;
}
function useUpload(done: (urls: string[]) => void) {
  const t = useT(); const [busy, set] = useState(false); const ref = useRef<HTMLInputElement>(null);
  const run = async (files: FileList | null, max: number) => {
    const list = [...(files ?? [])].slice(0, max); if (!list.length) return;
    set(true); const ok: string[] = [];
    for (const f of list) try { ok.push(await upload(f)); } catch (e) { toast.error(`${f.name}: ${t((e as Error).message)}`); }
    set(false); if (ref.current) ref.current.value = ''; if (ok.length) done(ok);
  };
  const drop = (max: number) => ({ onDragOver: (e: DragEvent) => e.preventDefault(), onDrop: (e: DragEvent) => { e.preventDefault(); run(e.dataTransfer.files, max); } });
  return { busy, ref, run, drop };
}
const accept = 'image/jpeg,image/png,image/webp';
export function ImageField({ value, onChange, className, label: l, round, invalid }: { value: string | null | undefined; onChange: (v: string | null) => void; className?: string; label: string; round?: boolean; invalid?: boolean }) {
  const t = useT(); const u = useUpload((x) => onChange(x[0]!));
  return <div className={cn('group relative', className)} {...u.drop(1)}>
    <input ref={u.ref} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => u.run(e.target.files, 1)} />
    <button type="button" onClick={() => u.ref.current!.click()} aria-label={value ? `${t('Replace')}: ${l}` : l} className={cn('grid size-full place-items-center overflow-hidden border border-dashed bg-canvas text-muted transition-colors hover:border-brand hover:text-brand', round ? 'rounded-full' : 'rounded-[10px]', invalid ? 'border-danger' : 'border-line-hover', value && 'border-solid border-line')}>
      {u.busy ? <LoaderCircle className="size-5 animate-spin" /> : value ? <img src={value} alt="" className="size-full object-cover" /> : <span className="flex flex-col items-center gap-1.5 p-2 text-xs"><ImagePlus className="size-5" />{!round && l}</span>}
    </button>
    {value && <button type="button" onClick={() => onChange(null)} aria-label={`${t('Remove')}: ${l}`} className={cn('absolute grid size-7 place-items-center rounded-full border bg-white text-muted shadow-sm hover:text-danger', round ? '-right-1 -top-1' : 'right-2 top-2')}><Trash2 className="size-3.5" /></button>}
  </div>;
}
export function GalleryField({ value, onChange, max = 12 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const t = useT(); const left = max - value.length; const u = useUpload((x) => onChange([...value, ...x]));
  return <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" {...u.drop(left)}>
    <input ref={u.ref} type="file" accept={accept} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => u.run(e.target.files, left)} />
    {value.map((url) => <div key={url} className="relative aspect-square overflow-hidden rounded-[10px] border"><img src={url} alt="" className="size-full object-cover" /><button type="button" onClick={() => onChange(value.filter((x) => x !== url))} aria-label={t('Remove image')} className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-white/95 text-muted shadow-sm hover:text-danger"><X className="size-3.5" /></button></div>)}
    {left > 0 && <button type="button" onClick={() => u.ref.current!.click()} className="grid aspect-square place-items-center rounded-[10px] border border-dashed border-line-hover bg-canvas text-xs text-muted hover:border-brand hover:text-brand">{u.busy ? <LoaderCircle className="size-5 animate-spin" /> : <span className="flex flex-col items-center gap-1.5"><ImagePlus className="size-5" />{t('Add images')}</span>}</button>}
  </div>;
}
