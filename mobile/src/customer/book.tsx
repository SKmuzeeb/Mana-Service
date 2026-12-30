import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, ApiError } from '../lib/api';
import { clock, dayName, inr, price, qty } from '../lib/format';
import { cleanPhone, phoneError, useForm, useGet } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { locate } from '../lib/phone';
import { useMe, useSession } from '../lib/session';
import type { Customer, InBasket, Instant, Ref, Service } from '../lib/types';
import { useGo, type Pages } from '../shared/nav';
import { Basket, CircleCheck, LocateFixed, Lock, Minus, Plus, Tag, X, Zap } from '../ui/icons';
import { Button, Card, Chip, Dot, Empty, Failed, H, Head, IconButton, Info, Input, Line, Loading, Notice, Photo, Screen, Skeleton, T, Tick } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { AddressRow, forOther, newWho, useAddresses, whoBody, whoErrors, WhoFields, type Who } from './address';
import { Amount, Questions } from './ask';
import { askedOf, basket, pickBasket, Step, useBaskets, useInside, useTidy, type Want } from './basket';
import { priceNote } from './service';
import { usePlace } from './place';
import { When } from './when';

interface Quote { price: number | null; discount: number; total: number | null; offer: string | null; advance: number; items?: { serviceId: string; price: number | null }[] }
const Part = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => <Card style={{ gap: 12 }}><View style={[row, { gap: 8 }]}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}><T s="tiny" w="semi" color={C.goldInk}>{n}</T></View><T s="title" w="bold" accessibilityRole="header" style={{ flex: 1 }}>{title}</T></View>{children}</Card>;
export function BookPage() {
  const { slug } = useRoute<RouteProp<Pages, 'Book'>>().params, t = useT(), { user } = useSession(), { data: s, error, refetch } = useGet<Service>(`/public/services/${slug}`);
  if (error && !s) return <Screen head={<Head title={t('Book a visit')} />}><Failed error={error} retry={refetch} /></Screen>;
  if (!user) return <AskIn title="Book a visit" />;
  if (!s) return <Screen head={<Head title={t('Book a visit')} />}><Loading rows={3} height={170} /></Screen>;
  return <BookForm s={s} />;
}
function AskIn({ title }: { title: string }) {
  const t = useT(), nav = useGo();
  return <Screen head={<Head title={t(title)} />}><Card style={{ gap: 14, alignItems: 'center', paddingVertical: 32 }}><Dot icon={Lock} tone="amber" size={64} /><T s="title" w="bold" center>{t('Sign in to book')}</T><T center color={C.soft}>{t('We need your name and address for the visit.')}</T><Button style={{ alignSelf: 'stretch' }} onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" style={{ alignSelf: 'stretch' }} onPress={() => nav.navigate('SignUp')}>{t('Create account')}</Button></Card></Screen>;
}
/** Everything they chose from one group, and the order itself on the same page. */
export function BasketPage() {
  const { group } = useRoute<RouteProp<Pages, 'Basket'>>().params, t = useT(), nav = useGo(), { user } = useSession(), all = useBaskets(), g = pickBasket(all, group), list = g ? all[g]!.list : [], q = useInside(list);
  useTidy(g ?? '', list, q.data, !q.isPlaceholderData);
  const others = Object.keys(all), head = <Head title={t('Your basket')} sub={g ? all[g]!.name : undefined} />;
  const back = () => (g && q.data?.stall ? nav.navigate('Stall', { id: g, name: all[g]!.name }) : nav.canGoBack() ? nav.goBack() : nav.navigate('Tabs'));
  if (!g || (q.data && !q.data.items.length)) return <Screen head={head}><Empty icon={Basket} title={t('Your basket is empty')} action={t('See what we have')} onPress={back}>{t('Add what you need, and we bring all of it together.')}</Empty></Screen>;
  if (q.error && !q.data) return <Screen head={head}><Failed error={q.error} retry={q.refetch} /></Screen>;
  if (!q.data) return <Screen head={head}><Loading rows={3} height={150} /></Screen>;
  const top = others.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{others.map((x) => <Chip key={x} on={x === g} onPress={() => nav.setParams({ group: x })}>{all[x]!.name}</Chip>)}</View>;
  const items = q.data.items.filter((x) => list.some((w) => w.id === x.id));
  if (!items.length) return <Screen head={head}><Loading rows={3} height={150} /></Screen>;
  if (!user) return <Screen head={head}>{top}<Card style={{ gap: 14 }}><Things group={g} list={list} items={items} tried={false} /></Card><Card style={{ gap: 14 }}><T center>{t('Sign in to place your order. Your basket stays as it is.')}</T><Button next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" onPress={() => nav.navigate('SignUp')}>{t('Create account')}</Button></Card></Screen>;
  return <BookForm key={g} s={{ ...items[0]!, ...q.data, slug: items.map((x) => x.slug).join(','), kind: 'goods', fields: [], pricing: null as never, bookingRequirements: null } as unknown as Service} bag={{ group: g, stall: q.data.stall ?? null, list, items, head, top, more: back }} />;
}
interface Bag { group: string; stall: InBasket['stall']; list: Want[]; items: InBasket['items']; head: ReactNode; top: ReactNode; more: () => void }
/** What is in the basket, each with its amount and the questions about it. */
function Things({ group, list, items, prices, tried }: Pick<Bag, 'group' | 'list' | 'items'> & { prices?: Quote['items']; tried: boolean }) {
  const t = useT(), asked = askedOf(items, list);
  return <>{items.map((s, i) => { const w = list.find((x) => x.id === s.id)!, now = prices?.find((x) => x.serviceId === s.id)?.price; return <View key={s.id} style={{ gap: 12, borderTopWidth: i ? 1 : 0, borderColor: C.line, paddingTop: i ? 14 : 0 }}><View style={[row, { gap: 12 }]}><Photo src={s.thumbnailUrl} icon={s.categoryIcon} style={{ width: 60, height: 60 }} /><View style={{ flex: 1, gap: 2 }}><T w="semi">{s.name}</T><T s="small" color={C.soft}>{price(s.pricing, t)}</T></View><View style={{ width: 124, gap: 4 }}><Step s={s} />{now != null && <T s="small" w="bold" color={C.navy} center>{inr(now)}</T>}</View></View>
    {asked.own(s).length > 0 && <Questions list={asked.own(s)} value={w.answers} onChange={(answers) => basket.put(group, { ...w, answers })} tried={tried} />}</View>; })}{asked.all.length > 0 && <View style={{ gap: 12, borderTopWidth: 1, borderColor: C.line, paddingTop: 14 }}><Questions list={asked.all} value={asked.value} onChange={(v) => { for (const w of list) basket.put(group, { ...w, answers: { ...w.answers, ...v } }); }} tried={tried} /></View>}</>;
}
function BookForm({ s, bag }: { s: Service; bag?: Bag }) {
  const { t, lang } = useI18n(), me = useMe(), { setUser } = useSession(), { place, address: picked, choose } = usePlace(), nav = useGo(), saved = useAddresses();
  const home = s.serviceType === 'home', asks = (k: string) => s.requiredCustomerInfo.includes(k), hourly = s.pricing?.model === 'hourly', min = Math.max(1, s.pricing?.minimumHours ?? 1), goods = s.kind === 'goods', sold = s.pricing?.model === 'unit', fields = s.fields ?? [];
  // A saved address when they have one, otherwise they write it here.
  const chosen = home && saved.data?.length ? saved.data.find((a) => a.id === picked?.id) ?? saved.data[0]! : null, needsMark = !!chosen && asks('landmark') && !chosen.landmark;
  const [spot, setSpot] = useState<{ latitude: number; longitude: number } | null>(null), [finding, setFinding] = useState(false), [code, setCode] = useState(''), [coupon, setCoupon] = useState(''), [couponError, setCouponError] = useState(''), [checking, setChecking] = useState(false);
  // Kept from the first look, so the box does not vanish right after booking. Nobody pays without a number to call.
  const [noPhone] = useState(!me.phone), mustPay = useRef(false);
  /** Their own number, when the address already has it, so it is not asked twice. */
  const ownCall = (v: Who) => (!home ? null : chosen ? (chosen.contactName ? null : chosen.contactPhone) : forOther(v) ? null : cleanPhone(v.call));
  const asked = bag && askedOf(bag.items, bag.list), unanswered = !!bag?.items.some((x) => x.fields?.some((q) => q.required && !asked!.of(x.id)[q.key]?.trim()));
  const said = (a: Record<string, string>) => Object.entries(a).filter(([, x]) => x.trim()).map(([key, value]) => ({ key, value })), wanted = bag?.items.map((x) => { const w = bag.list.find((y) => y.id === x.id)!; return { serviceId: x.id, quantity: w.quantity, answers: said(asked!.of(x.id)).filter((a) => x.fields?.some((q) => q.key === a.key)) }; });
  const f = useForm({ day: '', time: '', hours: min, quantity: s.pricing?.minQuantity ?? 1, answers: {} as Record<string, string>, ...newWho(me.phone), place: place ?? (me.locationId ? { id: me.locationId, name: me.place?.split(', ')[0] ?? '' } : null) as Ref | null, address: me.address ?? '', landmark: '', phone: '', altPhone: '', notes: '', keep: true },
    (v) => ({ answers: unanswered || fields.some((q) => q.required && !v.answers[q.key]?.trim()) ? 'Please answer the questions' : undefined, ...(home && !chosen ? whoErrors(v) : {}), phone: !noPhone || ownCall(v) != null ? undefined : v.phone.trim() ? phoneError(v.phone) : mustPay.current ? 'Add your mobile number before you pay' : undefined, day: goods ? undefined : !v.day ? 'Choose a date' : !v.time ? 'Choose a time' : undefined, place: home && !chosen && !v.place ? 'Choose your village, town or city' : undefined, address: home && !chosen && v.address.trim().length < 5 ? 'Enter your house number and street' : undefined, landmark: home && asks('landmark') && (!chosen || needsMark) && v.landmark.trim().length < 2 ? 'Name a place nearby, such as a temple or school' : undefined, altPhone: asks('alternate_phone') || v.altPhone.trim() ? phoneError(v.altPhone) : undefined, notes: !goods && asks('problem_description') && v.notes.trim().length < 5 ? 'Tell us a little about the work' : undefined }),
    async (v) => {
      const near = (chosen?.landmark || v.landmark).trim().replace(/^near\s+/i, ''), address = home ? [chosen ? chosen.address : v.address.trim(), near && `Near ${near}`].filter(Boolean).join(', ') : '';
      const customerNotes = [v.notes.trim(), v.altPhone.trim() && `Alternate phone: ${cleanPhone(v.altPhone)}`, asks('preferred_language') && `Preferred language: ${{ te: 'Telugu', hi: 'Hindi' }[lang] ?? 'English'}`].filter(Boolean).join('\n');
      try {
        const b = await api.post<{ id: string; advance: number }>('/customer/bookings', { ...(wanted ? { items: wanted } : { serviceId: s.id, hours: hourly ? v.hours : null, quantity: sold ? v.quantity : null, answers: said(v.answers) }), ...(!goods && { scheduledDate: v.day, startTime: v.time }), contactName: home ? (chosen ?? whoBody(v)).contactName : null, contactPhone: home ? (chosen ?? whoBody(v)).contactPhone : null, locationId: home ? chosen?.locationId ?? v.place!.id : null, address, customerNotes, phone: (noPhone && (ownCall(v) ?? cleanPhone(v.phone))) || null, couponCode: coupon || null, ...(chosen ? { latitude: chosen.latitude, longitude: chosen.longitude } : spot) });
        // The booking exists by now, so a failure to save the address must not look like a failed booking.
        if (home && !chosen && v.keep) { void api.post('/customer/addresses', { ...whoBody(v), locationId: v.place!.id, address: v.address.trim(), landmark: near, ...spot }).then(() => saved.refetch(), () => {}); if (!forOther(v)) void api.patch<Customer>('/customer/me', { address: v.address.trim(), locationId: v.place!.id }).then(setUser, () => {}); }
        else if (noPhone) void api.get<Customer>('/customer/me').then(setUser, () => {});
        const at = { index: 1, routes: [{ name: 'Tabs' as const }, { name: 'Booking' as const, params: { id: b.id, fresh: true } }] };
        nav.reset(b.advance > 0 ? { index: 2, routes: [...at.routes, { name: 'Pay' as const, params: { id: b.id } }] } : at);
        if (bag) basket.clear(bag.group);
      } catch (e) {
        const x = (e as ApiError).fields ?? {};
        if (x.couponCode) { setCoupon(''); setCouponError(x.couponCode); }
        const about = bag?.items.find((y) => x[`items.${y.id}`]);
        toast(`${about ? `${about.name}: ` : ''}${t(Object.values(x)[0] ?? (e as Error).message)}`, 'bad'); throw e;
      }
    });
  const { v } = f, body = wanted ? { items: wanted.map(({ serviceId, quantity }) => ({ serviceId, quantity })) } : { serviceId: s.id, hours: hourly ? v.hours : null, quantity: sold ? v.quantity : null };
  const q = useQuery({ queryKey: ['/quote', body, coupon], placeholderData: keepPreviousData, queryFn: () => api.post<Quote>('/customer/quote', { ...body, couponCode: coupon || null }) }), quote = q.data, open = s.pricing?.model === 'starting' || s.pricing?.model === 'range', note = priceNote(s);
  mustPay.current = !!quote?.advance;
  const apply = async () => { if (!code.trim()) return; setChecking(true); setCouponError(''); try { await api.post('/customer/quote', { ...body, couponCode: code.trim() }); setCoupon(code.trim().toUpperCase()); setCode(''); } catch (e) { setCouponError((e as ApiError).fields?.couponCode ?? (e as Error).message); } finally { setChecking(false); } };
  const find = async () => { setFinding(true); const p = await locate().catch(() => null); setFinding(false); if (p) setSpot(p); else toast('Your phone could not find where you are. Turn on location and try again.', 'bad'); };
  // Each shop has its own least amount, and may be closed for now.
  // Nobody chooses a time for a delivery. It comes right away, so it can only be ordered while the shop is open and somebody can bring it.
  const now = useGet<Instant>('/public/instant', { slugs: s.slug, locationId: home ? chosen?.locationId ?? v.place?.id : undefined }, { on: goods, every: 60_000 }).data, wait = goods && now?.open === false && now;
  const less = bag?.stall && quote?.price != null ? Math.max(0, bag.stall.minOrder - quote.price) : 0, shut = bag?.stall?.isOpen === false;
  let n = 0;
  return <Screen head={bag?.head ?? <Head title={t(goods ? 'Your order' : 'Book a visit')} sub={`${s.name} • ${price(s.pricing, t)}`} />} footer={<Button next busy={f.busy} disabled={shut || !!wait || less > 0} onPress={() => void f.submit()}>{quote?.advance ? t(goods ? 'Pay {amount} and order' : 'Pay {amount} and book', { amount: inr(quote.advance) }) : t(goods ? 'Place order' : s.confirmationType === 'instant' ? 'Confirm booking' : 'Send booking request')}</Button>}>
    {!shut && wait && <Notice tone="red" title={t(wait.why === 'closed' ? 'This shop is closed now' : wait.why === 'area' ? 'This shop does not deliver to you now' : 'Nobody is delivering at this hour')}>{wait.opensAt ? t('Opens: {day}, {time}. Your list stays here until then.', { day: dayName(wait.opensOn!, t), time: clock(wait.opensAt) }) : t('Your list stays here. Please try again later.')}</Notice>}
    {bag && <>{bag.top}{!!bag.top && <Notice tone="amber">{t('Each basket is its own order, because each shop packs its own. The others stay on hold until you order them.')}</Notice>}{shut ? <Notice tone="red" title={t('This shop is closed for now')}>{t('Your list stays here. Please order when it opens again.')}</Notice> : less > 0 && <Notice tone="amber" title={t('Add {amount} more to order', { amount: inr(less) })}>{t('{name} takes orders from {amount}.', { name: bag.stall!.name, amount: inr(bag.stall!.minOrder) })}</Notice>}<Part n={++n} title={t('What we bring')}><Things {...bag} prices={quote?.items} tried={!!f.errors.answers} /><Button kind="soft" small icon={Plus} onPress={bag.more}>{t('Add more')}</Button></Part></>}
    {(sold || fields.length > 0) && <Part n={++n} title={t(sold ? 'How much do you need?' : 'A few details')}>{sold && <Amount p={s.pricing!} value={v.quantity} onChange={f.put('quantity')} />}<Questions list={fields} value={v.answers} onChange={f.put('answers')} tried={!!f.errors.answers} /></Part>}
    {!goods && <Part n={++n} title={t('When should we come?')}>{hourly && <View style={[row, { justifyContent: 'space-between' }]}><T w="semi">{t('Hours')}</T><View style={[row, { gap: 16 }]}><IconButton icon={Minus} label={t('Fewer hours')} bg={C.low} color={C.navy} disabled={v.hours <= min} onPress={() => f.put('hours')(v.hours - 1)} /><T s="title" w="bold" style={{ minWidth: 26, textAlign: 'center' }}>{v.hours}</T><IconButton icon={Plus} label={t('More hours')} bg={C.low} color={C.navy} disabled={v.hours >= 12} onPress={() => f.put('hours')(v.hours + 1)} /></View></View>}
      <When s={s} place={home ? chosen?.locationId ?? v.place?.id : undefined} day={v.day} time={v.time} error={f.errors.day} onChange={(d, x) => { f.put('time')(x); f.put('day')(d); }} /></Part>}
    {home && <Part n={++n} title={t(goods ? 'Where should we bring it?' : 'Where is the work?')}>{chosen ? <>{saved.data!.map((a) => <AddressRow key={a.id} a={a} on={a.id === chosen.id} onPress={() => choose(a)} />)}{needsMark && <Input name="Landmark" need placeholder={t('Near Hanuman Temple')} maxLength={80} value={v.landmark} onChangeText={f.put('landmark')} error={f.errors.landmark} />}<Button kind="soft" small icon={Plus} onPress={() => nav.navigate('Address')}>{t('Add another address')}</Button></> : <>
      {spot ? <View style={[row, { gap: 10, minHeight: 46, backgroundColor: C.sandLight, borderRadius: R.s, borderWidth: 1, borderColor: '#EADBCA', paddingLeft: 12, paddingRight: 6 }]}><CircleCheck size={20} color={C.bronze} /><T s="small" w="semi" color={C.goldInk} style={{ flex: 1 }}>{t('We will call the people nearest to you.')}</T><IconButton icon={X} size={34} bg="transparent" label={t('Remove')} onPress={() => setSpot(null)} /></View> : <Button kind="soft" small icon={LocateFixed} busy={finding} onPress={() => void find()}>{t('I am at this address now')}</Button>}
      <PlacePick name="Place" value={v.place} onChange={f.put('place')} error={f.errors.place} /><Input name="House number and street" placeholder={t('Plot 42, Alkapoor Township')} autoComplete="street-address" maxLength={200} value={v.address} onChangeText={f.put('address')} error={f.errors.address} /><Input name={asks('landmark') ? 'Landmark' : 'Landmark (optional)'} placeholder={t('Near Hanuman Temple')} maxLength={80} value={v.landmark} onChangeText={f.put('landmark')} error={f.errors.landmark} />
      <WhoFields v={v} put={(k) => f.put(k)} errors={f.errors} mine={me.phone} /><Tick on={v.keep} onPress={() => f.put('keep')(!v.keep)}>{t('Save this address')}</Tick></>}</Part>}
    <Part n={++n} title={t(goods ? 'Anything else?' : 'Tell us about the work')}><Input name={goods ? 'Your notes (optional)' : asks('problem_description') ? 'What needs doing?' : 'What needs doing? (optional)'} hint={s.bookingRequirements || undefined} lines={2} maxLength={800} value={v.notes} onChangeText={f.put('notes')} error={f.errors.notes} />{noPhone && ownCall(v) == null && <Input name="Mobile number" hint={quote?.advance ? 'Needed for the payment. The person who comes can also call you.' : 'So that the person who comes can call you.'} need={!!quote?.advance} placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} />}<Input name={asks('alternate_phone') ? 'Second phone' : 'Second phone (optional)'} placeholder="98480 00000" before="+91" keyboardType="phone-pad" maxLength={14} value={v.altPhone} onChangeText={f.put('altPhone')} error={f.errors.altPhone} /></Part>
    <Card style={{ gap: 6 }}><H>{t('Your bill')}</H>{goods && <View style={[row, { gap: 6 }]}><Zap size={18} color={C.bronze} /><T s="small" w="semi" color={C.bronze}>{t('Instant delivery')}</T></View>}
      {coupon ? <View style={[row, { gap: 10, minHeight: 46, backgroundColor: C.tint, borderRadius: R.s, paddingLeft: 14, paddingRight: 6 }]}><Tag size={18} color={C.navy} /><T w="semi" style={{ flex: 1 }}>{coupon} {t('applied')}</T><IconButton icon={X} size={34} bg="transparent" label={t('Remove coupon')} onPress={() => setCoupon('')} /></View> : <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}><View style={{ flex: 1 }}><Input mono placeholder={t('Coupon code')} autoCapitalize="characters" maxLength={20} value={code} onChangeText={(x) => { setCode(x); setCouponError(''); }} error={couponError || undefined} /></View><Button small busy={checking} disabled={!code.trim()} style={{ minHeight: 48 }} onPress={() => void apply()}>{t('Apply')}</Button></View>}
      {q.error ? <Notice tone="red">{t('The price could not be loaded.')}</Notice> : !quote ? <Skeleton style={{ height: 60, marginTop: 6 }} /> : quote.price == null ? <T color={C.soft}>{t('We send you a price after seeing the details.')}</T> : <View>{bag ? <>{bag.items.map((x) => <Info key={x.id} name={[x.name, qty(bag.list.find((w) => w.id === x.id)?.quantity, x.pricing.unit, t)].join(' • ')}>{inr(quote.items?.find((y) => y.serviceId === x.id)?.price)}</Info>)}</> : <Info name={sold ? `${price(s.pricing, t)} × ${qty(v.quantity, s.pricing!.unit, t)}` : t('Service price')}>{open ? price(s.pricing, t) : inr(quote.price)}</Info>}{quote.discount > 0 && <Info bronze name={quote.offer ?? t('Discount')}>{`−${inr(quote.discount)}`}</Info>}<Line style={{ marginVertical: 6 }} /><Info name={t(open ? 'From' : 'Total')} strong>{inr(quote.total)}</Info></View>}
      {open && note && <T s="small" color={C.soft}>{t(note)}</T>}
      {!!quote?.advance && <View style={{ backgroundColor: C.sandLight, borderWidth: 1, borderColor: '#EADBCA', borderRadius: R.s, padding: 10, gap: 4 }}><View style={[row, { justifyContent: 'space-between' }]}><T w="semi" color={C.goldInk}>{t('Advance to pay now')}</T><T w="semi" color={C.goldInk}>{inr(quote.advance)}</T></View><T s="small" color={C.goldInk}>{`${t('It is part of your final bill, not extra.')}${!!quote.total && !open && quote.total > quote.advance ? ` ${t(goods ? 'You pay the remaining {amount} when it comes.' : 'Remaining {amount} paid after work.', { amount: inr(quote.total - quote.advance) })}` : ''}`}</T></View>}</Card>
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
  </Screen>;
}
