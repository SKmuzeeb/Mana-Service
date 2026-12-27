import { useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input, NumberInput } from '@/components/ui/fields';
import { ApiError } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { CodeStep, usePhoneCode } from '@/public/code-step';
import { GoogleSignIn, NewcomerForm, useGoogle } from '@/public/google';
import { useSession } from '@/public/session';
import { useConfig } from '@/public/shell';
import { code, email, EmailField, Frame, Go, newPassword, NewPasswordField, phone, PhoneField, useNext, useStep } from '@/public/sign-in';

const details = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), email, phone, password: newPassword, place: z.any().refine(Boolean, 'Choose your village, town or city'), experienceYears: z.number().int('Enter whole years').min(0).max(70, 'Enter 70 or less').nullable(), code: z.any() });
export function SignUpPage() {
  const { t, lang } = useI18n(), { signUp } = useSession(), c = useConfig(), next = useNext(), s = useStep(), g = useGoogle(s), sms = usePhoneCode('register'), direct = c?.smsCodes === false, [asking, setAsking] = useState(false);
  const { form, onSubmit, pending } = useApiForm<{ fullName: string; email: string; phone: string; password: string; place: Ref | null; experienceYears: number | null; code: string }>(asking ? details.extend({ code }) : details, { fullName: '', email: '', phone: '', password: '', place: null, experienceYears: null, code: '' }, (v) => s.run(async () => {
    if (!asking && !direct) { await sms.send(v.phone); setAsking(true); return; }
    try { await signUp({ fullName: v.fullName, phone: v.phone, email: v.email, password: v.password, code: v.code || undefined, locationId: v.place?.id ?? null, experienceYears: v.experienceYears ?? 0, language: lang }); }
    catch (e) { if (e instanceof ApiError && Object.keys(e.fields).some((k) => k !== 'code')) setAsking(false); throw e; } // show the field that needs fixing
    next();
  }));
  if (g.newcomer) return <NewcomerForm google={g} step={s} />;
  return <Frame title={t(asking ? 'Check your phone' : 'Apply as a provider')} intro={asking ? undefined : t('Our office reviews every application before sending jobs.')} error={s.error} foot={<>{t('Already have an account?')} <Go to="/sign-in">{t('Sign in')}</Go></>}>
    {!asking && <GoogleSignIn google={g} or />}<FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">{asking ? <CodeStep code={sms} onError={s.setError} onEdit={() => { s.setError(''); form.setValue('code', ''); setAsking(false); }} /> : <>
      {c && !c.acceptNewProviders && <p className="rounded-lg bg-warn-soft px-3.5 py-3 text-sm text-warn">{t('We are not taking new applications right now. If our office already added you, you can still create your sign-in here.')}</p>}
      <FormField name="fullName" label={t('Your name')} required>{(f, a) => <Input {...a} {...f} autoComplete="name" />}</FormField><EmailField /><PhoneField />
      <FormField name="place" label={t('Your village, town or city')} required>{(f, a) => <Picker {...a} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      <FormField name="experienceYears" label={t('Years of experience')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} min={0} max={70} />}</FormField>
      <NewPasswordField label={t('Password')} /></>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t(asking || direct ? 'Send application' : 'Send code')}</Button></form></FormProvider></Frame>;
}
