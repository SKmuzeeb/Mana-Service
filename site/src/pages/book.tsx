import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, LocateFixed, MapPin, Minus, Plus, SearchX, ShoppingBasket, Tag, X, Zap } from '@/components/pictures';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Thumb } from '@/components/icons';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { goldButton } from '@/public/brand';
import { DetailSkeleton, Empty, ErrorState, Skeleton } from '@/components/ui/display';
import { Checkbox, Input, Textarea } from '@/components/ui/fields';
import { api, ApiError } from '@/lib/api';
import { useApiForm, useGet } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { clock, cn, inr, phoneText, price, today, weekdayDate } from '@/lib/utils';
import { phone } from '@/public/sign-in';
import { quantity } from '@/lib/units';
import { Amount, Questions } from '~/components/ask';
import { Step } from '~/components/basket';
import { When } from '~/components/when';
import { useAuth } from '~/lib/auth';
import { askedOf, basket, pickBasket, useBaskets, type Want } from '~/lib/basket';
import { OFTEN, type Every } from '~/lib/repeats';
import { step } from '~/lib/steps';
import { usePlace, useTitle, useWhere } from '~/lib/site';
import type { Address, InBasket, Instant, Me, Service, Sums } from '~/lib/types';
import { Breakdown } from '@/components/breakdown';
import { AT_IT, metres } from '~/lib/near';
import { PriceNote } from './service';

interface Form { scheduledDate: string; startTime: string; hours: number | null; locationId: Ref | null; address: string; landmark: string; phone: string; altPhone: string; notes: string; own: string; contactName: string; contactPhone: string; repeat: '' | Every }
interface Quote extends Sums {  offer: string | null; advance: number; items?: { serviceId: string; price: number | null }[] }
const Part = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => <section className="rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{title}</h2>{hint && <p className="mt-1 text-sm text-muted">{hint}</p>}<div className="mt-5 space-y-4">{children}</div></section>;

export default function Book() {
  const { slug } = useParams(), { t, lang } = useI18n();
  const { data: s, error, refetch } = useGet<Service>(`/public/services/${slug}?lang=${lang}`);
  useTitle(s && `${t('Book')} ${s.name}`);
  if (error) return <div className="wrap py-10"><ErrorState error={error} retry={() => refetch()} /></div>;
  if (!s) return <div className="wrap py-10"><DetailSkeleton /></div>;
  if (!s.onlineBooking) return <div className="wrap py-10"><Empty icon={<SearchX />} title={t('This service cannot be booked online yet.')} action={<Button asChild variant="outline"><Link to="/services">{t('See all services')}</Link></Button>} /></div>;
  return <BookForm s={s} />;
}
interface Bag { group: string; stall: InBasket['stall']; list: Want[]; items: InBasket['items']; top: ReactNode }
/** Everything they chose from one group, and the order itself on the same page. */
export function BasketPage() {
  const { t, lang } = useI18n(), [q] = useSearchParams(), { user, ready } = useAuth(), all = useBaskets(), g = pickBasket(all, q.get('group') ?? undefined), list = g ? all[g]!.list : [], slugs = list.map((x) => x.slug).join(',');
  const got = useQuery({ queryKey: ['/public/basket', slugs, lang], enabled: !!slugs, placeholderData: keepPreviousData, queryFn: () => api.get<InBasket>(`/public/basket?slugs=${slugs}&lang=${lang}`) }), d = got.data;
  useTitle(t('Your basket'));
  // Things that are no longer sold, or are sold out, leave the basket. While the whole shop is closed they stay.
  useEffect(() => { if (!g || !d || got.isPlaceholderData) return; const out = d.stall?.isOpen === false ? [] : d.items.filter((x) => x.inStock === false && list.some((w) => w.id === x.id)), gone = list.filter((w) => !d.items.some((x) => x.id === w.id) || out.some((x) => x.id === w.id)); if (out.length) toast.error(t('{name} is sold out now, so we took it off your list.', { name: out.map((x) => x.name).join(', ') })); if (gone.length) basket.drop(g, gone.map((x) => x.id)); }, [d, got.isPlaceholderData]); // eslint-disable-line
  if (!g) return <div className="wrap py-10"><Empty icon={<ShoppingBasket />} title={t('Your basket is empty')} action={<Button asChild><Link to="/services">{t('See what we have')}</Link></Button>}>{t('Add what you need, and we bring all of it together.')}</Empty></div>;
  if (got.error && !d) return <div className="wrap py-10"><ErrorState error={got.error} retry={() => got.refetch()} /></div>;
  const items = (d?.items ?? []).filter((x) => list.some((w) => w.id === x.id));
  if (!d || !items.length || !ready) return <div className="wrap py-10"><DetailSkeleton /></div>;
  const name = (id: string) => all[id]!.name, others = Object.keys(all);
  const top = <>{others.length > 1 && <div className="mt-4 flex flex-wrap gap-2">{others.map((x) => <Link key={x} to={`/basket?group=${x}`} aria-current={x === g} className={cn('inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium', x === g ? 'border-brand bg-brand text-white' : 'bg-white hover:bg-canvas')}>{name(x)}</Link>)}</div>}{others.length > 1 && <p className="mt-3 rounded-panel border border-sand-line bg-sand p-4 text-sm text-gold-ink">{t('Each basket is its own order, because each shop packs its own. The others stay on hold until you order them.')}</p>}</>;
  if (!user) return <div className="wrap max-w-2xl pt-8"><h1 className="text-[28px] font-semibold tracking-tight">{t('Your basket')}</h1>{top}<div className="mt-6 rounded-panel border p-5 sm:p-6"><Things group={g} list={list} items={items} tried={false} /></div><div className="mt-5 rounded-panel border p-5 text-center"><p>{t('Sign in to place your order. Your basket stays as it is.')}</p><Button asChild size="lg" className="mt-4 w-full"><Link to="/sign-in?next=%2Fbasket">{t('Sign in')}</Link></Button></div></div>;
  return <BookForm key={g} s={{ ...items[0]!, ...d, slug: items.map((x) => x.slug).join(','), name: name(g), kind: 'goods', fields: [], pricing: null, bookingRequirements: null } as unknown as Service} bag={{ group: g, stall: d.stall ?? null, list, items, top }} />;
}
/** What is in the basket, each with its amount and the questions about it. */
function Things({ group, list, items, prices, tried }: Omit<Bag, 'top' | 'stall'> & { prices?: Quote['items']; tried: boolean }) {
  const { t } = useI18n(), asked = askedOf(items, list);
  return <><ul className="divide-y">{items.map((s) => { const w = list.find((x) => x.id === s.id)!, now = prices?.find((x) => x.serviceId === s.id)?.price; return <li key={s.id} className="space-y-3 py-4 first:pt-0 last:pb-0"><div className="flex items-center gap-3"><Thumb src={s.thumbnailUrl} icon={s.categoryIcon} className="size-14" /><div className="min-w-0 flex-1"><Link to={`/services/${s.slug}`} className="font-medium leading-snug hover:text-brand">{s.name}</Link><p className="tnum text-sm text-muted">{price(s.pricing, t)}</p></div><div className="w-36 shrink-0"><Step s={s} />{now != null && <p className="tnum mt-1 text-center text-sm font-semibold">{inr(now)}</p>}</div></div>
    {asked.own(s).length > 0 && <Questions list={asked.own(s)} value={w.answers} onChange={(answers) => basket.put(group, { ...w, answers })} tried={tried} />}</li>; })}</ul>{asked.all.length > 0 && <div className="space-y-4 border-t pt-4"><Questions list={asked.all} value={asked.value} onChange={(v) => { for (const w of list) basket.put(group, { ...w, answers: { ...w.answers, ...v } }); }} tried={tried} /></div>}</>;
}
function BookForm({ s, bag }: { s: Service; bag?: Bag }) {
  const { t } = useI18n(), { user, setUser } = useAuth(), { place } = usePlace(), go = useNavigate(), where = useWhere();
  const home = s.serviceType === 'home', asks = (k: string) => s.requiredCustomerInfo.includes(k), hourly = s.pricing?.model === 'hourly', min = Math.max(1, s.pricing?.minimumHours ?? 1);
  const saved: Ref | null = user!.locationId ? { id: user!.locationId, name: user!.place?.split(', ')[0] ?? '' } : null;
  // Kept from the first look, so the box does not vanish while they type or right after booking.
  const [noPhone] = useState(!user!.phone), mustPay = useRef(false);
  const goods = s.kind === 'goods', sold = s.pricing?.model === 'unit', fields = s.fields ?? [], [amount, setAmount] = useState(s.pricing?.minQuantity ?? 1), [said, setSaid] = useState<Record<string, string>>({}), [tried, setTried] = useState(false), [other, setOther] = useState(false), [used, setUsed] = useState<string | null>(null), [adding, setAdding] = useState(false), [change, setChange] = useState(false);
  const saves = useGet<Address[]>(home ? '/customer/addresses' : null), book = saves.data ?? [];
  // The address where they are, or the one they chose. It brings its own phone number. Without any, they write one here and it is kept.
  const chosen = home && !adding ? book.find((a) => a.id === used) ?? book[0] ?? null : null, typed = home && !chosen, needsMark = !!chosen && asks('landmark') && !chosen.landmark, askPhone = !user!.phone && !(typed ? !other : chosen && !chosen.contactName && chosen.contactPhone);
  const touched = useRef(false), ready = book.length > 0;
  useEffect(() => {
    if (!ready || !navigator.geolocation) return;
    void navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') navigator.geolocation.getCurrentPosition(({ coords }) => {
      const near = book.flatMap((a) => (a.latitude != null && a.longitude != null ? [{ id: a.id, m: metres(coords, { latitude: a.latitude, longitude: a.longitude }) }] : [])).sort((x, y) => x.m - y.m)[0];
      if (near && near.m <= AT_IT && !touched.current) setUsed(near.id);
    }, () => {}, { timeout: 15_000, maximumAge: 60_000 }); }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => { step('book', s.id); }, [s.id]);
  const asked = bag && askedOf(bag.items, bag.list), say = (a: Record<string, string>) => Object.entries(a).filter(([, x]) => x.trim()).map(([key, value]) => ({ key, value })), wanted = bag?.items.map((x) => { const w = bag.list.find((y) => y.id === x.id)!; return { serviceId: x.id, quantity: w.quantity, answers: say(asked!.of(x.id)).filter((a) => x.fields?.some((q) => q.key === a.key)) }; });
  const schema = z.object({
    phone: noPhone && askPhone ? z.string().refine((x) => x.trim() || !mustPay.current, 'Add your mobile number before you pay').refine((x) => !x.trim() || phone.safeParse(x).success, 'Enter a 10-digit Indian mobile number') : z.any(),
    scheduledDate: goods ? z.any() : z.string().min(1, 'Choose a date'), startTime: goods ? z.any() : z.string().min(1, 'Choose a time'), hours: z.any(),
    locationId: typed ? z.any().refine((v) => v?.id, 'Choose your village, town or city') : z.any(),
    address: typed ? z.string().trim().min(5, 'Enter your house number and street').max(200, 'Keep this under 200 characters') : z.string(),
    landmark: asks('landmark') && (typed || needsMark) ? z.string().trim().min(2, 'Name a place nearby, such as a temple or school').max(80) : z.string().max(80),
    altPhone: asks('alternate_phone') ? z.string().trim().min(10, 'Enter another number we can call').max(15) : z.string(),
    repeat: z.any(), own: z.any(), contactName: typed && other ? z.string().trim().min(1, 'Enter their name').max(100) : z.any(), contactPhone: typed ? phone : z.any(),
    notes: asks('problem_description') && !goods ? z.string().trim().min(5, 'Tell us a little about the work').max(800) : z.string().max(800),
  });
  const [code, setCode] = useState(''), [coupon, setCoupon] = useState(''), [couponError, setCouponError] = useState(''), [checking, setChecking] = useState(false);
  const [spot, setSpot] = useState<{ latitude: number; longitude: number } | null>(null), [finding, setFinding] = useState(false);
  const locate = () => { setFinding(true); navigator.geolocation.getCurrentPosition((p) => { const at = { latitude: p.coords.latitude, longitude: p.coords.longitude }; setSpot(at); void api.post<{ place: Ref | null }>('/public/locations/near', at).then((x) => { if (x.place) { form.setValue('locationId', x.place); form.clearErrors('locationId'); } }, () => {}).finally(() => setFinding(false)); }, () => { setFinding(false); toast.error(t('Your phone could not find where you are. Turn on location and try again.')); }, { enableHighAccuracy: true, timeout: 20_000 }); };
  const { form, onSubmit, pending } = useApiForm<Form>(schema, { scheduledDate: '', startTime: '', hours: hourly ? min : null, locationId: place ?? saved, address: user!.address ?? '', landmark: '', phone: '', altPhone: '', notes: '', own: '', contactName: '', contactPhone: user!.phone ?? '', repeat: '' }, async (v) => {
    if (bag?.items.some((x) => x.fields?.some((q) => q.required && !asked!.of(x.id)[q.key]?.trim())) || fields.some((q) => q.required && !said[q.key]?.trim())) { document.getElementById('ask')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); throw new ApiError(422, 'invalid', 'Please answer the questions'); }
    const near = (chosen?.landmark || v.landmark).trim().replace(/^near\s+/i, ''), address = home ? [chosen?.address ?? v.address.trim(), near && `Near ${near}`].filter(Boolean).join(', ') : '';
    const customerNotes = [v.notes.trim(), v.altPhone.trim() && `Alternate phone: ${v.altPhone.trim()}`, asks('preferred_language') && `Preferred language: ${{ te: 'Telugu', hi: 'Hindi' }[document.documentElement.lang] ?? 'English'}`].filter(Boolean).join('\n');
    try {
      const b = await api.post<{ id: string; advance: number }>('/customer/bookings', { ...(wanted ? { items: wanted } : { serviceId: s.id, hours: v.hours, quantity: sold ? amount : null, answers: say(said) }), ...(!goods && { scheduledDate: v.scheduledDate, startTime: v.startTime, repeat: v.repeat || null }), contactName: chosen ? chosen.contactName : typed && other ? v.contactName.trim() : null, contactPhone: chosen ? chosen.contactPhone : typed ? v.contactPhone : null, locationId: chosen?.locationId ?? (typed ? v.locationId!.id : null), address, customerNotes, phone: (noPhone && (askPhone ? v.phone.trim() : chosen?.contactPhone ?? v.contactPhone)) || null, couponCode: coupon || null, ...(chosen ? { latitude: chosen.latitude, longitude: chosen.longitude } : typed && spot) });
      step('booked', s.id);
      // The booking already exists, so a failure to save the address must not look like a failed booking.
      if (typed) await api.post('/customer/addresses', { label: v.own.trim(), locationId: v.locationId!.id, address: v.address.trim(), landmark: near, contactName: other ? v.contactName.trim() : null, contactPhone: v.contactPhone, ...spot }).catch(() => {});
      if (typed && !other) await api.patch<Me>('/customer/me', { address: v.address.trim(), locationId: v.locationId!.id }).then(setUser).catch(() => {});
      else if (noPhone) await api.get<Me>('/customer/me').then(setUser).catch(() => {});
      go(`/bookings/${b.id}?${b.advance > 0 ? 'pay=1' : 'new=1'}`, { replace: true });
      if (bag) basket.clear(bag.group);
    } catch (e) { if (e instanceof ApiError && e.fields.couponCode) { setCoupon(''); setCouponError(e.fields.couponCode); } const x = e instanceof ApiError && bag?.items.find((y) => e.fields[`items.${y.id}`]); if (x) throw new ApiError(422, 'invalid', `${x.name}: ${t((e as ApiError).fields[`items.${x.id}`]!)}`); throw e; }
  });
  const v = form.watch(), at = chosen?.locationId ?? v.locationId?.id, { errors } = form.formState;
  const ask = wanted ? { items: wanted.map(({ serviceId, quantity }) => ({ serviceId, quantity })) } : { serviceId: s.id, hours: v.hours, quantity: sold ? amount : null };
  const quote = useQuery({ queryKey: ['/customer/quote', ask, coupon], placeholderData: keepPreviousData, queryFn: () => api.post<Quote>('/customer/quote', { ...ask, couponCode: coupon || null }) });
  const apply = async () => {
    if (!code.trim()) return; setChecking(true); setCouponError('');
    try { await api.post('/customer/quote', { ...ask, couponCode: code.trim() }); setCoupon(code.trim().toUpperCase()); setCode(''); } catch (e) { setCouponError((e as ApiError).fields?.couponCode ?? (e as Error).message); } finally { setChecking(false); }
  };
  mustPay.current = !!quote.data?.advance;
  const q = quote.data, open = s.pricing?.model === 'starting' || s.pricing?.model === 'range';
  const summary = <>
    <div className="flex items-center gap-3"><Thumb src={s.thumbnailUrl} icon={s.categoryIcon} className="size-12" /><div className="min-w-0"><p className="text-base font-semibold leading-snug">{s.name}</p><p className="text-xs text-muted">{where(s.serviceType)}</p></div></div>
    <p className="mt-4 border-t pt-4 text-sm">{goods ? <span className="flex items-center gap-2 font-medium text-brand"><Zap className="size-4" />{t('Instant delivery')}</span> : v.scheduledDate ? <><span className="font-medium">{weekdayDate(v.scheduledDate)}</span>{v.startTime && <>, {clock(v.startTime)}</>}</> : <span className="text-muted">{t('No date chosen yet')}</span>}</p>
    <div className="mt-4 border-t pt-4">{coupon ? <p className="flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-deep"><Tag className="size-4" /><span className="font-medium">{coupon}</span>{t('applied')}<button type="button" onClick={() => setCoupon('')} aria-label={t('Remove coupon')} className="ml-auto rounded p-1 hover:bg-brand/10"><X className="size-4" /></button></p>
      : <div><label htmlFor="coupon" className="mb-1.5 block text-sm font-medium">{t('Coupon')}</label><div className="flex gap-2"><Input id="coupon" value={code} maxLength={20} aria-invalid={couponError ? true : undefined} aria-describedby="coupon-n" onChange={(e) => { setCode(e.target.value.toUpperCase()); setCouponError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void apply(); } }} /><Button variant="outline" loading={checking} onClick={apply}>{t('Apply')}</Button></div></div>}
      {couponError && <p id="coupon-n" role="alert" className="mt-1.5 text-xs text-danger">{t(couponError)}</p>}</div>
    <dl className="mt-4 space-y-2 border-t pt-4 text-sm">{quote.error ? <p className="text-danger">{t('The price could not be loaded.')} <button type="button" className="font-medium underline" onClick={() => quote.refetch()}>{t('Try again')}</button></p> : !q ? <><Skeleton /><Skeleton className="w-2/3" /></> : q.price == null ? <p>{t('We send you a price after seeing the details.')}</p> : <>
      {bag ? bag.items.map((x) => <div key={x.id} className="flex justify-between gap-4"><dt className="text-muted">{x.name} ({quantity(bag.list.find((w) => w.id === x.id)?.quantity, x.pricing.unit, t)})</dt><dd className="tnum">{inr(q.items?.find((y) => y.serviceId === x.id)?.price)}</dd></div>) : <div className="flex justify-between"><dt className="text-muted">{t('Price')}{hourly && ` (${t('{n} hours', { n: v.hours ?? min })})`}{sold && ` (${quantity(amount, s.pricing.unit, t)})`}</dt><dd className="tnum">{open ? price(s.pricing, t) : inr(q.price)}</dd></div>}
      <Breakdown b={q} offer={q.offer} />
      <div className="flex items-baseline justify-between border-t pt-3 text-base font-semibold"><dt>{t(open ? 'From' : 'Total')}</dt><dd className="tnum">{inr(q.total)}</dd></div></>}</dl>
    {!!q?.advance && <div className="mt-4 rounded-lg border border-sand-line bg-sand p-3.5 text-sm text-gold-ink"><p className="flex justify-between gap-3 font-semibold"><span>{t(goods ? 'Pay now to order' : 'Pay now to book')}</span><span className="tnum">{inr(q.advance)}</span></p><p className="mt-1">{t('It is part of your final bill, not extra.')}{!!q.total && !open && q.total > q.advance && ` ${t(goods ? 'You pay the remaining {amount} when it comes.' : 'After the work you pay {amount}.', { amount: inr(q.total - q.advance) })}`}</p></div>}
    {open && <PriceNote s={s} />}
  </>;
  // Each shop has its own least amount, and may be closed for now.
  // Nobody chooses a time for a delivery. It comes right away, so it can only be ordered while the shop is open and somebody can bring it.
  const now = useGet<Instant>(goods ? `/public/instant?slugs=${s.slug}${home && at ? `&locationId=${at}` : ''}` : null, { refetchInterval: 60_000 }).data, wait = goods && now?.open === false && now;
  const less = bag?.stall && q?.price != null ? Math.max(0, bag.stall.minOrder - q.price) : 0, shut = bag?.stall?.isOpen === false, more = bag?.stall ? `/stalls/${bag.stall.id}` : '/';
  /** Why the button does not work, said beside it, because the longer note is at the top of the page. */
  const stop = shut ? t('This shop is closed for now') : wait ? t(wait.why === 'closed' ? 'This shop is closed now' : wait.why === 'area' ? 'This shop does not deliver to you now' : 'Nobody is delivering at this hour') : less > 0 ? t('Add {amount} more to order', { amount: inr(less) }) : null;
  const send = <>{stop && <p className="mb-2 text-center text-sm font-medium text-danger">{stop}</p>}<Button type="submit" disabled={!!stop} form="book" size="lg" className={cn(goldButton, 'w-full')} loading={pending}>{q?.advance ? t(goods ? 'Pay {amount} and order' : 'Pay {amount} and book', { amount: inr(q.advance) }) : t(goods ? 'Place order' : s.confirmationType === 'instant' ? 'Confirm booking' : 'Send booking request')}</Button></>;
  return <div className="wrap pt-8"><Link to={bag ? more : `/services/${s.slug}`} className="text-sm text-muted hover:text-brand">← {s.name}</Link><h1 className="mt-2 text-[28px] font-semibold tracking-tight">{t(bag ? 'Your basket' : goods ? 'Your order' : 'Book a visit')}</h1>{bag?.top}{!shut && wait && <p role="status" className="mt-4 rounded-panel bg-danger-soft p-4 text-sm text-danger"><b className="block font-semibold">{t(wait.why === 'closed' ? 'This shop is closed now' : wait.why === 'area' ? 'This shop does not deliver to you now' : 'Nobody is delivering at this hour')}</b>{wait.opensAt ? t('Opens: {day}, {time}. Your list stays here until then.', { day: wait.opensOn === today() ? t('Today') : weekdayDate(wait.opensOn), time: clock(wait.opensAt) }) : t('Your list stays here. Please try again later.')}</p>}{(shut || less > 0) && <p role="status" className={cn('mt-4 rounded-panel p-4 text-sm', shut ? 'bg-danger-soft text-danger' : 'border border-sand-line bg-sand text-gold-ink')}><b className="block font-semibold">{shut ? t('This shop is closed for now') : t('Add {amount} more to order', { amount: inr(less) })}</b>{shut ? t('Your list stays here. Please order when it opens again.') : t('{name} takes orders from {amount}.', { name: bag!.stall!.name, amount: inr(bag!.stall!.minOrder) })}</p>}
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8"><FormProvider {...form}><form id="book" onSubmit={(e) => { setTried(true); return onSubmit(e); }} noValidate className="min-w-0 space-y-5">
      {bag && <div id="ask"><Part title={t('What we bring')}><Things {...bag} prices={q?.items} tried={tried} /><Button asChild variant="soft"><Link to={more}><Plus />{t('Add more')}</Link></Button></Part></div>}
      {(sold || fields.length > 0) && <div id="ask"><Part title={t(sold ? 'How much do you need?' : 'A few details')}>{sold && <Amount p={s.pricing} value={amount} onChange={setAmount} />}<Questions list={fields} value={said} onChange={setSaid} tried={tried} /></Part></div>}
      {!goods && <Part title={t('When should we come?')} hint={s.durationMinutes && !hourly ? undefined : hourly ? t('Choose how long you need, then a date and time.') : undefined}>
        {hourly && <div className="flex items-center gap-4"><span className="text-sm font-medium">{t('Hours')}</span><Button variant="outline" size="icon" aria-label={t('Fewer hours')} disabled={(v.hours ?? min) <= min} onClick={() => form.setValue('hours', (v.hours ?? min) - 1)}><Minus /></Button><span className="tnum w-6 text-center font-semibold" aria-live="polite">{v.hours}</span><Button variant="outline" size="icon" aria-label={t('More hours')} disabled={(v.hours ?? min) >= 12} onClick={() => form.setValue('hours', (v.hours ?? min) + 1)}><Plus /></Button></div>}
        <When slug={s.slug} place={home ? at : undefined} availability={s.availability} rules={s.rules} date={v.scheduledDate} time={v.startTime} dateError={errors.scheduledDate?.message} timeError={v.scheduledDate ? errors.startTime?.message : undefined} onChange={(d, x) => { form.setValue('scheduledDate', d); form.setValue('startTime', x); form.clearErrors(x ? ['scheduledDate', 'startTime'] : 'scheduledDate'); if (x) step('time', s.id); }} />
        <div><p id="often" className="text-sm font-medium">{t('How often?')}</p><div role="radiogroup" aria-labelledby="often" className="mt-2 flex flex-wrap gap-2">{(['', 'week', '2weeks', 'month'] as const).map((x) => <button key={x} type="button" role="radio" aria-checked={v.repeat === x} onClick={() => form.setValue('repeat', x)} className={cn('min-h-10 rounded-full border px-4 text-sm font-medium', v.repeat === x ? 'border-brand bg-brand text-white' : 'hover:border-brand/50')}>{t(x ? OFTEN[x] : 'Just once')}</button>)}</div>{v.repeat && <p className="mt-2 text-sm text-muted">{t('We book the next visit a few days before and tell you. You can skip, move or stop it at any time.')}</p>}</div>
      </Part>}
      {home && <Part title={t(goods ? 'Where should we bring it?' : 'Where is the work?')}>
        {saves.isPending ? <Skeleton className="h-16" /> : chosen ? <>
          <div className="space-y-2">{(change ? book : [chosen]).map((a) => { const on = a.id === chosen.id; return <button key={a.id} type="button" aria-pressed={on} onClick={() => { touched.current = true; setUsed(a.id); setChange(!change); }} className={cn('flex w-full items-center gap-3 rounded-panel border p-4 text-left hover:border-brand', on && 'border-brand bg-sand')}><MapPin className="size-5 shrink-0 text-brand" /><span className="min-w-0 flex-1"><span className="block font-semibold">{a.label ? t(a.label) : a.address}</span><span className="block text-sm text-muted">{[a.label && a.address, a.landmark, a.place].filter(Boolean).join(', ')}</span>{a.contactPhone && <span className="tnum block text-sm font-medium">{[a.contactName, phoneText(a.contactPhone)].filter(Boolean).join(' • ')}</span>}</span>{change ? on && <Check className="size-5 text-brand" /> : <span className="shrink-0 text-sm font-medium text-brand">{t('Change')}</span>}</button>; })}</div>
          {change && <Button variant="soft" onClick={() => { touched.current = true; setAdding(true); setChange(false); form.setValue('address', ''); }}><Plus />{t('Add another address')}</Button>}
          {needsMark && <FormField name="landmark" label={t('Nearby landmark')} required hint={t('A temple, school or shop that is easy to find.')}>{(f, a) => <Input {...a} {...f} />}</FormField>}
        </> : <>
          {book.length > 0 && <Button variant="outline" size="sm" onClick={() => setAdding(false)}>{t('Use a saved address')}</Button>}
          {'geolocation' in navigator && (spot ? <p role="status" className="flex items-center gap-2 text-sm text-brand-deep"><LocateFixed className="size-4 text-brand" />{t('Exact spot saved')}<button type="button" className="font-medium underline" onClick={() => setSpot(null)}>{t('Remove')}</button></p> : <div><Button variant="soft" loading={finding} onClick={locate}><LocateFixed />{t('Detect my current location')}</Button><p className="mt-1.5 text-xs text-muted">{t('Then the person who comes finds your exact door in Maps. Use it when you are at this address.')}</p></div>)}
          <FormField name="locationId" label={t('Village, town or city')} required>{(f, a) => <Picker {...a} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
          <FormField name="address" label={t('House number and street')} required>{(f, a) => <Input {...a} {...f} autoComplete="street-address" />}</FormField>
          <div className="grid gap-4 sm:grid-cols-2"><FormField name="landmark" label={t('Nearby landmark')} required={asks('landmark')} hint={t('A temple, school or shop that is easy to find.')}>{(f, a) => <Input {...a} {...f} />}</FormField><FormField name="own" label={t('Name of the address (optional)')}>{(f, a) => <Input {...a} {...f} maxLength={30} placeholder={t('For example, Farm')} />}</FormField></div>
          <FormField name="contactPhone" label={t(other ? 'Their mobile number' : 'Phone number')} required hint={t(other ? 'The person who comes will meet and call them. You book, pay and see everything here.' : 'The person who comes sees this number and calls it.')}>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" autoComplete={other ? 'off' : 'tel'} placeholder="98480 12345" />}</FormField>
          <label className="flex items-center gap-2.5 text-sm"><Checkbox checked={other} onChange={(x) => { setOther(x); if (x ? v.contactPhone === (user!.phone ?? '') : !v.contactPhone) form.setValue('contactPhone', x ? '' : user!.phone ?? ''); }} />{t('Someone else is at this address')}</label>
          {other && <FormField name="contactName" label={t('Their name')} required>{(f, a) => <Input {...a} {...f} autoComplete="off" />}</FormField>}
        </>}
      </Part>}
      <Part title={t(goods ? 'Anything else?' : 'Tell us about the work')}>
        <FormField name="notes" label={t(goods ? 'Your notes' : 'What needs doing?')} required={asks('problem_description') && !goods} hint={s.bookingRequirements || undefined}>{(f, a) => <Textarea {...a} {...f} rows={4} />}</FormField>
        {noPhone && askPhone && <FormField name="phone" label={t('Mobile number')} required={!!q?.advance} hint={t(q?.advance ? 'Needed for the payment. The person who comes can also call you.' : 'So that the person who comes can call you.')}>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />}</FormField>}
        {asks('alternate_phone') && <FormField name="altPhone" label={t('Another phone number')} required>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" />}</FormField>}
      </Part>
    </form></FormProvider>
    <aside><div className="rounded-panel border p-5 lg:sticky lg:top-24">{summary}<div className="mt-5 hidden lg:block">{send}{q && !q.advance && <p className="mt-3 text-center text-xs text-muted">{t('Nothing to pay online.')}</p>}</div></div></aside></div>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">{send}</div>
  </div>;
}
