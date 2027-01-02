import { FormProvider } from 'react-hook-form';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { useApiForm } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { GoogleSignIn, NewcomerForm, useGoogle } from '@/public/google';
import { email, EmailField, Frame, Go, newPassword, NewPasswordField, phone, PhoneField, useNext, useStep } from '@/public/sign-in';
import { friendCode, keepFriend } from '@/public/friend';
import { useConfig } from '@/public/shell';
import { useAuth } from '~/lib/auth';
import { usePlace } from '~/lib/site';

const details = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), email, phone, password: newPassword, place: z.any(), inviteCode: z.string() });
/** People sign in with the email address or the phone number. A forgotten password is replaced with a code sent to the email. */
export function SignUpPage() {
  const { t, lang } = useI18n(), { signUp } = useAuth(), { place, setPlace } = usePlace(), next = useNext(), s = useStep(), g = useGoogle(s), c = useConfig();
  const { form, onSubmit, pending } = useApiForm<{ fullName: string; email: string; phone: string; password: string; place: Ref | null; inviteCode: string }>(details, { fullName: '', email: '', phone: '', password: '', place, inviteCode: friendCode() }, (v) => s.run(async () => {
    await signUp({ fullName: v.fullName, email: v.email, phone: v.phone, password: v.password, locationId: v.place?.id ?? null, language: lang, inviteCode: v.inviteCode.trim() || null }); keepFriend('');
    if (v.place) setPlace(v.place); next();
  }));
  if (g.newcomer) return <NewcomerForm google={g} step={s} />;
  return <Frame title={t('Create your account')} intro={t('Your account keeps your bookings and address in one place.')} error={s.error} foot={<>{t('Already have an account?')} <Go to="/sign-in">{t('Sign in')}</Go></>}>
    <GoogleSignIn google={g} or /><FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField name="fullName" label={t('Your name')} required>{(f, a) => <Input {...a} {...f} autoComplete="name" />}</FormField><EmailField /><PhoneField /><NewPasswordField label={t('Password')} />
      <FormField name="place" label={t('Your village, town or city')} hint={t('We use this to show services near you.')}>{(f, a) => <Picker {...a} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      {!!c?.inviteReward && <FormField name="inviteCode" label={t('Invite code (optional)')} hint={t('If a friend sent you one.')}>{(f, a) => <Input {...a} {...f} maxLength={12} autoCapitalize="characters" autoComplete="off" />}</FormField>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t('Create account')}</Button></form></FormProvider></Frame>;
}
