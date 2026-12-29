import { Building2, CalendarCheck, Check, CircleAlert, CircleDollarSign, FileText, HardHat, House, MapPin, Package, SearchCheck, SlidersHorizontal, Wrench, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FormProvider, useForm, useFormContext } from 'react-hook-form';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { FormField } from '@/components/form-field';
import { categoryOptions, GalleryField, ImageField, Picker } from '@/components/pickers';
import { SplitField } from '@/components/split';
import { ScheduleField, workWeek } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, ErrorState, PageHead, Panel } from '@/components/ui/display';
import { Checkbox, Choice, Field, Input, NumberInput, Select, SwitchRow, TagInput, Textarea } from '@/components/ui/fields';
import { useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useAction, useGet } from '@/lib/hooks';
import { LANGUAGES, useT } from '@/lib/i18n';
import type { Category, Pricing, Ref, Slot } from '@/lib/types';
import { quantity, steps, UNITS } from '@/lib/units';
import { cn, inr, slugify } from '@/lib/utils';
import { PRICING } from './services';

interface Text { name: string; shortDescription: string; description: string; bookingRequirements: string; inclusions: string[]; keywords: string[]; seoTitle: string; seoDescription: string }
interface Values {
  slug: string; categoryId: string; serviceType: string; offeringType: string; durationMinutes: number | null; thumbnailUrl: string | null; gallery: string[]; requiredCustomerInfo: string[]; translations: Record<string, Text>; pricing: Pricing;
  allLocations: boolean; locationIds: Ref[]; serviceRadiusKm: number | null; availability: Slot[]; allowProviders: boolean; providerApprovalRequired: boolean; minProviderRating: number | null; providerIds: Ref[];
  onlineBooking: boolean; confirmationType: string; cancellationAllowed: boolean; cancellationWindowHours: number | null; cancellationFeePercent: number | null; rescheduleAllowed: boolean; rescheduleWindowHours: number | null; maxReschedules: number | null; minAdvanceHours: number | null; maxAdvanceDays: number | null; advanceAmount: number | null; commissionType: string; commissionValue: number | null;
  isFeatured: boolean; isPopular: boolean; showOnHomepage: boolean;
}
const blank = (): Text => ({ name: '', shortDescription: '', description: '', bookingRequirements: '', inclusions: [], keywords: [], seoTitle: '', seoDescription: '' });
const fresh = (): Values => ({
  slug: '', categoryId: '', serviceType: 'home', offeringType: 'individual', durationMinutes: 60, thumbnailUrl: null, gallery: [], requiredCustomerInfo: ['address'], translations: { en: blank(), te: blank(), hi: blank() }, pricing: { model: 'fixed', amount: null, maxAmount: null, minimumHours: 1 },
  allLocations: true, locationIds: [], serviceRadiusKm: 15, availability: workWeek, allowProviders: true, providerApprovalRequired: true, minProviderRating: null, providerIds: [],
  onlineBooking: true, confirmationType: 'manual', cancellationAllowed: true, cancellationWindowHours: 2, cancellationFeePercent: 0, rescheduleAllowed: true, rescheduleWindowHours: 2, maxReschedules: 2, minAdvanceHours: 1, maxAdvanceDays: 30, advanceAmount: 20, commissionType: 'percent', commissionValue: 20, isFeatured: false, isPopular: false, showOnHomepage: false,
});
const fromApi = (s: any): Values => ({
  ...(Object.fromEntries(Object.keys(fresh()).map((k) => [k, s[k]])) as unknown as Values), translations: Object.fromEntries(LANGUAGES.map((l) => [l.code, { ...blank(), ...s.translations?.[l.code] }])), pricing: s.pricing ?? fresh().pricing,
  locationIds: s.locations.map((l: any) => ({ id: l.id, name: l.name, hint: l.place })), providerIds: s.providers.filter((p: any) => p.source === 'admin').map((p: any) => ({ id: p.id, name: p.fullName })),
});
const DEFAULTS = fresh();
const toApi = (v: Values, status: string) => {
  const priced = ['quote', 'free'].includes(v.pricing.model) || v.pricing.amount != null;
  const n = (k: 'cancellationWindowHours' | 'cancellationFeePercent' | 'rescheduleWindowHours' | 'maxReschedules' | 'minAdvanceHours' | 'maxAdvanceDays') => v[k] ?? DEFAULTS[k];
  return { ...v, status, pricing: priced || status === 'published' ? v.pricing : null, locationIds: v.locationIds.map((l) => l.id), providerIds: v.providerIds.map((p) => p.id), cancellationWindowHours: n('cancellationWindowHours'), cancellationFeePercent: n('cancellationFeePercent'), rescheduleWindowHours: n('rescheduleWindowHours'), maxReschedules: n('maxReschedules'), minAdvanceHours: n('minAdvanceHours'), maxAdvanceDays: n('maxAdvanceDays'), advanceAmount: v.advanceAmount ?? 0, commissionValue: v.commissionValue ?? undefined };
};
const SECTIONS = [
  { id: 'basics', label: 'Basic information', icon: FileText, fields: ['translations', 'categoryId', 'thumbnailUrl', 'gallery'] }, { id: 'setup', label: 'Service setup', icon: SlidersHorizontal, fields: ['serviceType', 'offeringType', 'durationMinutes', 'requiredCustomerInfo'] },
  { id: 'pricing', label: 'Pricing', icon: CircleDollarSign, fields: ['pricing', 'advanceAmount', 'commissionValue'] }, { id: 'where', label: 'Location & availability', icon: MapPin, fields: ['locationIds', 'serviceRadiusKm', 'availability'] }, { id: 'providers', label: 'Providers', icon: HardHat, fields: ['minProviderRating', 'providerIds'] },
  { id: 'booking', label: 'Booking rules', icon: CalendarCheck, fields: ['cancellationWindowHours', 'cancellationFeePercent', 'rescheduleWindowHours', 'maxReschedules', 'minAdvanceHours', 'maxAdvanceDays'] }, { id: 'visibility', label: 'Search & visibility', icon: SearchCheck, fields: ['slug'] },
];
const INFO = { address: 'Address', landmark: 'Landmark', alternate_phone: 'Alternate phone', problem_description: 'Description of the problem', photos: 'Photos', preferred_language: 'Preferred language' };

export default function ServiceForm() {
  const { id } = useParams(), [query] = useSearchParams();
  const { data, error, refetch } = useGet(id ? `/admin/services/${id}` : null, { staleTime: Infinity });
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (id && !data) return <DetailSkeleton />;
  return <Editor key={id ?? 'new'} service={data} categoryId={query.get('categoryId') ?? ''} />;
}

function Section({ id, title, hint, children }: { id: string; title: string; hint: string; children: ReactNode }) {
  return <Panel id={id} className="scroll-mt-20" aria-labelledby={`${id}-h`}><div className="border-b px-5 py-4 sm:px-6"><h2 id={`${id}-h`} className="text-base font-semibold">{title}</h2><p className="mt-0.5 text-sm text-muted">{hint}</p></div><div className="space-y-6 px-5 py-6 sm:px-6">{children}</div></Panel>;
}

function Editor({ service, categoryId }: { service?: any; categoryId: string }) {
  const t = useT(); const go = useNavigate(); const can = useCan(); const confirm = useConfirm();
  const start = useMemo(() => (service ? fromApi(service) : { ...fresh(), categoryId }), [service, categoryId]);
  const form = useForm<Values>({ defaultValues: start, mode: 'onTouched' });
  const { formState: { errors, isDirty }, watch, setError, clearErrors } = form;
  const [lang, setLang] = useState('en'), [active, setActive] = useState('basics');
  const v = watch(); const status = service?.status ?? 'draft'; const live = status === 'published';
  const leaving = useRef(false);

  const save = useAction((next: string) => api[service ? 'put' : 'post'](`/admin/services${service ? `/${service.id}` : ''}`, toApi(form.getValues(), next)), {
    success: (_, next) => (next === 'published' ? (live ? 'Changes are live' : 'Service published. It is now live for the apps.') : 'Saved'),
    onSuccess: (r, next) => { leaving.current = true; form.reset(form.getValues()); go(next === 'published' ? `/services/${r.id}` : service ? `/services/${r.id}` : `/services/${r.id}/edit`, { replace: !service }); },
    onError: (e) => { const names = Object.keys(e.fields); if (!names.length) return false; for (const k of names) setError(k as any, { type: 'server', message: e.fields[k] }); reveal(names[0]!); toast.error(e.message, { description: e.fields[names[0]!] !== e.message ? t(e.fields[names[0]!]!) : undefined }); return true; },
  });
  const reveal = (field: string) => {
    const l = /^translations\.(\w+)/.exec(field)?.[1]; if (l) setLang(l);
    const s = SECTIONS.find((x) => x.fields.includes(field.split('.')[0]!)) ?? SECTIONS[0]!;
    setTimeout(() => { document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' }); (document.querySelector(`#${s.id} [aria-invalid=true]`) as HTMLElement | null)?.focus({ preventScroll: true }); }, 50);
  };
  const submit = (next: string) => {
    clearErrors(); const bad: [string, string][] = [];
    if (!v.translations.en!.name.trim()) bad.push(['translations.en.name', 'Service name is required']);
    if (v.commissionValue == null) bad.push(['commissionValue', 'Enter what Homiwell keeps. It can be 0.']);
    if (!v.categoryId) bad.push(['categoryId', 'Choose a category']);
    for (const l of ['te', 'hi']) { const x = v.translations[l]!; if (!x.name.trim() && (x.shortDescription || x.description)) bad.push([`translations.${l}.name`, 'Add the name in this language too']); }
    if (v.availability.some((s) => s.endTime <= s.startTime)) bad.push(['availability', 'Each time slot must end after it starts']);
    if (bad.length) { bad.forEach(([k, m]) => setError(k as any, { message: m })); reveal(bad[0]![0]); return; }
    save.mutate(next);
  };
  // Leaving with unsaved work asks first, both inside the app and when closing the tab.
  const blocker = useBlocker(({ currentLocation: a, nextLocation: b }) => isDirty && !leaving.current && a.pathname !== b.pathname);
  useEffect(() => { if (blocker.state === 'blocked') { blocker.reset(); const to = blocker.location; confirm({ title: t('Leave without saving?'), body: t('Your changes to this service will be lost.'), confirm: t('Leave'), danger: true, run: async () => { leaving.current = true; go(to.pathname + to.search); } }); } }, [blocker.state]); // eslint-disable-line
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (isDirty && !leaving.current) e.preventDefault(); }; addEventListener('beforeunload', h); return () => removeEventListener('beforeunload', h); }, [isDirty]);
  useEffect(() => { leaving.current = false; const o = new IntersectionObserver((es) => { const x = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (x) setActive(x.target.id); }, { rootMargin: '-80px 0px -60% 0px' }); SECTIONS.forEach((s) => { const el = document.getElementById(s.id); if (el) o.observe(el); }); return () => o.disconnect(); }, []);

  const en = v.translations.en!;
  const done: Record<string, boolean> = { basics: !!(en.name && en.shortDescription && en.description && v.categoryId), setup: !!v.durationMinutes, pricing: ['quote', 'free'].includes(v.pricing.model) || v.pricing.amount != null, where: (v.allLocations || !!v.locationIds.length) && (!v.onlineBooking || !!v.availability.length), providers: true, booking: true, visibility: true };
  const wrong = (s: (typeof SECTIONS)[number]) => s.fields.some((f) => f in errors);
  const ready = Object.values(done).every(Boolean);
  return <FormProvider {...form}><form onSubmit={(e) => { e.preventDefault(); submit(live ? 'published' : 'draft'); }} noValidate>
    <PageHead title={service ? en.name || t('Edit service') : t('Add service')} description={t(live ? 'This service is live. Saving updates what customers see straight away.' : 'Save a draft at any time and publish when it is complete.')} />
    <div className="grid gap-6 lg:grid-cols-[216px_minmax(0,1fr)]">
      <nav aria-label={t('Sections')} className="sticky top-15 z-10 -mx-4 overflow-x-auto border-b bg-canvas px-4 py-2 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:top-22 lg:mx-0 lg:self-start lg:border-0 lg:p-0"><ul className="flex gap-1 lg:block lg:space-y-0.5">{SECTIONS.map((s) => { const bad = wrong(s); return <li key={s.id}><a href={`#${s.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(s.id)!.scrollIntoView({ behavior: 'smooth' }); }} aria-current={active === s.id ? 'step' : undefined} className={cn('flex items-center gap-2.5 whitespace-nowrap rounded-control px-3 py-2 text-sm transition-colors', active === s.id ? 'bg-white font-medium text-ink ring-1 ring-line' : 'text-muted hover:text-ink')}><s.icon className={cn('size-4', active === s.id && 'text-brand')} /><span className="flex-1">{t(s.label)}</span>{bad ? <CircleAlert className="size-4 text-danger" aria-label={t('Needs attention')} /> : done[s.id] ? <Check className="size-3.5 text-brand" strokeWidth={2.5} aria-label={t('Complete')} /> : <span className="size-1.5 rounded-full bg-line-strong" />}</a></li>; })}</ul></nav>
      <div className="min-w-0 space-y-5">
        <Basics lang={lang} setLang={setLang} errors={errors} />
        <Setup /><PricingSection /><Where /><Providers /><Booking /><Visibility />
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-canvas/95 px-4 py-3 backdrop-blur-sm sm:mx-0 sm:rounded-t-panel sm:border-x sm:bg-white/95 sm:px-6">
          <span className="mr-auto text-xs text-muted" role="status">{isDirty ? t('Unsaved changes') : service ? t('All changes saved') : ''}</span>
          <Button asChild variant="ghost"><Link to={service ? `/services/${service.id}` : '/services'}>{t('Cancel')}</Link></Button>
          {live ? <Button type="submit" loading={save.isPending}>{t('Save changes')}</Button> : <><Button type="submit" variant={can('services.publish') ? 'outline' : 'primary'} loading={save.isPending && save.variables !== 'published'}>{t(status === 'archived' ? 'Save as draft' : 'Save draft')}</Button>{can('services.publish') && <Button onClick={() => submit('published')} loading={save.isPending && save.variables === 'published'} className={cn(!ready && 'opacity-80')}>{t('Publish')}</Button>}</>}
        </div>
      </div>
    </div>
  </form></FormProvider>;
}

function Basics({ lang, setLang, errors }: { lang: string; setLang: (l: string) => void; errors: any }) {
  const t = useT(); const { watch, setValue } = useFormContext<Values>(); const { data: cats } = useGet<Category[]>('/admin/categories');
  const tr = watch('translations'); const cat = watch('categoryId'); const p = `translations.${lang}`; const main = lang === 'en';
  const chosen = cats?.find((c) => c.id === cat); const rootOf = (c?: Category): Category | undefined => { const up = c?.parentId && cats?.find((x) => x.id === c.parentId); return up ? rootOf(up) : c; };
  const [side, setSide] = useState<'visit' | 'goods'>('visit'), kind = rootOf(chosen)?.kind ?? side, options = categoryOptions(cats?.filter((c) => rootOf(c)?.kind === kind));
  const pick = (k: string) => { if (k === kind) return; setSide(k as typeof side); if (cat) setValue('categoryId', '', { shouldDirty: true }); }; const top = chosen?.parentId ? cats?.find((c) => c.id === chosen.parentId) : undefined;
  return <Section id="basics" title={t('Basic information')} hint={t('What the service is, in the words customers use.')}>
    <Field label={t('What kind of work is it?')} hint={t('Providers see service work and deliveries in two tabs, and each person can do only one of them.')}>{() => <Choice columns={2} label={t('What kind of work is it?')} value={kind} onChange={pick} options={[{ value: 'visit', label: t('Service work'), hint: t('Someone comes to do the work, such as cleaning or repair'), icon: <Wrench /> }, { value: 'goods', label: t('Delivery'), hint: t('Brought to the door by quantity, such as milk or vegetables'), icon: <Package /> }]} />}</Field>
    <div className="flex flex-wrap items-center justify-between gap-3"><div role="tablist" aria-label={t('Language')} className="inline-flex rounded-control bg-[#f1ede7] p-0.5">{LANGUAGES.map((l) => { const x = tr[l.code]!, full = x.name && x.shortDescription && x.description; return <button key={l.code} type="button" role="tab" aria-selected={lang === l.code} onClick={() => setLang(l.code)} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors', lang === l.code ? 'bg-white font-medium shadow-sm' : 'text-muted hover:text-ink')}>{l.native}{errors.translations?.[l.code] ? <CircleAlert className="size-3.5 text-danger" /> : <span className={cn('size-1.5 rounded-full', full ? 'bg-brand' : 'bg-[#c9c3b7]')} title={t(full ? 'Complete' : 'Incomplete')} />}</button>; })}</div>
      {!main && <span className="text-xs text-muted">{t('Leave this empty: we write it from the English by ourselves. What you type here is used instead.')}</span>}</div>
    <div lang={lang} key={lang} className="space-y-5">
      <FormField name={`${p}.name`} label={t('Service name')} required={main} hint={!main && tr.en!.name ? tr.en!.name : undefined}>{(f, a) => <Input {...a} {...f} maxLength={120} placeholder={main ? t('For example, Tap and pipe repair') : ''} />}</FormField>
      <FormField name={`${p}.shortDescription`} label={t('Short description')} hint={main ? t('One line, shown on cards and in search. {n} of 200 characters.', { n: tr[lang]!.shortDescription.length }) : tr.en!.shortDescription}>{(f, a) => <Input {...a} {...f} maxLength={200} />}</FormField>
      <FormField name={`${p}.description`} label={t('Detailed description')} hint={main ? t('What is included, how it works and what costs extra.') : undefined}>{(f, a) => <Textarea {...a} {...f} rows={5} />}</FormField>
      <FormField name={`${p}.inclusions`} label={t('What is included')} hint={t('Press Enter after each item.')}>{(f, a) => <TagInput id={a.id} value={f.value} onChange={f.onChange} placeholder={t('For example, Leak test after the repair')} />}</FormField>
    </div>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="categoryId" label={t('Category')} required hint={top ? t('Subcategory of {name}', { name: top.name }) : cats && !options.length ? <Link to="/categories" className="text-brand underline">{t('Create a category first')}</Link> : t('Choose the most specific one.')}>{(f, a) => <Select {...a} value={f.value} onChange={f.onChange} options={options} placeholder={t('Choose a category')} />}</FormField></div>
    <div className="grid gap-6 sm:grid-cols-[180px_1fr]"><FormField name="thumbnailUrl" label={t('Thumbnail')}>{(f) => <ImageField value={f.value} onChange={f.onChange} label={t('Add thumbnail')} className="aspect-[4/3] w-full" />}</FormField><FormField name="gallery" label={t('Gallery')} hint={t('Up to 12 images. JPEG, PNG or WebP, 8 MB each.')}>{(f) => <GalleryField value={f.value} onChange={f.onChange} />}</FormField></div>
  </Section>;
}
function Setup() {
  const t = useT(); const { watch, setValue } = useFormContext<Values>(); const info = watch('requiredCustomerInfo');
  return <Section id="setup" title={t('Service setup')} hint={t('How the service is delivered and what you need from the customer.')}>
    <FormField name="serviceType" label={t('Where it happens')}>{(f) => <Choice label={t('Where it happens')} value={f.value} onChange={f.onChange} options={[{ value: 'home', label: t('Home service'), hint: t('The provider visits the customer'), icon: <House /> }, { value: 'at_location', label: t('At-location service'), hint: t('The customer goes to the provider'), icon: <Building2 /> }, { value: 'online', label: t('Online service'), hint: t('By phone or video call'), icon: <Video /> }]} />}</FormField>
    <FormField name="offeringType" label={t('What is sold')}>{(f) => <Choice columns={2} label={t('What is sold')} value={f.value} onChange={f.onChange} options={[{ value: 'individual', label: t('Individual service'), hint: t('One job'), icon: <Wrench /> }, { value: 'package', label: t('Package'), hint: t('Several jobs sold together'), icon: <Package /> }]} />}</FormField>
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="durationMinutes" label={t('Estimated duration')} hint={t('Used to stop a provider being booked twice.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={t('minutes')} step={5} />}</FormField></div>
    <Field label={t('Details to collect from the customer')}>{() => <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(INFO).map(([k, l]) => <label key={k} htmlFor={`info-${k}`} className="flex items-center gap-2.5"><Checkbox id={`info-${k}`} checked={info.includes(k)} onChange={(on) => setValue('requiredCustomerInfo', on ? [...info, k] : info.filter((x) => x !== k), { shouldDirty: true })} />{t(l)}</label>)}</div>}</Field>
    <FormField name="translations.en.bookingRequirements" label={t('Booking requirements')} hint={t('What the customer should prepare before the visit. Translate it from Languages & Translations.')}>{(f, a) => <Textarea {...a} {...f} rows={2} placeholder={t('For example, Please keep the main water valve accessible.')} />}</FormField>
  </Section>;
}
function PricingSection() {
  const t = useT(); const { watch, setValue, clearErrors, formState: { errors } } = useFormContext<Values>(); const { model, amount, maxAmount, minimumHours, unit, step, minQuantity, maxQuantity } = watch('pricing'), cats = useGet<Category[]>('/admin/categories').data ?? [], rootOf = (id?: string | null): Category | undefined => { const c = cats.find((x) => x.id === id); return c?.parentId ? rootOf(c.parentId) : c; }, group = rootOf(watch('categoryId')), units = [...new Set([...(group?.units.length ? group.units : UNITS), ...(unit ? [unit] : [])])], advance = watch('advanceAmount');
  const hints: Record<string, string> = { fixed: 'One price for everyone', starting: 'Final price is agreed on site', range: 'A minimum and a maximum', hourly: 'Charged by time', unit: 'Per litre, kilo, piece and so on', quote: 'You send a price after looking at the job', free: 'No charge' };
  const names: Record<string, string> = { fixed: 'Price', starting: 'Starts from', range: 'Minimum price', hourly: 'Price per hour', unit: 'Price for one unit' };
  const preview = model === 'free' ? t('Free') : model === 'quote' ? t('On quotation') : amount == null ? null : model === 'starting' ? `${t('From')} ${inr(amount)}` : model === 'range' ? `${inr(amount)} – ${inr(maxAmount)}` : model === 'hourly' ? `${inr(amount)} / ${t('hr')}, ${t('minimum {n}', { n: inr(amount * (minimumHours ?? 1)) })}` : model === 'unit' ? `${inr(amount)} / ${unit ?? '…'}` : inr(amount);
  // Something in a group that is sold by quantity starts with that kind of price.
  useEffect(() => { if (group?.kind === 'goods' && model === 'fixed' && amount == null) setValue('pricing.model', 'unit'); if (group?.kind === 'visit' && model === 'unit' && amount == null) setValue('pricing.model', 'fixed'); }, [group?.id]); // eslint-disable-line
  useEffect(() => { if (model !== 'unit') return; if (!unit && units[0]) setValue('pricing.unit', units[0]); if (!step) setValue('pricing.step', steps(unit ?? units[0]).includes(0.5) ? 0.5 : 1); }, [model, unit]); // eslint-disable-line
  return <Section id="pricing" title={t('Pricing')} hint={t('Choose how this service is charged. All prices are in rupees.')}>
    <FormField name="pricing.model" label={t('Pricing model')}>{(f) => <Choice label={t('Pricing model')} value={f.value} onChange={f.onChange} options={Object.entries(PRICING).map(([value, l]) => ({ value, label: t(l), hint: t(hints[value]!) }))} />}</FormField>
    {names[model] && <div className="grid gap-5 sm:grid-cols-2"><FormField name="pricing.amount" label={t(names[model])} required>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField>
      {model === 'range' && <FormField name="pricing.maxAmount" label={t('Maximum price')} required>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField>}
      {model === 'hourly' && <FormField name="pricing.minimumHours" label={t('Minimum hours')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={t('hours')} step={0.5} />}</FormField>}
      {model === 'unit' && <><FormField name="pricing.unit" label={t('Unit')} required hint={group && <Link to="/groups" className="hover:text-brand">{t('Units come from the group {name}', { name: group.name })}</Link>}>{(f, a) => <Select {...a} value={f.value} onChange={(x) => { f.onChange(x); setValue('pricing.step', steps(x).includes(0.5) ? 0.5 : 1); setValue('pricing.minQuantity', null); setValue('pricing.maxQuantity', null); }} options={units.map((u) => ({ value: u, label: t(u) }))} />}</FormField>
        <FormField name="pricing.step" label={t('Customers choose in steps of')}>{(f, a) => <Select {...a} value={String(f.value ?? 1)} onChange={(x) => { f.onChange(Number(x)); setValue('pricing.minQuantity', null); setValue('pricing.maxQuantity', null); }} options={[...new Set([...steps(unit), ...(step ? [step] : [])])].sort((x, y) => x - y).map((n) => ({ value: String(n), label: quantity(n, unit) }))} />}</FormField>
        <FormField name="pricing.minQuantity" label={t('Smallest order')} hint={minQuantity ? quantity(minQuantity, unit) : t('Empty means one step')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} step={step ?? 1} suffix={t(unit ?? '')} />}</FormField>
        <FormField name="pricing.maxQuantity" label={t('Largest order')} hint={maxQuantity ? quantity(maxQuantity, unit) : t('Empty means {n}', { n: quantity((step ?? 1) * 20, unit) })}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} step={step ?? 1} suffix={t(unit ?? '')} />}</FormField></>}</div>}
    {preview && <p className="rounded-control bg-canvas px-4 py-3 text-sm"><span className="text-muted">{t('Customers will see')}:</span> <b className="tnum font-semibold">{preview}</b></p>}
    {model !== 'free' && <div className="grid gap-5 sm:grid-cols-2"><FormField name="advanceAmount" label={t('Advance to book')} hint={advance ? t('Customers pay this online when they book. It is taken off their final bill.') : t('Customers book without paying first.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField></div>}
    {model !== 'free' && <div className="border-t pt-6"><h3 className="font-semibold">{t('Who gets what')}</h3><p className="mb-4 mt-0.5 text-sm text-muted">{t('Taken from what the customer pays after any discount. A change applies to new bookings only.')}</p><SplitField value={{ type: watch('commissionType'), value: watch('commissionValue') }} onChange={(x) => { setValue('commissionType', x.type, { shouldDirty: true }); setValue('commissionValue', x.value, { shouldDirty: true }); clearErrors('commissionValue'); }} price={amount} error={errors.commissionValue?.message as string | undefined} /></div>}
  </Section>;
}
function Where() {
  const t = useT(); const { watch } = useFormContext<Values>(); const all = watch('allLocations'), type = watch('serviceType');
  return <Section id="where" title={t('Location & availability')} hint={t('Where the service is offered, and when it can be booked.')}>
    <FormField name="allLocations" label={t('Coverage')}>{(f) => <Choice columns={2} label={t('Coverage')} value={f.value ? 'all' : 'some'} onChange={(x) => f.onChange(x === 'all')} options={[{ value: 'all', label: t('Everywhere we operate'), hint: t('New locations are added automatically') }, { value: 'some', label: t('Selected locations'), hint: t('Choose states, districts, towns or villages') }]} />}</FormField>
    {!all && <FormField name="locationIds" label={t('Locations')} required hint={t('Choosing a district covers every mandal, town and village inside it.')}>{(f, a) => <Picker {...a} source="location" multiple value={f.value} onChange={f.onChange} placeholder={t('Search states, districts, towns and villages')} />}</FormField>}
    {type === 'home' && <div className="grid gap-5 sm:grid-cols-2"><FormField name="serviceRadiusKm" label={t('Service radius')} hint={t('How far a provider travels for this service.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix="km" />}</FormField></div>}
    <FormField name="availability" label={t('Days and time slots')} hint={t('Customers choose from these when booking online.')}>{(f) => <ScheduleField value={f.value} onChange={f.onChange} />}</FormField>
  </Section>;
}
const Toggle = ({ name, label, hint }: { name: keyof Values; label: string; hint?: string }) => { const { watch, setValue } = useFormContext<Values>(); return <SwitchRow label={label} hint={hint} checked={watch(name) as boolean} onChange={(x) => setValue(name, x as never, { shouldDirty: true })} />; };
function Providers() {
  const t = useT(); const allow = useFormContext<Values>().watch('allowProviders'); const can = useCan();
  return <Section id="providers" title={t('Providers')} hint={t('Who can carry out this service.')}>
    <div className="divide-y rounded-[10px] border px-4"><Toggle name="allowProviders" label={t('Let registered providers offer this service')} hint={t('Providers can add it to their profile from the provider app.')} />{allow && <Toggle name="providerApprovalRequired" label={t('Approve each provider first')} hint={t('Requests wait on the provider’s page until you accept them.')} />}</div>
    {can('providers.manage') && <FormField name="providerIds" label={t('Assigned by you')} hint={t('These providers are approved for this service straight away.')}>{(f, a) => <Picker {...a} source="provider" params={{ status: 'approved,active' }} multiple value={f.value} onChange={f.onChange} placeholder={t('Search providers')} />}</FormField>}
    <div className="grid gap-5 sm:grid-cols-2"><FormField name="minProviderRating" label={t('Minimum provider rating')} hint={t('Leave empty for no minimum. New providers without reviews are allowed.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} min={1} max={5} step={0.5} suffix={t('of 5')} />}</FormField></div>
  </Section>;
}
function Booking() {
  const t = useT(); const { watch } = useFormContext<Values>(); const [on, cancel, move] = [watch('onlineBooking'), watch('cancellationAllowed'), watch('rescheduleAllowed')];
  const N = ({ name, label, suffix, hint }: { name: string; label: string; suffix: string; hint?: string }) => <FormField name={name} label={label} hint={hint}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} suffix={suffix} />}</FormField>;
  return <Section id="booking" title={t('Booking rules')} hint={t('What customers can do themselves in the app. Your team can always make changes.')}>
    <div className="rounded-[10px] border px-4"><Toggle name="onlineBooking" label={t('Online booking')} hint={t('When off, customers see the service but must contact you to book.')} /></div>
    <FormField name="confirmationType" label={t('Confirmation')}>{(f) => <Choice columns={2} label={t('Confirmation')} value={f.value} onChange={f.onChange} options={[{ value: 'manual', label: t('Your team confirms'), hint: t('Each request waits for approval') }, { value: 'instant', label: t('Instant'), hint: t('Confirmed as soon as it is booked') }]} />}</FormField>
    {on && <div className="grid gap-5 sm:grid-cols-2">{N({ name: 'minAdvanceHours', label: t('Book at least'), suffix: t('hours ahead') })}{N({ name: 'maxAdvanceDays', label: t('Book at most'), suffix: t('days ahead') })}</div>}
    <div className="rounded-[10px] border px-4 pb-1"><Toggle name="cancellationAllowed" label={t('Customers can cancel')} />{cancel && <div className="grid gap-5 pb-4 sm:grid-cols-2">{N({ name: 'cancellationWindowHours', label: t('Free cancellation until'), suffix: t('hours before') })}{N({ name: 'cancellationFeePercent', label: t('Late cancellation fee'), suffix: t('% of price') })}</div>}</div>
    <div className="rounded-[10px] border px-4 pb-1"><Toggle name="rescheduleAllowed" label={t('Customers can reschedule')} />{move && <div className="grid gap-5 pb-4 sm:grid-cols-2">{N({ name: 'rescheduleWindowHours', label: t('Allowed until'), suffix: t('hours before') })}{N({ name: 'maxReschedules', label: t('Maximum changes'), suffix: t('times') })}</div>}</div>
  </Section>;
}
function Visibility() {
  const t = useT(); const { watch } = useFormContext<Values>(); const en = watch('translations.en'), slug = watch('slug');
  return <Section id="visibility" title={t('Search & visibility')} hint={t('Help customers find this service.')}>
    <div className="divide-y rounded-[10px] border px-4"><Toggle name="isFeatured" label={t('Featured service')} hint={t('Placed first in lists and on the home screen.')} /><Toggle name="isPopular" label={t('Popular service')} hint={t('Shown in the popular section.')} /><Toggle name="showOnHomepage" label={t('Show on homepage')} /></div>
    <FormField name="translations.en.keywords" label={t('Search keywords')} hint={t('Other words people may type, in any language.')}>{(f, a) => <TagInput id={a.id} value={f.value} onChange={f.onChange} placeholder={t('For example, plumber')} />}</FormField>
    <FormField name="slug" label={t('URL slug')} hint={`/services/${slug || slugify(en.name) || '…'}`}>{(f, a) => <Input {...a} {...f} onChange={(e) => f.onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} placeholder={slugify(en.name)} />}</FormField>
    <FormField name="translations.en.seoTitle" label={t('Search title')} hint={t('Leave empty to use the service name.')}>{(f, a) => <Input {...a} {...f} maxLength={120} placeholder={en.name} />}</FormField>
    <FormField name="translations.en.seoDescription" label={t('Search description')}>{(f, a) => <Textarea {...a} {...f} rows={2} maxLength={300} placeholder={en.shortDescription} />}</FormField>
  </Section>;
}
