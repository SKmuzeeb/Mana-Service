import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CircleAlert } from 'lucide-react';
import { LogoMark } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Muggu } from '@/components/ui/display';
import { Field, Input, PasswordInput } from '@/components/ui/fields';
import { useAuth } from '@/lib/auth';
import { LANGUAGES, useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const schema = z.object({ email: z.email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') });
export default function Login() {
  const { t, lang, setLang } = useI18n(); const { signIn } = useAuth();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  useEffect(() => { document.title = `${t('Sign in')} · Mana Services`; }, [t]);
  const submit = handleSubmit(async (v) => { try { await signIn(v.email, v.password); } catch (e) { setError('root', { message: (e as Error).message }); } });
  return <div className="grid min-h-dvh bg-white lg:grid-cols-[minmax(480px,1fr)_1.15fr]">
    <div className="flex flex-col px-6 py-7 sm:px-12">
      <div className="flex items-center gap-2.5"><LogoMark size={32} /><span className="text-[15px] font-semibold tracking-tight">Mana Services</span></div>
      <div className="mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center py-12">
        <h1 className="text-[26px] font-semibold leading-tight">{t('Sign in to your workspace')}</h1><p className="mt-2 text-muted">{t('Manage services, providers and bookings in one place.')}</p>
        <form onSubmit={submit} noValidate className="mt-8 space-y-5">
          {errors.root && <div role="alert" className="flex gap-2.5 rounded-control bg-danger-soft px-3 py-2.5 text-sm text-danger"><CircleAlert className="mt-0.5 size-4 shrink-0" />{t(errors.root.message!)}</div>}
          <Field label={t('Email')} error={errors.email?.message}>{(a) => <Input {...a} {...register('email')} type="email" autoComplete="username" autoFocus className="h-11" />}</Field>
          <Field label={t('Password')} error={errors.password?.message}>{(a) => <PasswordInput {...a} {...register('password')} autoComplete="current-password" className="h-11" />}</Field>
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>{t('Sign in')}</Button>
        </form>
        <p className="mt-6 text-xs text-muted">{t('Forgot your password? Ask a Super Admin to reset it from Settings.')}</p>
      </div>
      <div className="flex gap-1" role="group" aria-label={t('Language')}>{LANGUAGES.map((l) => <button key={l.code} lang={l.code} aria-pressed={lang === l.code} onClick={() => setLang(l.code)} className={cn('rounded-md px-2.5 py-1 text-sm transition-colors', lang === l.code ? 'bg-brand-soft font-medium text-brand-deep' : 'text-muted hover:text-ink')}>{l.native}</button>)}</div>
    </div>
    <div className="relative hidden overflow-hidden bg-brand-soft lg:block">
      <div className="absolute inset-0 text-brand/30 [mask-image:radial-gradient(75%_75%_at_70%_35%,black,transparent)]"><Muggu cell={72} /></div>
      <div className="absolute inset-x-0 bottom-0 p-14"><p className="max-w-lg text-[34px] font-semibold leading-[1.18] tracking-tight text-brand-deep">{t('Your Trust.')}<br />{t('Our Service.')}</p><p className="mt-4 max-w-md text-base text-[#46614f]">{t('Connecting villages and towns across India with trusted local professionals.')}</p></div>
    </div>
  </div>;
}
