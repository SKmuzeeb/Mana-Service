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

const pass = z.object({ currentPassword: z.string().min(1, 'Enter your current password'), newPassword });
export function PasswordForm() {
  const t = useT(), { audience, user } = useSession();
  const p = useApiForm<{ currentPassword: string; newPassword: string }>(pass, { currentPassword: '', newPassword: '' }, (v) => api.post(`/${audience}/me/password`, v), { success: 'Password changed. Other devices were signed out.', onSuccess: () => p.form.reset() });
  return <FormProvider {...p.form}><form onSubmit={p.onSubmit} noValidate className="mt-6 space-y-4 rounded-panel border p-5 sm:p-6"><h2 className="text-lg font-semibold">{t('Change password')}</h2>
      <input type="text" name="username" autoComplete="username" value={user!.phone} readOnly hidden />
      <FormField name="currentPassword" label={t('Current password')} required>{(f, x) => <PasswordInput {...x} {...f} autoComplete="current-password" />}</FormField>
      <FormField name="newPassword" label={t('New password')} required hint={t('At least 10 characters, with a letter and a number.')}>{(f, x) => <PasswordInput {...x} {...f} autoComplete="new-password" />}</FormField>
      <Button type="submit" variant="outline" loading={p.pending}>{t('Change password')}</Button></form></FormProvider>;
}
