import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { ApiError } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { CodeStep, usePhoneCode } from '@/public/code-step';
import { GoogleOnly, GoogleSignIn, NewcomerForm, useGoogle } from '@/public/google';
import { useConfig } from '@/public/shell';
import { code, Frame, Go, newPassword, NewPasswordField, phone, PhoneField, useNext, useStep } from '@/public/sign-in';
import { useAuth } from '~/lib/auth';
import { usePlace } from '~/lib/site';

const details = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), phone, email: z.union([z.literal(''), z.email('Enter a valid email address')]), password: newPassword, place: z.any(), code: z.any() });
export function SignUpPage() {
  const { t, lang } = useI18n(), { signUp } = useAuth(), { place, setPlace } = usePlace(), c = useConfig(), next = useNext(), s = useStep(), g = useGoogle(s), sms = usePhoneCode('register'), [asking, setAsking] = useState(false);
  const { form, onSubmit, pending } = useApiForm<{ fullName: string; phone: string; email: string; password: string; place: Ref | null; code: string }>(asking ? details.extend({ code }) : details, { fullName: '', phone: '', email: '', password: '', place, code: '' }, (v) => s.run(async () => {
    if (!asking) { await sms.send(v.phone); setAsking(true); return; }
    try { await signUp({ fullName: v.fullName, phone: v.phone, email: v.email, password: v.password, code: v.code, locationId: v.place?.id ?? null, language: lang }); }
    catch (e) { if (e instanceof ApiError && Object.keys(e.fields).some((k) => k !== 'code')) setAsking(false); throw e; } // show the field that needs fixing
    if (v.place) setPlace(v.place); next();
  }));
  if (g.newcomer) return <NewcomerForm google={g} step={s} />;
  if (c && !c.smsCodes) return <GoogleOnly google={g} step={s} title={t('Create your account')} />;
  return <Frame title={t(asking ? 'Check your phone' : 'Create your account')} intro={asking ? undefined : t('Your account keeps your bookings and address in one place.')} error={s.error} foot={<>{t('Already have an account?')} <Go to="/sign-in">{t('Sign in')}</Go></>}>
    {!asking && <GoogleSignIn google={g} or />}<FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">{asking ? <CodeStep code={sms} onError={s.setError} onEdit={() => { s.setError(''); form.setValue('code', ''); setAsking(false); }} /> : <>
      <FormField name="fullName" label={t('Your name')} required>{(f, a) => <Input {...a} {...f} autoComplete="name" />}</FormField><PhoneField />
      <FormField name="email" label={t('Email (optional)')}>{(f, a) => <Input {...a} {...f} type="email" autoComplete="email" />}</FormField>
      <FormField name="place" label={t('Your village, town or city')} hint={t('We use this to show services near you.')}>{(f, a) => <Picker {...a} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      <NewPasswordField label={t('Password')} /></>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t(asking ? 'Create account' : 'Send code')}</Button></form></FormProvider></Frame>;
}
