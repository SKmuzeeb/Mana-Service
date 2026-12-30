import { ChevronDown, ChevronRight, ArrowDown, ArrowUp, EllipsisVertical, FolderPlus, Pencil, Plus, Power, Tags, Trash2 } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link } from 'react-router';
import { FormField } from '@/components/form-field';
import { CATEGORY_ICONS, CategoryIcon } from '@/components/icons';
import { categoryOptions, ImageField } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Empty, ErrorState, PageHead, Panel, Skeleton, Status } from '@/components/ui/display';
import { Input, Select, SwitchRow, Textarea } from '@/components/ui/fields';
import { Menu, Sheet, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { LANGUAGES, useT } from '@/lib/i18n';
import type { Category } from '@/lib/types';
import { cn, slugify } from '@/lib/utils';

type Edit = { category?: Category; parentId?: string } | null;
export default function Categories() {
  const t = useT(); const can = useCan()('categories.manage'); const confirm = useConfirm();
  const { data, error, refetch } = useGet<Category[]>('/admin/categories');
  const [closed, setClosed] = useState(new Set<string>()), [edit, setEdit] = useState<Edit>(null);
  const status = useAction((c: Category) => api.patch(`/admin/categories/${c.id}/status`, { isActive: !c.isActive }), { success: (_, c) => (c.isActive ? 'Category hidden from the apps' : 'Category is active') });
  const order = useAction((ids: string[]) => api.put('/admin/categories/order', { ids }));
  const del = useAction((id: string) => api.del(`/admin/categories/${id}`), { success: 'Category deleted' });
  const kids = (p: string | null) => data!.filter((c) => c.parentId === p);
  const total = (c: Category): number => c.serviceCount + kids(c.id).reduce((a, k) => a + total(k), 0);
  const move = (c: Category, by: number) => { const ids = kids(c.parentId).map((x) => x.id), i = ids.indexOf(c.id); [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!]; order.mutate(ids); };
  const tree = (parent: string | null, depth: number) => { const list = kids(parent); return <ul role={depth ? 'group' : 'tree'}>{list.map((c, i) => { const sub = kids(c.id), open = !closed.has(c.id); return <li key={c.id} role="treeitem" aria-expanded={sub.length ? open : undefined}>
    <div className={cn('group flex items-center gap-3 border-b px-4 py-2.5 hover:bg-[#fbf9f6]', !c.isActive && 'text-muted')} style={{ paddingLeft: 16 + depth * 32 }}>
      {sub.length ? <button onClick={() => setClosed((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} aria-label={t(open ? 'Collapse' : 'Expand')} className="grid size-5 place-items-center rounded text-muted hover:text-ink">{open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button> : <span className="size-5" />}
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', c.isActive ? 'bg-brand-soft text-brand' : 'bg-[#f1ede7] text-muted')}><CategoryIcon name={c.icon} className="size-[18px]" /></span>
      <div className="min-w-0 flex-1"><button disabled={!can} onClick={() => setEdit({ category: c })} className="block max-w-full truncate text-left font-medium enabled:hover:text-brand">{c.name}</button><div className="truncate text-xs text-muted">{LANGUAGES.filter((l) => l.code !== 'en' && c.translations?.[l.code]).map((l) => c.translations[l.code]!.name).join(' · ') || t('No translations yet')}</div></div>
      <Link to={`/services?categoryId=${c.id}`} className="tnum hidden w-28 text-right text-muted hover:text-brand sm:block">{t('{n} services', { n: total(c) })}</Link>
      <span className="hidden w-24 text-right sm:block"><Status value={c.isActive ? 'active' : 'inactive'} /></span>
      {can && <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={`${t('Actions')}: ${c.name}`}><EllipsisVertical /></Button>} items={[{ label: t('Edit'), icon: <Pencil />, onSelect: () => setEdit({ category: c }) }, { label: t('Add subcategory'), icon: <FolderPlus />, onSelect: () => setEdit({ parentId: c.id }) }, { label: t('Move up'), icon: <ArrowUp />, hidden: i === 0, onSelect: () => move(c, -1) }, { label: t('Move down'), icon: <ArrowDown />, hidden: i === list.length - 1, onSelect: () => move(c, 1) }, { label: t(c.isActive ? 'Deactivate' : 'Activate'), icon: <Power />, separated: true, onSelect: () => (c.isActive && total(c) ? confirm({ title: t('Deactivate “{name}”?', { name: c.name }), body: t('Its {n} services and all subcategories will disappear from the apps until you activate it again.', { n: total(c) }), confirm: t('Deactivate'), run: () => status.mutateAsync(c) }) : status.mutate(c)) }, { label: t('Delete'), icon: <Trash2 />, danger: true, onSelect: () => confirm({ title: t('Delete “{name}”?', { name: c.name }), body: t('This cannot be undone.'), confirm: t('Delete'), danger: true, run: () => del.mutateAsync(c.id) }) }]} />}
    </div>{sub.length > 0 && open && tree(c.id, depth + 1)}</li>; })}</ul>; };
  return <>
    <PageHead title={t('Categories')} description={t('Group services so customers can browse. Nest as many levels as you need.')} actions={can && <Button onClick={() => setEdit({})}><Plus />{t('Add category')}</Button>} />
    <Panel className="overflow-hidden [&_li:last-child>div:only-child]:border-b-0">{error ? <ErrorState error={error} retry={refetch} /> : !data ? <div className="space-y-5 p-5">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="flex gap-3"><Skeleton className="size-9" /><Skeleton className="mt-2 w-48" /></div>)}</div> : data.length ? tree(null, 0) : <Empty icon={<Tags />} title={t('Create your first category')} action={can && <Button onClick={() => setEdit({})}><Plus />{t('Add category')}</Button>}>{t('For example, Home Services with Plumbing and Electrical inside it.')}</Empty>}</Panel>
    {edit && <CategoryForm edit={edit} list={data ?? []} close={() => setEdit(null)} />}
  </>;
}
function CategoryForm({ edit, list, close }: { edit: NonNullable<Edit>; list: Category[]; close: () => void }) {
  const t = useT(); const c = edit.category;
  const { form, onSubmit, pending } = useApiForm<any>(null, { parentId: c?.parentId ?? edit.parentId ?? null, slug: c?.slug ?? '', icon: c?.icon ?? 'wrench', coverUrl: c?.coverUrl ?? null, displayOrder: c?.displayOrder ?? list.filter((x) => x.parentId === (edit.parentId ?? null)).length + 1, isActive: c?.isActive ?? true, translations: Object.fromEntries(LANGUAGES.map((l) => [l.code, { name: '', description: '', seoTitle: '', seoDescription: '', ...c?.translations?.[l.code] }])) },
    (v) => (c ? api.put(`/admin/categories/${c.id}`, v) : api.post('/admin/categories', v)), { success: c ? 'Category saved' : 'Category created', onSuccess: close });
  const icon = form.watch('icon'), name = form.watch('translations.en.name');
  return <Sheet open onClose={close} title={t(c ? 'Edit category' : 'Add category')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5">
    {LANGUAGES.map((l) => <FormField key={l.code} name={`translations.${l.code}.name`} label={`${t('Name')} (${l.native})`} required={l.code === 'en'}>{(f, a) => <Input {...a} {...f} lang={l.code} maxLength={100} placeholder={l.code === 'en' ? undefined : t('Written by itself')} />}</FormField>)}
    <FormField name="parentId" label={t('Parent category')}>{(f, a) => <Select {...a} value={f.value ?? '__top'} onChange={(x) => f.onChange(x === '__top' ? null : x)} options={[{ value: '__top', label: t('None (top level)') }, ...categoryOptions(list, c?.id)]} />}</FormField>
    <FormField name="icon" label={t('Icon')}>{(f) => <div role="radiogroup" aria-label={t('Icon')} className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">{Object.entries(CATEGORY_ICONS).map(([k, I]) => <button key={k} type="button" role="radio" aria-checked={icon === k} aria-label={k.replaceAll('-', ' ')} title={k.replaceAll('-', ' ')} onClick={() => f.onChange(k)} className={cn('grid aspect-square place-items-center rounded-lg border transition-colors', icon === k ? 'border-brand bg-brand-soft text-brand' : 'border-transparent text-muted hover:bg-[#f1ede7] hover:text-ink')}><I className="size-[18px]" /></button>)}</div>}</FormField>
    <FormField name="translations.en.description" label={t('Description')}>{(f, a) => <Textarea {...a} {...f} rows={2} />}</FormField>
    <FormField name="coverUrl" label={t('Cover image')}>{(f) => <ImageField value={f.value} onChange={f.onChange} label={t('Add cover image')} className="aspect-[3/1] w-full" />}</FormField>
    <div className="rounded-[10px] border px-4"><SwitchRow label={t('Active')} hint={t('Inactive categories and their services are hidden from the apps.')} checked={form.watch('isActive')} onChange={(x) => form.setValue('isActive', x)} /></div>
    <details className="group rounded-[10px] border px-4 py-3"><summary className="cursor-pointer text-sm font-medium">{t('Search settings')}</summary><div className="space-y-5 pb-2 pt-4"><FormField name="slug" label={t('URL slug')}>{(f, a) => <Input {...a} {...f} placeholder={slugify(name)} />}</FormField><FormField name="translations.en.seoTitle" label={t('Search title')}>{(f, a) => <Input {...a} {...f} placeholder={name} />}</FormField><FormField name="translations.en.seoDescription" label={t('Search description')}>{(f, a) => <Textarea {...a} {...f} rows={2} />}</FormField></div></details>
    <button type="submit" className="hidden" />
  </form></FormProvider></Sheet>;
}
