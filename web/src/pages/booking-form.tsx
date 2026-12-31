import { useQuery } from '@tanstack/react-query';
import { UserPlus } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { DAYS } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { PageHead, Panel } from '@/components/ui/display';
import { Input, NumberInput, Textarea } from '@/components/ui/fields';
import { ApiError, api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useApiForm, useDebounced, useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { Ref, Slot } from '@/lib/types';
import { quantity } from '@/lib/units';
import { clock, inr, today } from '@/lib/utils';
import { CustomerForm } from './customers';

export default function BookingForm() {
  const t = useT(); const go = useNavigate(); const can = useCan(); const [params] = useSearchParams(); const [adding, setAdding] = useState(false);
  const { form, onSubmit, pending } = useApiForm<any>(null, { customerId: null, serviceId: null, scheduledDate: today(1), startTime: '10:00', hours: null, quantity: null, locationId: null, address: '', customerNotes: '', couponCode: '', price: null },
    (v) => api.post('/admin/bookings', { ...v, customerId: v.customerId?.id, serviceId: v.serviceId?.id, locationId: v.locationId?.id ?? null, couponCode: v.couponCode || null }), { success: 'Booking created. Now assign a provider.', onSuccess: (b) => go(`/bookings/${b.id}`) });
  const v = form.watch(); const service = useGet(v.serviceId ? `/admin/services/${v.serviceId.id}` : null).data; const model = service?.pricing?.model;
  const useCustomer = async (id: string) => { const c = await api.get(`/admin/customers/${id}`); form.setValue('customerId', { id: c.id, name: c.fullName } as Ref); form.clearErrors('customerId'); if (c.locationId) form.setValue('locationId', { id: c.locationId, name: c.place }); if (c.address) form.setValue('address', c.address); };
  useEffect(() => { const id = params.get('customer'); if (id) useCustomer(id).catch(() => {}); }, []); // eslint-disable-line
  const ask = useDebounced(JSON.stringify({ serviceId: v.serviceId?.id, customerId: v.customerId?.id ?? null, hours: v.hours, quantity: v.quantity, couponCode: v.couponCode || null, price: v.price }), 400);
  const q = useQuery<any, ApiError>({ queryKey: ['quote', ask], enabled: !!v.serviceId, retry: false, queryFn: () => api.post('/admin/bookings/quote', JSON.parse(ask)) });
  const slots = (service?.availability as Slot[] | undefined)?.filter((s) => s.weekday === new Date(`${v.scheduledDate}T00:00:00Z`).getUTCDay());
  const outside = v.scheduledDate && slots && !slots.some((s) => v.startTime >= s.startTime && v.startTime < s.endTime);
  const home = !service || service.serviceType === 'home';
  const line = (l: string, x: string, strong = false) => <div className={`flex justify-between gap-4 py-1.5 ${strong ? 'border-t pt-3 text-base font-semibold' : ''}`}><span className={strong ? '' : 'text-muted'}>{l}</span><span className="tnum">{x}</span></div>;
  return <><PageHead title={t('New booking')} description={t('Book on behalf of a customer who calls or visits. It is confirmed straight away.')} />
    <FormProvider {...form}><form onSubmit={onSubmit} noValidate className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"><div className="space-y-5">
      <Panel className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
        <FormField name="customerId" label={t('Customer')} required hint={can('customers.manage') && <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><UserPlus className="size-3.5" />{t('Add a new customer')}</button>}>{(f, a) => <Picker {...a} source="customer" params={{ status: 'active' }} value={f.value} onChange={(c) => (c ? useCustomer(c.id) : f.onChange(null))} placeholder={t('Search by name or phone')} />}</FormField>
        <FormField name="serviceId" label={t('Service')} required>{(f, a) => <Picker {...a} source="service" params={{ status: 'published', kind: 'visit' }} value={f.value} onChange={f.onChange} placeholder={t('Search published services')} />}</FormField></Panel>
      <Panel className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
        <FormField name="scheduledDate" label={t('Date')} required>{(f, a) => <Input {...a} {...f} type="date" min={today()} />}</FormField>
        <FormField name="startTime" label={t('Start time')} required hint={slots && (outside ? <span className="text-warn">{t('Outside the usual hours for this service. You can still book it.')}</span> : `${t(DAYS[slots[0]!.weekday]!)}: ${slots.map((s) => `${clock(s.startTime)} – ${clock(s.endTime)}`).join(', ')}`)}>{(f, a) => <Input {...a} {...f} type="time" />}</FormField>
        {model === 'hourly' && <FormField name="hours" label={t('Hours')} hint={t('Minimum {n}', { n: service.pricing.minimumHours ?? 1 })}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} step={0.5} suffix={t('hours')} />}</FormField>}
        {model === 'unit' && <FormField name="quantity" label={t('How much?')} required hint={t('{min} to {max}, in steps of {step}', { min: quantity(service.pricing.minQuantity, service.pricing.unit), max: quantity(service.pricing.maxQuantity, service.pricing.unit), step: quantity(service.pricing.step, service.pricing.unit) })}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} step={service.pricing.step} suffix={t(service.pricing.unit)} />}</FormField>}
        <FormField name="locationId" label={t('Village, town or city')} required={home} className="sm:col-start-1">{(f, a) => <Picker {...a} source="location" params={{ type: 'village,town,city,locality', active: 'true' }} value={f.value} onChange={f.onChange} placeholder={t('Search locations')} />}</FormField>
        <FormField name="address" label={t('Address')} required={home}>{(f, a) => <Input {...a} {...f} placeholder={t('House number, street and landmark')} />}</FormField>
        <FormField name="customerNotes" label={t('What the customer needs')} className="sm:col-span-2">{(f, a) => <Textarea {...a} {...f} />}</FormField></Panel></div>
      <Panel className="p-5 lg:sticky lg:top-20"><h2 className="mb-4 text-sm font-semibold">{t('Price')}</h2><div className="space-y-4">
        <FormField name="price" label={t(model === 'quote' ? 'Quoted price' : 'Agreed price')} hint={t(model === 'quote' ? 'You can also add this later.' : 'Leave empty to use the listed price.')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} prefix="₹" />}</FormField>
        <FormField name="couponCode" label={t('Coupon code')}>{(f, a) => <Input {...a} {...f} onChange={(e) => f.onChange(e.target.value.toUpperCase())} autoComplete="off" />}</FormField></div>
        <div className="mt-5 border-t pt-3 text-sm" aria-live="polite">{!v.serviceId ? <p className="text-muted">{t('Choose a service to see the price.')}</p> : q.error ? <p className="text-danger">{q.error.fields.couponCode ?? q.error.message}</p> : q.data ? q.data.price == null ? <p className="text-muted">{t('Price to be quoted after the visit.')}</p> : <>{line(t('Price'), inr(q.data.price))}{q.data.discount > 0 && line(q.data.offer, `– ${inr(q.data.discount)}`)}{q.data.doorstepFee > 0 && line(t('Doorstep cost'), inr(q.data.doorstepFee))}{q.data.gst > 0 && line(t('GST ({n}%)', { n: q.data.gstPercent }), inr(q.data.gst))}{line(t('Total'), inr(q.data.total), true)}</> : <div className="skeleton h-14" />}</div>
        <Button type="submit" className="mt-4 w-full" size="lg" loading={pending}>{t('Create booking')}</Button><Button asChild variant="ghost" className="mt-1 w-full"><Link to="/bookings">{t('Cancel')}</Link></Button></Panel>
    </form></FormProvider>
    {adding && <CustomerForm close={() => setAdding(false)} done={(c) => useCustomer(c.id)} />}
  </>;
}
