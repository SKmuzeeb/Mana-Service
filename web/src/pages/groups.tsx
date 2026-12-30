import { ArrowDown, ArrowUp, CalendarClock, EllipsisVertical, HardHat, LayoutGrid, Pencil, Plus, Scale, Store, Trash2 } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link } from 'react-router';
import { FormField } from '@/components/form-field';
import { Questions } from '@/components/questions';
import { CATEGORY_ICONS, CategoryIcon } from '@/components/icons';
import { ImageField } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Badge, Empty, ErrorState, PageHead, Panel, Skeleton, Status } from '@/components/ui/display';
import { Choice, Input, Switch, SwitchRow } from '@/components/ui/fields';
import { Menu, Sheet, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { LANGUAGES, useT } from '@/lib/i18n';
import type { Category, GroupField } from '@/lib/types';
import { UNITS } from '@/lib/units';
import { cn } from '@/lib/utils';

/** The tabs on top of the customer app. Each group has its own way of selling, units and questions. */
export default function Groups() {
  const t = useT(), can = useCan()('categories.manage'), confirm = useConfirm(), { data, error, refetch } = useGet<Category[]>('/admin/categories'), [edit, setEdit] = useState<{ group?: Category } | null>(null);
  const status = useAction((c: Category) => api.patch(`/admin/categories/${c.id}/status`, { isActive: !c.isActive }), { success: (_, c) => (c.isActive ? 'Switched off. Its providers have been told.' : 'Switched on. Its providers have been told.') });
  const order = useAction((ids: string[]) => api.put('/admin/categories/order', { ids })), del = useAction((id: string) => api.del(`/admin/categories/${id}`), { success: 'Group deleted' });
  const groups = data?.filter((c) => !c.parentId) ?? [], inside = (c: Category): Category[] => [c, ...data!.filter((x) => x.parentId === c.id).flatMap(inside)];
  const move = (i: number, by: number) => { const ids = groups.map((x) => x.id); [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!]; order.mutate(ids); };
  return <>
    <PageHead title={t('Home page tabs')} description={t('These are the tabs on top of the customer app. Switch a group off and everything in it disappears for customers.')} actions={can && <Button onClick={() => setEdit({})}><Plus />{t('Add group')}</Button>} />
    {error ? <Panel><ErrorState error={error} retry={refetch} /></Panel> : !data ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1, 2, 3, 4].map((n) => <Panel key={n} className="p-4"><Skeleton className="h-36 w-full" /><Skeleton className="mt-4 w-40" /></Panel>)}</div>
      : !groups.length ? <Panel><Empty icon={<LayoutGrid />} title={t('Create your first group')} action={can && <Button onClick={() => setEdit({})}><Plus />{t('Add group')}</Button>}>{t('For example Home Help, Electrician, Veggies, or Milk & Meat.')}</Empty></Panel>
      : <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{groups.map((g, i) => {
        const all = inside(g), live = all.reduce((n, c) => n + c.liveCount, 0), total = all.reduce((n, c) => n + c.serviceCount, 0), open = all.reduce((n, c) => n + c.openBookings, 0), people = new Set(all.flatMap((c) => c.providerIds)).size;
        const flip = () => (g.isActive ? confirm({ title: t('Switch off “{name}”?', { name: g.name }), body: [t('Customers will not see it or its {n} services.', { n: live }), people ? t('{n} providers will be told in their app.', { n: people }) : '', open ? t('{n} open bookings stay as they are.', { n: open }) : ''].filter(Boolean).join(' '), confirm: t('Switch off'), run: () => status.mutateAsync(g) }) : status.mutate(g));
        return <Panel key={g.id} className="overflow-hidden">
          <button type="button" disabled={!can} onClick={() => setEdit({ group: g })} aria-label={`${t('Edit')}: ${g.name}`} className="relative block h-36 w-full bg-brand-soft">{g.coverUrl ? <img src={g.coverUrl} alt="" className={cn('size-full object-cover', !g.isActive && 'opacity-50 grayscale')} /> : <span className="grid size-full place-items-center text-brand"><CategoryIcon name={g.icon} className="size-10" /></span>}<span className="tnum absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold shadow-sm">{t('Tab {n}', { n: i + 1 })}</span></button>
          <div className="space-y-3 p-4">
            <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><h2 className="truncate text-base font-semibold">{g.name}</h2><p className="truncate text-xs text-muted">{t(g.kind === 'goods' ? 'Delivery' : 'Service work')}{g.kind === 'goods' && g.units.length > 0 && ` · ${g.units.join(', ')}`}</p></div>
              {can && <Menu trigger={<Button variant="ghost" size="iconSm" aria-label={`${t('Actions')}: ${g.name}`}><EllipsisVertical /></Button>} items={[{ label: t('Edit'), icon: <Pencil />, onSelect: () => setEdit({ group: g }) }, { label: t('Move left'), icon: <ArrowUp />, hidden: i === 0, onSelect: () => move(i, -1) }, { label: t('Move right'), icon: <ArrowDown />, hidden: i === groups.length - 1, onSelect: () => move(i, 1) }, { label: t('Delete'), icon: <Trash2 />, danger: true, separated: true, onSelect: () => confirm({ title: t('Delete “{name}”?', { name: g.name }), body: t('This cannot be undone.'), confirm: t('Delete'), danger: true, run: () => del.mutateAsync(g.id) }) }]} />}</div>
            <div className="flex flex-wrap gap-2"><Badge><LayoutGrid className="size-3.5" /><Link to={`/${g.kind === 'goods' ? 'stalls' : 'services'}?categoryId=${g.id}`} className="hover:text-brand">{t(g.kind === 'goods' ? '{n} items' : '{n} services', { n: total })}</Link></Badge>{g.kind === 'visit' && <Badge><HardHat className="size-3.5" />{t('{n} providers', { n: people })}</Badge>}{g.fields.length > 0 && <Badge>{t('{n} questions', { n: g.fields.length })}</Badge>}</div>
            {g.isActive && !live && <p className="text-xs text-warn">{t('No live services yet, so customers do not see this tab.')}</p>}
            {g.kind === 'goods' ? <Button asChild variant="outline" size="sm" className="w-full"><Link to={`/stalls?categoryId=${g.id}`}><Store />{t('See its stalls')}</Link></Button> : <div className="grid grid-cols-2 gap-2"><Button asChild variant="outline" size="sm"><Link to={`/services?categoryId=${g.id}`}>{t('See services')}</Link></Button>{can && <Button asChild size="sm"><Link to={`/services/new?categoryId=${g.id}`}><Plus />{t('Add service')}</Link></Button>}</div>}
            <div className="flex items-center justify-between border-t pt-3"><Status value={g.isActive ? 'active' : 'inactive'} /><label className="flex items-center gap-2.5 text-sm">{t(g.isActive ? 'Customers see it' : 'Hidden')}<Switch checked={g.isActive} disabled={!can || status.isPending} onChange={flip} aria-label={`${t('Active')}: ${g.name}`} /></label></div>
          </div></Panel>; })}
        {can && <button type="button" onClick={() => setEdit({})} className="grid min-h-52 place-items-center rounded-panel border border-dashed border-line-hover text-muted transition-colors hover:border-brand hover:text-brand"><span className="flex flex-col items-center gap-2 text-sm font-medium"><Plus className="size-6" />{t('Add group')}</span></button>}</div>}
    {edit && <GroupForm group={edit.group} parts={edit.group && data ? inside(edit.group).slice(1) : []} count={groups.length} close={() => setEdit(null)} />}
  </>;
}
function GroupForm({ group: g, parts, count, close }: { group?: Category; parts: Category[]; count: number; close: () => void }) {
  const t = useT(), [own, setOwn] = useState('');
  const { form, onSubmit, pending } = useApiForm<any>(null, { parentId: null, slug: g?.slug ?? '', icon: g?.icon ?? 'house', coverUrl: g?.coverUrl ?? null, displayOrder: g?.displayOrder ?? count + 1, isActive: g?.isActive ?? true, kind: g?.kind ?? 'visit', units: g?.units ?? [], fields: g?.fields ?? [], translations: Object.fromEntries(LANGUAGES.map((l) => [l.code, { name: '', description: '', seoTitle: '', seoDescription: '', ...g?.translations?.[l.code] }])) },
    (v) => { const body = { ...v, units: v.kind === 'goods' ? v.units : [] }; return g ? api.put(`/admin/categories/${g.id}`, body) : api.post('/admin/categories', body); }, { success: g ? 'Group saved' : 'Group created. Now add services to it.', onSuccess: close });
  const v = form.watch(), fields = v.fields as GroupField[], errors = form.formState.errors as Record<string, any>, put = (k: string, x: unknown) => { form.setValue(k, x, { shouldDirty: true }); form.clearErrors(k); };
  const units = [...new Set([...UNITS, ...(v.units as string[])])];
  const addOwn = () => { const x = own.trim().toLowerCase(); if (x && !v.units.includes(x)) put('units', [...v.units, x]); setOwn(''); };
  return <Sheet open onClose={close} title={t(g ? 'Edit group' : 'Add group')} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-6">
    <FormField name="translations.en.name" label={t('Name on the tab')} required hint={t('Short names look best, such as Veggies. Telugu and Hindi are written by themselves.')}>{(f, a) => <Input {...a} {...f} maxLength={24} />}</FormField>
    <FormField name="coverUrl" label={t('Photo on the tab')} hint={t('Use a bright photo with one clear thing in the middle.')}>{(f) => <ImageField value={f.value} onChange={f.onChange} label={t('Add photo')} className="h-36 w-full" />}</FormField>
    <FormField name="kind" label={t('What kind of work is it?')} hint={t('A delivery tab shows stalls with their items. A service tab shows services.')}>{(f) => <Choice columns={2} label={t('What kind of work is it?')} value={f.value} onChange={f.onChange} options={[{ value: 'visit', label: t('Service work'), hint: t('Someone comes to do the work, such as cleaning or repair'), icon: <CalendarClock /> }, { value: 'goods', label: t('Delivery'), hint: t('Brought to the door by quantity, such as milk or vegetables'), icon: <Scale /> }]} />}</FormField>
    {v.kind === 'goods' && <FormField name="units" label={t('Units for this group')} hint={t('Kilos and litres also work in grams and millilitres.')}>{() => <div className="space-y-3"><div className="flex flex-wrap gap-2">{units.map((u) => { const on = v.units.includes(u); return <button key={u} type="button" aria-pressed={on} onClick={() => put('units', on ? v.units.filter((x: string) => x !== u) : [...v.units, u])} className={cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors', on ? 'border-brand bg-brand text-white' : 'border-line-strong hover:border-brand')}>{t(u)}</button>; })}</div>
      <div className="flex gap-2"><Input value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } }} maxLength={20} placeholder={t('Another unit, such as can')} aria-label={t('Another unit, such as can')} className="max-w-56" /><Button variant="outline" onClick={addOwn} disabled={!own.trim()}>{t('Add')}</Button></div></div>}</FormField>}
    <Questions value={fields} onChange={(x) => put('fields', x)} errors={errors.fields} parts={parts} hint={t('Asked when they book anything in this group. For example “Which cut?” for meat. The provider sees the answers.')} />
    <div className="rounded-[10px] border px-4"><SwitchRow label={t('Active')} hint={t('Customers see this tab and can book from it.')} checked={v.isActive} onChange={(x) => put('isActive', x)} /></div>
    <details className="rounded-[10px] border px-4 py-3"><summary className="cursor-pointer text-sm font-medium">{t('Write Telugu, Hindi or an icon yourself')}</summary><div className="space-y-5 pb-2 pt-4">{LANGUAGES.filter((l) => l.code !== 'en').map((l) => <FormField key={l.code} name={`translations.${l.code}.name`} label={`${t('Name')} (${l.native})`}>{(f, a) => <Input {...a} {...f} lang={l.code} maxLength={40} placeholder={t('Written by itself')} />}</FormField>)}
      <FormField name="icon" label={t('Icon')} hint={t('Shown only where there is no photo.')}>{(f) => <div role="radiogroup" aria-label={t('Icon')} className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">{Object.entries(CATEGORY_ICONS).map(([k, I]) => <button key={k} type="button" role="radio" aria-checked={v.icon === k} aria-label={k.replaceAll('-', ' ')} onClick={() => f.onChange(k)} className={cn('grid aspect-square place-items-center rounded-lg border', v.icon === k ? 'border-brand bg-brand-soft text-brand' : 'border-transparent text-muted hover:text-ink')}><I className="size-[18px]" /></button>)}</div>}</FormField></div></details>
    <button type="submit" className="hidden" />
  </form></FormProvider></Sheet>;
}
