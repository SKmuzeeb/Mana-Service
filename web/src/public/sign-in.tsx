import { useState, type ReactNode } from 'react';
import { FormProvider } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Muggu } from '@/components/ui/display';
import { Input, PasswordInput } from '@/components/ui/fields';
import { api, ApiError } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { phoneText } from '@/lib/utils';
import { bare, CodeStep, usePhoneCode } from './code-step';
import { GoogleSignIn, NewcomerForm, useGoogle } from './google';
import { safeNext, useSession } from './session';
import { useConfig, useTitle } from './shell';

/** Accepts what people type: spaces, +91 or a leading 0. The API applies the same rule. */
export const phone = z.string().refine((s) => /^[6-9]\d{9}$/.test(bare(s)), 'Enter a 10-digit Indian mobile number');
export const email = z.string().trim().min(1, 'Enter your email address').pipe(z.email('Enter a valid email address'));
const login = z.string().trim().min(1, 'Enter your email address').refine((s) => (s.includes('@') ? z.email().safeParse(s).success : /^[6-9]\d{9}$/.test(bare(s))), 'Enter your email address, or your 10-digit mobile number');
export const code = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');
export const newPassword = z.string().min(10, 'Use at least 10 characters').max(128).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');

/** Runs one step of a form. Errors that belong to no field are shown above the form. */
export function useStep() {
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setError(''); try { await fn(); } catch (e) { if (e instanceof ApiError && !Object.keys(e.fields).length) setError(e.message); else throw e; } };
  return { error, setError, run };
}
export function Frame({ title, intro, error, children, foot }: { title: string; intro?: string; error: string; children: ReactNode; foot: ReactNode }) {
  const t = useT(), { user } = useSession(), [params] = useSearchParams(); useTitle(title);
  if (user) return <Navigate to={safeNext(params.get('next'))} replace />;
  return <div className="relative"><div className="absolute inset-x-0 top-0 h-72 rounded-b-[28px] overflow-hidden bg-brand"><div className="h-full text-gold/20 [mask-image:linear-gradient(to_bottom,black,transparent)]"><Muggu cell={56} /></div></div>
    <div className="wrap relative flex justify-center pt-10 md:pt-16"><div className="w-full max-w-md rounded-[14px] border bg-white p-6 sm:p-8">
      <h1 className="text-[24px] font-semibold tracking-tight">{title}</h1>{intro && <p className="mt-1.5 text-sm text-muted">{intro}</p>}
      {error && <p role="alert" className="mt-5 rounded-lg bg-danger-soft px-3.5 py-3 text-sm text-danger">{t(error)}</p>}
      <div className="mt-6">{children}</div><div className="mt-5 text-center text-sm text-muted">{foot}</div></div></div></div>;
}
/** Links between these pages keep the page the visitor was heading for. */
export function Go({ to, children }: { to: string; children: ReactNode }) { const [p] = useSearchParams(); return <Link className="font-medium text-brand hover:underline" to={`${to}${p.size ? `?${p}` : ''}`}>{children}</Link>; }
export const useNext = () => { const go = useNavigate(), [p] = useSearchParams(); return () => go(safeNext(p.get('next')), { replace: true }); };
export const EmailField = () => { const t = useT(); return <FormField name="email" label={t('Email')} required hint={t('You sign in with this.')}>{(f, a) => <Input {...a} {...f} type="email" inputMode="email" autoComplete="email" placeholder="name@example.com" />}</FormField>; };
export const PhoneField = () => { const t = useT(); return <FormField name="phone" label={t('Mobile number')} required>{(f, a) => <Input {...a} {...f} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" />}</FormField>; };
export const NewPasswordField = ({ label }: { label: string }) => { const t = useT(); return <FormField name="password" label={label} required hint={t('At least 10 characters, with a letter and a number.')}>{(f, a) => <PasswordInput {...a} {...f} autoComplete="new-password" />}</FormField>; };

export function SignInPage({ intro }: { intro?: string }) {
  const t = useT(), { signIn } = useSession(), next = useNext(), s = useStep(), c = useConfig(), g = useGoogle(s);
  const { form, onSubmit, pending } = useApiForm<{ login: string; password: string }>(z.object({ login, password: z.string().min(1, 'Enter your password') }), { login: '', password: '' }, (v) => s.run(async () => { await signIn(v.login, v.password); next(); }));
  if (g.newcomer) return <NewcomerForm google={g} step={s} />;
  return <Frame title={t('Sign in')} intro={t(intro ?? 'Use your email and password.')} error={s.error} foot={<>{t('New here?')} <Go to="/sign-up">{t('Create an account')}</Go></>}>
    <GoogleSignIn google={g} or /><FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField name="login" label={t('Email or mobile number')} required>{(f, a) => <Input {...a} {...f} inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="username" placeholder="name@example.com" />}</FormField>
      <FormField name="password" label={t('Password')} required>{(f, a) => <PasswordInput {...a} {...f} autoComplete="current-password" />}</FormField>
      {!!c?.resetCodes && <p className="text-right text-sm"><Go to="/reset-password">{t('Forgot your password?')}</Go></p>}
      {c?.resetCodes === '' && c.supportPhone && <p className="text-sm text-muted">{t('Forgot your password? Call our office for a new one:')} <a href={`tel:+91${bare(c.supportPhone)}`} className="tnum whitespace-nowrap font-medium text-brand hover:underline">{phoneText(bare(c.supportPhone))}</a></p>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t('Sign in')}</Button></form></FormProvider></Frame>;
}

export function ResetPage() {
  const t = useT(), { audience, signIn } = useSession(), next = useNext(), s = useStep(), c = useConfig(), sms = usePhoneCode('reset'), [asking, setAsking] = useState(false);
  const schema = asking ? z.object({ phone, code, password: newPassword }) : z.object({ phone, code: z.any(), password: z.any() });
  const { form, onSubmit, pending } = useApiForm<{ phone: string; code: string; password: string }>(schema, { phone: '', code: '', password: '' }, (v) => s.run(async () => {
    if (!asking) { await sms.send(v.phone); setAsking(true); return; }
    await api.post('/auth/password/reset', { phone: v.phone, code: v.code, newPassword: v.password, type: audience });
    await signIn(v.phone, v.password); next();
  }), { success: undefined });
  if (c && !c.resetCodes) return <Navigate to="/sign-in" replace />; // without codes, the office gives a new password
  return <Frame title={t(asking ? 'Choose a new password' : 'Forgot your password?')} intro={asking ? undefined : t(c?.resetCodes === 'whatsapp' ? 'Enter your mobile number and we will send a code to your WhatsApp.' : 'Enter your mobile number and we will text you a code.')} error={s.error} foot={<>{t('Remembered it?')} <Go to="/sign-in">{t('Sign in')}</Go></>}>
    <FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">{asking ? <><CodeStep code={sms} onError={s.setError} onEdit={() => { s.setError(''); form.setValue('code', ''); setAsking(false); }} note={t(c?.resetCodes === 'whatsapp' ? 'If {phone} has an account, a 6-digit code is on its way to its WhatsApp.' : 'If {phone} has an account, a 6-digit code is on its way.', { phone: phoneText(sms.sent?.phone) })} />
      <NewPasswordField label={t('New password')} /></> : <PhoneField />}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t(asking ? 'Save and sign in' : 'Send code')}</Button>
      {c?.supportPhone && <p className="text-center text-sm text-muted">{t('No code? Call our office:')} <a href={`tel:+91${bare(c.supportPhone)}`} className="tnum whitespace-nowrap font-medium text-brand hover:underline">{phoneText(bare(c.supportPhone))}</a></p>}</form></FormProvider></Frame>;
}
