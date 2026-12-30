import { CircleCheck, Languages } from '@/components/pictures';
import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { DataTable, type Column } from '@/components/data-table';
import { FormField } from '@/components/form-field';
import { NoMatches, useSearch } from '@/components/list-page';
import { Button } from '@/components/ui/button';
import { Badge, Empty, PageHead, Panel, Skeleton, Tabs } from '@/components/ui/display';
import { FilterSelect, Input, SearchInput, Switch, Textarea } from '@/components/ui/fields';
import { Sheet, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useApiForm, useGet, useList, useListState } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const FIELDS: [string, string, boolean][] = [['name', 'Name', false], ['shortDescription', 'Short description', false], ['description', 'Description', true], ['bookingRequirements', 'Booking requirements', true]];
export default function Translations() {
  const t = useT(); const can = useCan()('translations.manage'); const confirm = useConfirm(); const { values: v, update } = useListState({ language: 'te', kind: 'service' }); const [term, setTerm] = useSearch(v, update); const [edit, setEdit] = useState<any>(null);
  const langs = useGet<any[]>('/admin/languages').data; const ui = v.kind === 'interface'; const lang = langs?.find((l) => l.code === v.language);
  const list = useList<any>(`/admin/translations/${v.kind}`, `?language=${v.language}&page=${v.page ?? 1}&pageSize=${ui ? 25 : 15}${v.search ? `&search=${encodeURIComponent(v.search)}` : ''}${v.missing ? `&missing=${v.missing}` : ''}`);
  // While the next list loads, rows of the other kind are treated as not loaded: phrases and services have different shapes.
  const fits = !list.data?.data.length || 'key' in list.data.data[0] === ui;
  const view = (fits ? { ...list, data: list.data && { ...list.data, data: list.data.data.map((r) => ({ ...r, id: r.id ?? r.key })) } } : { ...list, data: undefined, isPending: true, isPlaceholderData: false }) as typeof list;
  const set = useAction((b: any) => api.patch(`/admin/languages/${b.code}`, b.isDefault ? { isDefault: true } : { isActive: b.isActive }), { success: 'Language updated' });
  const done = <span className="inline-flex items-center gap-1.5 text-brand"><CircleCheck className="size-4" />{t('Complete')}</span>;
  const columns: Column<any>[] = ui ? [{ key: 'key', label: t('English'), className: 'w-1/2 min-w-56', cell: (r) => <span className="whitespace-normal">{r.key}</span> }, { key: 'value', label: lang?.nativeName ?? t('Translation'), className: 'w-1/2 min-w-64', cell: (r) => <Phrase key={r.key + v.language} row={r} language={v.language!} readOnly={!can || v.language === 'en'} /> }]
    : [{ key: 'name', label: t('English'), className: 'max-w-80', cell: (r) => <div><div className="truncate font-medium">{r.source?.name ?? r.name}</div><div className="truncate text-xs text-muted">{r.source?.shortDescription ?? r.source?.description}</div></div> }, { key: 'target', label: lang?.nativeName ?? t('Translation'), className: 'max-w-80', cell: (r) => <div lang={v.language}><div className="truncate">{r.target?.name || <span className="text-muted">{t('Not translated')}</span>}</div><div className="truncate text-xs text-muted">{r.target?.shortDescription ?? r.target?.description}</div></div> }, { key: 'status', label: t('Status'), cell: (r) => (r.complete ? done : <Badge tone="amber">{t('Incomplete')}</Badge>) }];
  return <>
    <PageHead title={t('Languages & Translations')} description={t('Edit what customers read in each language. Anything missing is shown in the fallback language.')} />
    <div className="mb-6 grid gap-4 md:grid-cols-3">{!langs ? [1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-panel" />) : langs.map((l) => { const parts: [string, number, number][] = [['Services', l.servicesDone, l.servicesTotal], ['Categories', l.categoriesDone, l.categoriesTotal], ...(l.code === 'en' ? [] : [['Interface', l.interfaceDone, l.interfaceTotal] as [string, number, number]])]; return <Panel key={l.code} className={cn('p-5', v.language === l.code && 'ring-1 ring-brand')}><div className="flex items-center justify-between gap-3"><button onClick={() => update({ language: l.code, kind: l.code === 'en' && ui ? 'service' : v.kind })} aria-pressed={v.language === l.code} className="text-left"><span className="block text-base font-semibold">{l.nativeName}</span><span className="text-xs text-muted">{l.name}{l.isDefault && ` · ${t('Fallback')}`}</span></button>{can && !l.isDefault && <Switch checked={l.isActive} onChange={(x) => set.mutate({ code: l.code, isActive: x })} aria-label={`${l.name}: ${t('Active')}`} />}</div><dl className="mt-4 space-y-2.5 text-xs">{parts.map(([n, a, b]) => <div key={n} className="grid grid-cols-[76px_1fr_52px] items-center gap-3"><dt className="text-muted">{t(n)}</dt><dd className="h-1.5 rounded-full bg-[#f1ede7]"><div className="h-full rounded-full bg-brand" style={{ width: `${b ? (a / b) * 100 : 0}%` }} /></dd><dd className="tnum text-right">{a}/{b}</dd></div>)}</dl>{can && !l.isDefault && l.isActive && <button className="mt-4 text-xs font-medium text-brand hover:underline" onClick={() => confirm({ title: t('Make {name} the fallback?', { name: l.name }), body: t('Text without a translation will be shown in this language. Every service must be translated first.'), confirm: t('Make fallback'), run: () => set.mutateAsync({ code: l.code, isDefault: true }) })}>{t('Make fallback')}</button>}</Panel>; })}</div>
    <Tabs className="mb-4" value={v.kind!} onChange={(kind) => { setTerm(''); update({ kind, search: undefined }); }} items={[{ value: 'service', label: t('Services') }, { value: 'category', label: t('Categories') }, ...(v.language === 'en' ? [] : [{ value: 'interface', label: t('Interface') }])]} />
    <Panel className="overflow-hidden"><div className="flex flex-wrap gap-2 border-b px-4 py-3"><SearchInput value={term} onChange={setTerm} placeholder={t('Search text')} className="w-full sm:w-72" /><FilterSelect value={v.missing} onChange={(missing) => update({ missing })} all={t('All text')} options={[{ value: 'true', label: t('Missing only') }, { value: 'false', label: t('Translated only') }]} /></div>
      <DataTable query={view} columns={columns} onPage={(p) => update({ page: String(p) })} onRow={ui || !can ? undefined : setEdit} empty={v.search || v.missing === 'false' ? <NoMatches clear={() => { setTerm(''); update({ search: undefined, missing: undefined }); }} /> : <Empty icon={<Languages />} title={t('Everything is translated')} />} /></Panel>
    {edit && <Editor row={edit} kind={v.kind!} language={v.language!} native={lang?.nativeName ?? ''} close={() => setEdit(null)} />}
  </>;
}
function Phrase({ row, language, readOnly }: { row: any; language: string; readOnly: boolean }) {
  const t = useT(); const [value, set] = useState(row.value ?? ''); const save = useAction(() => api.put('/admin/translations/interface', { key: row.key, language, value }), { success: 'Phrase saved' });
  const commit = () => { const vars = row.key.match(/\{\w+\}/g) ?? []; if (value.trim() !== (row.value ?? '') && (!value.trim() || vars.every((x: string) => value.includes(x)))) save.mutate(); };
  const lost = value.trim() && (row.key.match(/\{\w+\}/g) ?? []).filter((x: string) => !value.includes(x));
  return <div><Input lang={language} value={value} readOnly={readOnly} aria-label={row.key} aria-invalid={lost && lost.length ? true : undefined} placeholder={t('Not translated')} onChange={(e) => set(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{lost && lost.length > 0 && <p className="mt-1 text-xs text-danger">{t('Keep {n} in the text', { n: lost.join(', ') })}</p>}</div>;
}
function Editor({ row, kind, language, native, close }: { row: any; kind: string; language: string; native: string; close: () => void }) {
  const t = useT(); const fields = FIELDS.filter((f) => kind === 'service' || ['name', 'description'].includes(f[0]));
  const { form, onSubmit, pending } = useApiForm<any>(null, Object.fromEntries(fields.map(([k]) => [k, row.target?.[k] ?? ''])), (b) => api.put(`/admin/translations/${kind}/${row.id}/${language}`, b), { success: 'Translation saved', onSuccess: close });
  return <Sheet open onClose={close} title={row.name} description={native} footer={<><Button variant="outline" onClick={close}>{t('Cancel')}</Button><Button onClick={onSubmit} loading={pending}>{t('Save')}</Button></>}><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-6">{fields.map(([k, l, long]) => <FormField key={k} name={k} label={t(l)} required={k === 'name'} hint={language !== 'en' && row.source?.[k]}>{(f, a) => (long ? <Textarea {...a} {...f} lang={language} rows={4} /> : <Input {...a} {...f} lang={language} />)}</FormField>)}<button type="submit" className="hidden" /></form></FormProvider></Sheet>;
}
