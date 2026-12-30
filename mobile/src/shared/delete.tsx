import { useQuery } from '@tanstack/react-query';
import { api, audience } from '../lib/api';
import { useForm } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { isOwner, isProvider } from '../lib/phone';
import { useSession } from '../lib/session';
import { Button, Card, Head, Input, Notice, Screen, T } from '../ui/kit';
import { C } from '../ui/theme';
import { toast } from '../ui/toast';

/** Google Play asks every app with accounts for this page. */
export function DeleteAccount() {
  const t = useT(), s = useSession(), me = useQuery({ queryKey: ['/me'], queryFn: () => api.get<{ hasPassword?: boolean }>(`/${audience}/me`) }), has = me.data?.hasPassword !== false;
  const f = useForm({ password: '' }, (v) => ({ password: has && !v.password ? 'Enter your password' : undefined }), async (v) => { await api.post(`/${audience}/me/delete`, v); toast('Your account is deleted'); await s.signOut(); });
  return <Screen head={<Head over={t('Account')} title={t('Delete account')} />}><Card style={{ gap: 16 }}>
    <Notice tone="red" title={t('This cannot be undone')}>{t(isOwner ? 'Your name, phone number and email are removed, and your shop closes. Past orders stay in our books.' : isProvider ? 'Your name, phone number, email, bank and identity details are removed. Finished jobs stay in our books without your name.' : 'Your name, phone number, email and addresses are removed. Past bookings stay in our books without your name.')}</Notice>
    {has && <Input name="Password" secret autoCapitalize="none" autoComplete="current-password" value={f.v.password} onChangeText={f.put('password')} error={f.errors.password} />}
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Button kind="bad" busy={f.busy} disabled={!me.data} onPress={() => void f.submit()}>{t('Delete my account')}</Button><T s="small" color={C.soft} center>{t('You can create a new account at any time.')}</T></Card></Screen>;
}
