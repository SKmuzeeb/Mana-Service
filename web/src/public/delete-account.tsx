import { Link } from 'react-router';
import { FormProvider } from 'react-hook-form';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { BrandLoader } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useSession } from './session';
import { useConfig, useTitle } from './shell';

/** Open to everyone: Google Play links here, and asks for a way to delete an account without the app. */
export function DeleteAccountPage() {
  const t = useT(), { user, ready, audience, signOut } = useSession(), c = useConfig(), has = user?.hasPassword !== false; useTitle(t('Delete account'));
  const f = useApiForm<{ password: string }>(z.object({ password: has ? z.string().min(1, 'Enter your password') : z.any() }), { password: '' }, async (v) => { await api.post(`/${audience}/me/delete`, v); await signOut(); }, { success: 'Your account is deleted' });
  if (!ready) return <BrandLoader />;
  return <div className="wrap max-w-[620px] pt-8 md:pt-10"><h1 className="text-[28px] font-semibold tracking-tight">{t('Delete your Homiwell account')}</h1>
    <p className="mt-4 leading-relaxed">{t(audience === 'provider' ? 'Your name, phone number, email, bank and identity details are removed. Finished jobs stay in our books without your name.' : 'Your name, phone number, email and addresses are removed. Past bookings stay in our books without your name.')} <b className="font-semibold">{t('This cannot be undone')}.</b></p>
    {user ? <FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className="mt-6 space-y-4 rounded-panel border p-5 sm:p-6"><p className="text-sm text-muted">{[user.fullName, user.email].filter(Boolean).join(' · ')}</p>
      {has && <FormField name="password" label={t('Password')} required>{(x, a) => <PasswordInput {...a} {...x} autoComplete="current-password" />}</FormField>}<Button type="submit" variant="dangerOutline" loading={f.pending}>{t('Delete my account')}</Button></form></FormProvider>
      : <section className="mt-6 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('How to delete it')}</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm"><li>{t('In the app: open Account, then tap “Delete account”.')}</li><li>{t('Or sign in here and confirm with your password.')}</li></ol><Button asChild className="mt-5"><Link to="/sign-in?next=%2Fdelete-account">{t('Sign in')}</Link></Button>
        {c?.supportEmail && <p className="mt-4 text-sm text-muted">{t('Cannot sign in? Write to us:')} <a className="font-medium text-brand hover:underline" href={`mailto:${c.supportEmail}`}>{c.supportEmail}</a></p>}</section>}</div>;
}
