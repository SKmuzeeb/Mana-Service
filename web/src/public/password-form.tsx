import { FormProvider } from 'react-hook-form';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useSession } from './session';
import { newPassword } from './sign-in';

const pass = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword }), first = z.object({ currentPassword: z.any(), newPassword });
export function PasswordForm() {
  const t = useT(), { audience, user, setUser } = useSession(), has = user!.hasPassword !== false;
  const p = useApiForm<{ currentPassword: string; newPassword: string }>(has ? pass : first, { currentPassword: '', newPassword: '' }, (v) => api.post(`/${audience}/me/password`, v), { success: 'Password changed. Other devices were signed out.', onSuccess: () => { p.form.reset(); setUser({ ...user!, hasPassword: true }); } });
  return <FormProvider {...p.form}><form onSubmit={p.onSubmit} noValidate className="mt-6 space-y-4 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t(has ? 'Change password' : 'Set a password')}</h2>{!has && <p className="text-sm text-muted">{t('You sign in with Google. With a password you can also use your email.')}</p>}
      <input type="text" name="username" autoComplete="username" value={user!.email ?? user!.phone ?? ''} readOnly hidden />
      {has && <FormField name="currentPassword" label={t('Current password')} required>{(f, x) => <PasswordInput {...x} {...f} autoComplete="current-password" />}</FormField>}
      <FormField name="newPassword" label={t('New password')} required hint={t('At least 10 characters, with a letter and a number.')}>{(f, x) => <PasswordInput {...x} {...f} autoComplete="new-password" />}</FormField>
      <Button type="submit" variant="outline" loading={p.pending}>{t(has ? 'Change password' : 'Set password')}</Button></form></FormProvider>;
}
