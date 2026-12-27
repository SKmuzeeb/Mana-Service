import { LogOut } from 'lucide-react';
import { FormProvider } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { phoneText } from '@/lib/utils';
import { phone } from '@/public/sign-in';
import { PasswordForm } from '@/public/password-form';
import { useAuth } from '~/lib/auth';
import { usePlace, useTitle } from '~/lib/site';
import type { Me } from '~/lib/types';

const profile = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), phone: z.union([z.literal(''), phone]), email: z.union([z.literal(''), z.email('Enter a valid email address')]), address: z.string().max(200, 'Keep this under 200 characters'), locationId: z.any() });
export default function Account() {
  const { t, lang } = useI18n(), { user, setUser, signOut } = useAuth(), { setPlace } = usePlace(), go = useNavigate(); const u = user!;
  useTitle(t('Account'));
  const a = useApiForm<{ fullName: string; phone: string; email: string; address: string; locationId: Ref | null }>(profile, { fullName: u.fullName, phone: u.phone ?? '', email: u.email ?? '', address: u.address ?? '', locationId: u.locationId ? { id: u.locationId, name: u.place ?? '' } : null },
    (v) => api.patch<Me>('/customer/me', { ...v, locationId: v.locationId?.id ?? null, language: lang }), { success: 'Changes saved', onSuccess: (m: Me) => { setUser(m); const l = a.form.getValues('locationId'); if (l) setPlace(l); a.form.reset(a.form.getValues()); } });
  return <div className="wrap max-w-[720px] pt-8 md:pt-10"><div className="flex items-end justify-between gap-4"><div><h1 className="text-[28px] font-semibold tracking-tight">{t('Account')}</h1><p className="tnum mt-1 text-sm text-muted">{[u.phone && phoneText(u.phone), u.email].filter(Boolean).join(' · ')}</p></div><Button variant="outline" onClick={() => signOut().then(() => go('/'))}><LogOut />{t('Sign out')}</Button></div>
    <FormProvider {...a.form}><form onSubmit={a.onSubmit} noValidate className="mt-6 space-y-4 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Your details')}</h2>
      <FormField name="fullName" label={t('Your name')} required>{(f, x) => <Input {...x} {...f} autoComplete="name" />}</FormField>
      <FormField name="phone" label={t('Mobile number')} hint={t('Needed before you pay online. The person who comes can also call you.')}>{(f, x) => <Input {...x} {...f} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />}</FormField>
      <FormField name="email" label={t('Email')} hint={t('You can sign in with this.')}>{(f, x) => <Input {...x} {...f} type="email" autoComplete="email" />}</FormField>
      <FormField name="locationId" label={t('Village, town or city')}>{(f, x) => <Picker {...x} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      <FormField name="address" label={t('House number and street')}>{(f, x) => <Input {...x} {...f} autoComplete="street-address" />}</FormField>
      <Button type="submit" loading={a.pending} disabled={!a.form.formState.isDirty}>{t('Save changes')}</Button></form></FormProvider>
    <PasswordForm /></div>;
}
