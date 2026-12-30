import { useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone } from '@/components/pictures';
import { FormProvider } from 'react-hook-form';
import { FormField } from '@/components/form-field';
import { ImageField } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Badge, PageHead, Panel, PanelHead, Skeleton } from '@/components/ui/display';
import { Input, PasswordInput } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useAction, useApiForm, useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago } from '@/lib/utils';

export default function Account() { const t = useT(); const me = useGet('/admin/me').data; return <><PageHead title={t('Your account')} /><div className="max-w-2xl space-y-5">{me ? <Profile me={me} /> : <Skeleton className="h-60 rounded-panel" />}<Password /><Sessions /></div></>; }
function Profile({ me }: { me: any }) {
  const t = useT(); const cache = useQueryClient(); const { form, onSubmit, pending } = useApiForm<any>(null, { fullName: me.name ?? me.fullName ?? '', phone: me.phone ?? '', avatarUrl: me.avatarUrl ?? null }, (v) => api.patch('/admin/me', v), { success: 'Profile saved', onSuccess: () => cache.invalidateQueries() });
  return <Panel><PanelHead title={t('Profile')} hint={me.email} /><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5 px-5 pb-5"><FormField name="avatarUrl" label={t('Photo')}>{(f) => <ImageField round value={f.value} onChange={f.onChange} label={t('Add photo')} className="size-20" />}</FormField><div className="grid gap-5 sm:grid-cols-2"><FormField name="fullName" label={t('Full name')} required>{(f, a) => <Input {...a} {...f} />}</FormField><FormField name="phone" label={t('Phone number')}>{(f, a) => <Input {...a} {...f} type="tel" />}</FormField></div><Button type="submit" loading={pending}>{t('Save')}</Button></form></FormProvider></Panel>;
}
function Password() {
  const t = useT(); const { form, onSubmit, pending } = useApiForm<any>(null, { currentPassword: '', newPassword: '' }, (v) => api.post('/admin/me/password', v), { success: 'Password changed. Other devices were signed out.', onSuccess: () => form.reset() });
  return <Panel><PanelHead title={t('Password')} /><FormProvider {...form}><form onSubmit={onSubmit} className="space-y-5 px-5 pb-5"><div className="grid gap-5 sm:grid-cols-2"><FormField name="currentPassword" label={t('Current password')}>{(f, a) => <PasswordInput {...a} {...f} autoComplete="current-password" />}</FormField><FormField name="newPassword" label={t('New password')}>{(f, a) => <PasswordInput {...a} {...f} autoComplete="new-password" />}</FormField></div><Button type="submit" variant="outline" loading={pending}>{t('Change password')}</Button></form></FormProvider></Panel>;
}
function Sessions() {
  const t = useT(); const { data } = useGet<any[]>('/admin/me/sessions'); const end = useAction((id: string) => api.del(`/admin/me/sessions/${id}`), { success: 'Device signed out' }); const device = (ua: string) => `${/Edg/.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : t('Browser')}${/Windows/.test(ua) ? ' · Windows' : /Android/.test(ua) ? ' · Android' : /iPhone|iPad/.test(ua) ? ' · iOS' : /Mac/.test(ua) ? ' · macOS' : ''}`;
  return <Panel><PanelHead title={t('Signed-in devices')} /><ul className="divide-y border-t">{data?.map((s) => <li key={s.id} className="flex items-center gap-3 px-5 py-3"><MonitorSmartphone className="size-4 text-muted" /><div className="flex-1"><p className="flex items-center gap-2 font-medium">{device(s.userAgent ?? '')}{s.isCurrent && <Badge>{t('This device')}</Badge>}</p><p className="text-xs text-muted">{ago(s.lastSeenAt)}</p></div>{!s.isCurrent && <Button size="sm" variant="ghost" onClick={() => end.mutate(s.id)}>{t('Sign out')}</Button>}</li>)}</ul></Panel>;
}
