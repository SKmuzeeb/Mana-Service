import { Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { emailError, need, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { useMe, useSession } from '../lib/session';
import type { Customer, Ref } from '../lib/types';
import { Common, Detail, Who } from '../shared/account';
import { useGo } from '../shared/nav';
import { Button, Card, H, Head, Input, Notice, Screen, T } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { usePlace } from './place';

export function Account() {
  const t = useT(), nav = useGo(), { user } = useSession();
  return <Screen head={<Head back={false} over={t('Member profile')} title={t('Account')}>{user && <Who name={user.fullName} phone={user.phone} />}</Head>}>
    {user ? <Pressable accessibilityRole="button" accessibilityLabel={t('Your details')} onPress={() => nav.navigate('Details')}><Card><View style={[row, { justifyContent: 'space-between', marginBottom: 2 }]}><H>{t('Your details')}</H><T s="small" w="semi" color={C.bronze}>{t('Edit')}</T></View><Detail name={t('Name')}>{user.fullName}</Detail><Detail name={t('Email (optional)')} empty={!user.email}>{user.email || t('Add email')}</Detail><Detail name={t('Place')} empty={!user.place}>{user.place?.split(', ')[0] ?? t('Add place')}</Detail><Detail last name={t('Address')} empty={!user.address}>{user.address || t('Add address')}</Detail></Card></Pressable>
      : <Card style={{ gap: 12, padding: 22 }}><H>{t('Welcome to Homiwell')}</H><T color={C.soft}>{t('Sign in to book and to follow your visits.')}</T><Button next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" onPress={() => nav.navigate('SignUp')}>{t('Create account')}</Button></Card>}
    <Common signedIn={!!user} /></Screen>;
}
export function Details() {
  const { t, lang } = useI18n(), me = useMe(), { setUser } = useSession(), { setPlace } = usePlace(), nav = useGo();
  const f = useForm({ fullName: me.fullName, email: me.email ?? '', address: me.address ?? '', locationId: (me.locationId ? { id: me.locationId, name: me.place ?? '' } : null) as Ref | null }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), email: emailError(v.email) }), async (v) => { setUser(await api.patch<Customer>('/customer/me', { ...v, fullName: v.fullName.trim(), email: v.email.trim(), locationId: v.locationId?.id ?? null, language: lang })); if (v.locationId) setPlace(v.locationId); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head over={t('Account')} title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 18 }}><Input name="Full name" need autoComplete="name" value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Email (optional)" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} /><PlacePick value={f.v.locationId} onChange={f.put('locationId')} /><Input name="House number and street" autoComplete="street-address" maxLength={200} value={f.v.address} onChangeText={f.put('address')} error={f.errors.address} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}
