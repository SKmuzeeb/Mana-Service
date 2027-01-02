import { CalendarDays, ChevronRight, LogOut, Wallet } from '@/components/pictures';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/ui/display';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useApiForm, useList } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { phoneText } from '@/lib/utils';
import { email, phone } from '@/public/sign-in';
import { PasswordForm } from '@/public/password-form';
import { useAuth } from '~/lib/auth';
import { usePlace, useTitle } from '~/lib/site';
import type { Me, Ticket } from '~/lib/types';

const profile = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), phone, email, address: z.string().max(200, 'Keep this under 200 characters'), locationId: z.any() });
export default function Account() {
  const { t, lang } = useI18n(), { user, setUser, signOut } = useAuth(), { setPlace } = usePlace(), go = useNavigate(); const u = user!;
  useTitle(t('Account'));
  const a = useApiForm<{ fullName: string; phone: string; email: string; address: string; locationId: Ref | null }>(profile, { fullName: u.fullName, phone: u.phone ?? '', email: u.email ?? '', address: u.address ?? '', locationId: u.locationId ? { id: u.locationId, name: u.place ?? '' } : null },
    (v) => api.patch<Me>('/customer/me', { ...v, locationId: v.locationId?.id ?? null, language: lang }), { success: 'Changes saved', onSuccess: (m: Me) => { setUser(m); const l = a.form.getValues('locationId'); if (l) setPlace(l); a.form.reset(a.form.getValues()); } });
  return <div className="wrap max-w-[720px] pt-8 md:pt-10"><div className="flex items-end justify-between gap-4"><div><h1 className="text-[28px] font-semibold tracking-tight">{t('Account')}</h1><p className="tnum mt-1 text-sm text-muted">{[u.phone && phoneText(u.phone), u.email].filter(Boolean).join(' · ')}</p></div><Button variant="outline" onClick={() => signOut().then(() => go('/'))}><LogOut />{t('Sign out')}</Button></div>
    <nav aria-label={t('Your account')} className="mt-6 grid gap-3 sm:grid-cols-2">{([['/wallet', Wallet, 'Your wallet', 'Your money, and your code for friends.'], ['/repeats', CalendarDays, 'Repeat visits', 'Booked again by themselves']] as const).map(([to, I, a, b]) => <Link key={to} to={to} className="flex items-center gap-4 rounded-panel border p-5 hover:border-brand"><I className="size-6 shrink-0 text-brand" /><span className="min-w-0 flex-1"><b className="block font-semibold">{t(a)}</b><span className="block text-sm text-muted">{t(b)}</span></span><ChevronRight className="size-5 text-muted" /></Link>)}</nav>
    <FormProvider {...a.form}><form onSubmit={a.onSubmit} noValidate className="mt-6 space-y-4 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Your details')}</h2>
      <FormField name="fullName" label={t('Your name')} required>{(f, x) => <Input {...x} {...f} autoComplete="name" />}</FormField>
      <FormField name="phone" label={t('Mobile number')} required hint={t('The person who comes can call you.')}>{(f, x) => <Input {...x} {...f} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />}</FormField>
      <FormField name="email" label={t('Email')} required hint={t('You can sign in with this. If you forget your password, the code comes here.')}>{(f, x) => <Input {...x} {...f} type="email" autoComplete="email" />}</FormField>
      <FormField name="locationId" label={t('Village, town or city')}>{(f, x) => <Picker {...x} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      <FormField name="address" label={t('House number and street')}>{(f, x) => <Input {...x} {...f} autoComplete="street-address" />}</FormField>
      <Button type="submit" loading={a.pending} disabled={!a.form.formState.isDirty}>{t('Save changes')}</Button></form></FormProvider>
    <PasswordForm /><Tickets /><p className="mt-8 text-center text-sm"><Link to="/delete-account" className="text-muted hover:text-danger">{t('Delete account')}</Link></p></div>;
}
function Tickets() {
  const t = useT(), list = useList<Ticket>('/customer/issues', '?pageSize=20').data?.data;
  if (!list?.length) return null;
  return <section className="mt-6 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Your tickets')}</h2><ul className="mt-3 divide-y">{list.map((i) => <li key={i.id} className="py-3 text-sm"><div className="flex items-start justify-between gap-3"><span className="font-medium">{i.subject}</span><Status value={i.status} /></div>{i.bookingId && <Link to={`/bookings/${i.bookingId}`} className="tnum text-xs text-muted hover:text-brand">{[i.serviceName, i.bookingCode].filter(Boolean).join(' · ')}</Link>}{i.resolution && <p className="mt-1.5 rounded-lg bg-canvas px-3 py-2">{i.resolution}</p>}</li>)}</ul></section>;
}
