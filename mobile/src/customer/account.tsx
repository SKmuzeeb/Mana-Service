import { api } from '../lib/api';
import { cleanPhone, emailError, need, phoneError, useConfig, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { useMe, useSession } from '../lib/session';
import type { Customer, Ref } from '../lib/types';
import { phoneText } from '../lib/format';
import { Common } from '../shared/account';
import { useGo } from '../shared/nav';
import { Avatar, Button, Card, Head, Input, Notice, Screen, T } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C } from '../ui/theme';
import { toast } from '../ui/toast';
import { usePlace } from './place';
import { photos } from '../ui/photos';
import { welcome } from '../ui/pictures';
import { Me, Tiles, Warm, WarmCard } from '../ui/warm';

export function Account() {
  const t = useT(), nav = useGo(), { user } = useSession(), c = useConfig();
  return <Screen head={<Head back={false} title={t('Account')} />}>
    {user ? <><Me photo={welcome} face={<Avatar name={user.fullName} size={84} />}><T s="title" center style={{ marginTop: 4 }}>{user.fullName}</T><T color={C.soft} center>{user.phone ? phoneText(user.phone) : t('Add mobile number')}</T>{!!user.email && <T s="small" color={C.soft} center>{user.email}</T>}</Me>
      <Tiles list={[{ name: t('Your details'), photo: photos.person, onPress: () => nav.navigate('Details') }, { name: t('Saved addresses'), photo: photos.home, onPress: () => nav.navigate('Addresses') }, { name: t('Your tickets'), photo: photos.support, onPress: () => nav.navigate('Tickets') }]} />
      <Tiles list={[{ name: t('Your wallet'), photo: photos.wallet, onPress: () => nav.navigate('Purse') }, ...(c?.inviteReward ? [{ name: t('Invite a friend'), photo: photos.party, onPress: () => nav.navigate('Invite') }] : []), { name: t('Repeat visits'), photo: photos.calendar, onPress: () => nav.navigate('Repeats') }]} /></>
      : <WarmCard top={<Warm photo={welcome} high={210} title={t('Welcome to Shaan')} sub={t('Sign in to book and to follow your visits.')} />}><Button kind="book" next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" onPress={() => nav.navigate('SignUp')}>{t('Create account')}</Button></WarmCard>}
    <Common signedIn={!!user} /></Screen>;
}
export function Details() {
  const { t, lang } = useI18n(), me = useMe(), { setUser } = useSession(), { setPlace } = usePlace(), nav = useGo();
  const f = useForm({ fullName: me.fullName, phone: me.phone ?? '', email: me.email ?? '', address: me.address ?? '', locationId: (me.locationId ? { id: me.locationId, name: me.place ?? '' } : null) as Ref | null }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), phone: v.phone.trim() ? phoneError(v.phone) : undefined, email: me.email ? need(v.email, 'Enter your email address') ?? emailError(v.email) : emailError(v.email) }), async (v) => { setUser(await api.patch<Customer>('/customer/me', { ...v, fullName: v.fullName.trim(), phone: cleanPhone(v.phone), email: v.email.trim(), locationId: v.locationId?.id ?? null, language: lang })); if (v.locationId) setPlace(v.locationId); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 18 }}><Input name="Full name" need autoComplete="name" value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Mobile number" hint="Needed before you pay online. The person who comes can also call you." placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} /><Input name="Email" need hint="You can sign in with this. If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} /><PlacePick value={f.v.locationId} onChange={f.put('locationId')} /><Input name="House number and street" autoComplete="street-address" maxLength={200} value={f.v.address} onChangeText={f.put('address')} error={f.errors.address} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}
