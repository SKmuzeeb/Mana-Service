import { useQuery } from '@tanstack/react-query';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { DetailSkeleton } from '@/components/ui/display';
import { api, ApiError } from '@/lib/api';
import { useAction, useApiForm } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { useSession } from './session';
import { Frame, Go, newPassword, NewPasswordField, useNext, useStep } from './sign-in';

/** Someone whom our office added opens the link from their email and chooses a password. */
export function InvitePage() {
  const { token } = useParams(), { t, lang } = useI18n(), { audience: type, signIn } = useSession(), go = useNavigate(), home = useNext(), owner = type === 'owner', next = owner ? () => go('/stallresto?ready=1', { replace: true }) : home, s = useStep();
  const { data: i, error } = useQuery({ queryKey: ['invite', token], queryFn: () => api.get<{ state: 'open' | 'used' | 'expired'; name: string; email: string | null }>(`/public/invites/${encodeURIComponent(token!)}?type=${type}`), retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status > 0 && e.status < 500), staleTime: Infinity, refetchOnWindowFocus: false });
  const again = useAction(() => api.post('/auth/invite/again', { type, token }), { success: 'We emailed you a new link' });
  const { form, onSubmit, pending } = useApiForm<{ password: string }>(z.object({ password: newPassword }), { password: '' }, (v) => s.run(async () => { const r = await api.post<{ login: string }>('/auth/invite', { type, token, password: v.password, language: lang }); await signIn(r.login, v.password); next(); }), { success: undefined });
  const foot = owner ? null : <>{t('Already have a password?')} <Go to="/sign-in">{t('Sign in')}</Go></>;
  if (error) return <Frame title={t('We could not open this invitation')} error={error.message} foot={foot}><p className="text-sm text-muted">{t('Open the newest email from us again, and tap the button in it.')}</p></Frame>;
  if (!i) return <Frame title={t(owner ? 'Welcome to StallResto' : 'Welcome to Homiwell')} error="" foot={foot}><DetailSkeleton /></Frame>;
  if (i.state === 'used') return <Frame title={t('You already chose a password')} error="" foot={null}><Button asChild size="lg" className="w-full">{owner ? <Link to="/stallresto?ready=1">{t('Get the app')}</Link> : <Go to="/sign-in">{t('Sign in')}</Go>}</Button></Frame>;
  if (i.state === 'expired') return <Frame title={t('This link has run out')} intro={t('We can email you a new one.')} error="" foot={foot}><Button size="lg" className="w-full" loading={again.isPending} disabled={again.isSuccess} onClick={() => again.mutate()}>{t('Email me a new link')}</Button></Frame>;
  return <Frame title={t('Welcome, {name}', { name: i.name.split(' ')[0]! })} intro={t('Choose a password. You then sign in with {email}.', { email: i.email! })} error={s.error} foot={foot}>
    <FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4"><input type="hidden" name="username" autoComplete="username" value={i.email!} readOnly /><NewPasswordField label={t('New password')} /><Button type="submit" size="lg" className="w-full" loading={pending}>{t(owner ? 'Save password' : 'Save and sign in')}</Button></form></FormProvider></Frame>;
}
