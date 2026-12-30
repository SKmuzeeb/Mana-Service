import { Archive, Copy, EllipsisVertical, MapPin, Pencil, Send, Trash2, Undo2 } from '@/components/pictures';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Thumb } from '@/components/icons';
import { ScheduleView } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, DetailSkeleton, ErrorState, Info, Panel, PanelHead, Rating, Status } from '@/components/ui/display';
import { Menu } from '@/components/ui/overlays';
import { useCan } from '@/lib/auth';
import { useGet } from '@/lib/hooks';
import { LANGUAGES, useT } from '@/lib/i18n';
import { cn, date, inrShort, label, num, price, inr } from '@/lib/utils';
import { PRICING, SERVICE_TYPES, useServiceActions } from './services';

export default function ServiceDetail() {
  const { id } = useParams(); const t = useT(); const can = useCan(); const go = useNavigate(); const act = useServiceActions();
  const { data: s, error, refetch } = useGet(`/admin/services/${id}`); const { data: stats } = useGet(`/admin/services/${id}/stats`);
  const [lang, setLang] = useState('en');
  if (error) return <ErrorState error={error} retry={refetch} />;
  if (!s) return <DetailSkeleton />;
  if (s.stallId) return <Navigate to={`/stalls/${s.stallId}`} replace />;
  const text = s.translations[lang]; const yes = (b: boolean, a: string, c: string) => t(b ? a : c);
  return <>
    <header className="mb-6 flex flex-wrap items-start gap-4"><Thumb src={s.thumbnailUrl} icon={s.categoryIcon} className="size-16 rounded-panel" /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><h1 className="text-[22px] font-semibold leading-tight">{s.name}</h1><Status value={s.status} />{s.isFeatured && <Badge>{t('Featured')}</Badge>}{s.isPopular && <Badge>{t('Popular')}</Badge>}</div><p className="mt-1.5 text-muted">{s.categoryName} · {t(SERVICE_TYPES[s.serviceType]!)} · <span className="tnum">{price(s.pricing, t)}</span></p></div>
      <div className="flex gap-2">{can('services.manage') && <Button asChild variant="outline"><Link to={`/services/${id}/edit`}><Pencil />{t('Edit')}</Link></Button>}{can('services.publish') && s.status !== 'published' && <Button onClick={() => act.status(s.id, 'published')}><Send />{t('Publish')}</Button>}
        <Menu trigger={<Button variant="outline" size="icon" aria-label={t('More actions')}><EllipsisVertical /></Button>} items={[{ label: t('Make a copy'), icon: <Copy />, hidden: !can('services.manage'), onSelect: () => act.copy(s.id) }, { label: t('Unpublish'), icon: <Undo2 />, hidden: !can('services.publish') || s.status !== 'published', onSelect: () => act.unpublish(s, 'draft') }, { label: t('Archive'), icon: <Archive />, hidden: !can('services.publish') || s.status === 'archived', onSelect: () => act.unpublish(s, 'archived') }, { label: t('Delete'), icon: <Trash2 />, danger: true, separated: true, hidden: !can('services.delete'), onSelect: () => act.remove(s, () => go('/services')) }]} /></div></header>
    {stats && <Panel className="mb-5 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">{[[t('Bookings'), num(stats.bookings), t('{n} in 30 days', { n: stats.last30 })], [t('Completed'), num(stats.completed), t('{n} cancelled', { n: stats.cancelled })], [t('Rating'), s.ratingCount ? s.ratingAvg.toFixed(1) : '–', t('{n} reviews', { n: s.ratingCount })], stats.completedValue != null ? [t('Completed value'), inrShort(stats.completedValue), ''] : [t('Providers'), num(s.providers.length), '']].map(([l, v, d]) => <div key={l} className="bg-white px-5 py-4"><div className="text-xs text-muted">{l}</div><div className="tnum mt-1 text-xl font-semibold">{v}</div><div className="min-h-5 text-xs text-muted">{d}</div></div>)}</Panel>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <Panel><PanelHead title={t('Description')} action={<div className="flex gap-1">{LANGUAGES.map((l) => <button key={l.code} aria-pressed={lang === l.code} onClick={() => setLang(l.code)} className={cn('rounded-md px-2 py-0.5 text-xs', lang === l.code ? 'bg-brand-soft font-medium text-brand-deep' : 'text-muted hover:text-ink')}>{l.native}</button>)}</div>} />
          <div className="px-5 pb-5" lang={lang}>{text ? <><p className="text-base font-medium">{text.name}</p>{text.shortDescription && <p className="mt-1">{text.shortDescription}</p>}{text.description && <p className="mt-3 max-w-[68ch] whitespace-pre-line text-[#494845]">{text.description}</p>}{!!text.inclusions?.length && <><h3 className="mt-5 text-xs font-medium text-muted">{t('What is included')}</h3><ul className="mt-1.5 list-disc space-y-1 pl-4 marker:text-brand">{text.inclusions.map((x: string) => <li key={x}>{x}</li>)}</ul></>}{text.bookingRequirements && <><h3 className="mt-5 text-xs font-medium text-muted">{t('Booking requirements')}</h3><p className="mt-1">{text.bookingRequirements}</p></>}</>
            : <div className="py-6 text-center text-muted">{t('Not translated yet. Customers see the English text.')}{can('translations.manage') && <div className="mt-3"><Button asChild size="sm" variant="outline"><Link to={`/translations?language=${lang}&open=${s.id}`}>{t('Add translation')}</Link></Button></div>}</div>}</div></Panel>
        {!!s.gallery.length && <Panel><PanelHead title={t('Gallery')} /><div className="grid grid-cols-3 gap-2 px-5 pb-5 sm:grid-cols-4">{s.gallery.map((u: string) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" loading="lazy" className="aspect-square w-full rounded-[10px] border object-cover" /></a>)}</div></Panel>}
        <Panel><PanelHead title={t('Providers')} hint={yes(s.allowProviders, 'Open to registered providers', 'Only providers you assign')} />{s.providers.length ? <ul className="divide-y border-t">{s.providers.map((p: any) => <li key={p.id}><Link to={`/providers/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-[#fbf9f6]"><Avatar name={p.fullName} src={p.photoUrl} /><span className="min-w-0 flex-1 truncate font-medium">{p.fullName}</span><Rating value={p.ratingAvg} count={p.ratingCount} /><Status value={p.approval} /></Link></li>)}</ul> : <p className="px-5 pb-6 text-muted">{t('No providers offer this service yet.')}</p>}</Panel>
      </div>
      <div className="space-y-5">
        <Panel><PanelHead title={t('Details')} /><dl className="px-5 pb-3"><Info label={t('Pricing')}>{t(PRICING[s.pricing?.model] ?? 'Not set')}</Info><Info label={t('Advance to book')}>{s.advanceAmount > 0 ? inr(s.advanceAmount) : t('None')}</Info><Info label={t('Homiwell keeps')}>{s.commissionType === 'percent' ? `${s.commissionValue}%` : inr(s.commissionValue)}</Info><Info label={t('Offering')}>{t(s.offeringType === 'package' ? 'Package' : 'Individual service')}</Info><Info label={t('Duration')}>{s.durationMinutes ? t('{n} minutes', { n: s.durationMinutes }) : '–'}</Info><Info label={t('Online booking')}>{yes(s.onlineBooking, 'On', 'Off')}</Info><Info label={t('Confirmation')}>{yes(s.confirmationType === 'instant', 'Instant', 'Your team confirms')}</Info><Info label={t('Cancellation')}>{s.cancellationAllowed ? t('Free until {n} hours before', { n: s.cancellationWindowHours }) : t('Not allowed')}</Info><Info label={t('Rescheduling')}>{s.rescheduleAllowed ? t('Up to {n} times', { n: s.maxReschedules }) : t('Not allowed')}</Info><Info label={t('Minimum rating')}>{s.minProviderRating ?? t('None')}</Info><Info label={t('Published')}>{date(s.publishedAt)}</Info><Info label={t('Created')}>{date(s.createdAt)}</Info></dl></Panel>
        <Panel><PanelHead title={t('Coverage')} />{s.allLocations ? <p className="flex items-center gap-2 px-5 pb-5"><MapPin className="size-4 text-brand" />{t('Everywhere we operate')}</p> : <ul className="space-y-2 px-5 pb-5">{s.locations.map((l: any) => <li key={l.id} className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-brand" /><span>{l.place ?? l.name} <span className="text-muted">({t(label(l.type))})</span></span></li>)}</ul>}{s.notIn.length > 0 && <div className="border-t px-5 py-4"><p className="mb-2 text-xs font-medium text-muted">{t('Not available in')}</p><ul className="space-y-1.5">{s.notIn.map((l: any) => <li key={l.id}>{l.place ?? l.name}</li>)}</ul></div>}</Panel>
        <Panel><PanelHead title={t('Availability')} /><div className="px-5 pb-4"><ScheduleView value={s.availability} /></div></Panel>
      </div>
    </div>
  </>;
}
