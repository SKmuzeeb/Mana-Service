import { Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { cleanPhone, emailError, need, phoneError, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { useMe, useSession } from '../lib/session';
import type { Customer, Ref } from '../lib/types';
import { phoneText } from '../lib/format';
import { Common, Detail, Item, Who } from '../shared/account';
import { useGo } from '../shared/nav';
import { MapPin, Mic, Ticket } from '../ui/icons';
import { Button, Card, H, Head, Input, Notice, Screen, T } from '../ui/kit';
import { PlacePick } from '../ui/place';
import { C, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { askMicrophone, phone, setWake, useWake } from '../lib/phone';
import { usePlace } from './place';

export function Account() {
  const t = useT(), wake = useWake(), nav = useGo(), { user } = useSession();
  return <Screen head={<Head back={false} over={t('Member profile')} title={t('Account')}>{user && <Who name={user.fullName} phone={user.phone} email={user.email} />}</Head>}>
    {user ? <Pressable accessibilityRole="button" accessibilityLabel={t('Your details')} onPress={() => nav.navigate('Details')}><Card><View style={[row, { justifyContent: 'space-between', marginBottom: 2 }]}><H>{t('Your details')}</H><T s="small" w="semi" color={C.bronze}>{t('Edit')}</T></View><Detail name={t('Name')}>{user.fullName}</Detail><Detail name={t('Mobile number')} empty={!user.phone}>{user.phone ? phoneText(user.phone) : t('Add mobile number')}</Detail><Detail name={t('Email')} empty={!user.email}>{user.email || t('Add email')}</Detail><Detail name={t('Place')} empty={!user.place}>{user.place?.split(', ')[0] ?? t('Add place')}</Detail><Detail last name={t('Address')} empty={!user.address}>{user.address || t('Add address')}</Detail></Card></Pressable>
      : <Card style={{ gap: 12, padding: 22 }}><H>{t('Welcome to Shaan')}</H><T color={C.soft}>{t('Sign in to book and to follow your visits.')}</T><Button next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" onPress={() => nav.navigate('SignUp')}>{t('Create account')}</Button></Card>}
    <Common signedIn={!!user}>{user && <><Item icon={MapPin} first onPress={() => nav.navigate('Addresses')}>{t('Saved addresses')}</Item><Item icon={Ticket} onPress={() => nav.navigate('Tickets')}>{t('Your tickets')}</Item><Item icon={Mic} value={t(wake === '1' ? 'On' : 'Off')} onPress={() => { if (wake === '1') setWake(false); else void askMicrophone().then((r) => { if (r === 'never') phone.allow('location'); setWake(r === 'yes'); }); }}>{t('Hey Shaan')}</Item></>}</Common></Screen>;
}
export function Details() {
  const { t, lang } = useI18n(), me = useMe(), { setUser } = useSession(), { setPlace } = usePlace(), nav = useGo();
  const f = useForm({ fullName: me.fullName, phone: me.phone ?? '', email: me.email ?? '', address: me.address ?? '', locationId: (me.locationId ? { id: me.locationId, name: me.place ?? '' } : null) as Ref | null }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), phone: v.phone.trim() ? phoneError(v.phone) : undefined, email: me.email ? need(v.email, 'Enter your email address') ?? emailError(v.email) : emailError(v.email) }), async (v) => { setUser(await api.patch<Customer>('/customer/me', { ...v, fullName: v.fullName.trim(), phone: cleanPhone(v.phone), email: v.email.trim(), locationId: v.locationId?.id ?? null, language: lang })); if (v.locationId) setPlace(v.locationId); toast('Changes saved'); nav.goBack(); });
  return <Screen head={<Head over={t('Account')} title={t('Your details')} />} footer={<Button busy={f.busy} disabled={!f.dirty} onPress={() => void f.submit()}>{t('Save changes')}</Button>}><Card style={{ gap: 18 }}><Input name="Full name" need autoComplete="name" value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} /><Input name="Mobile number" hint="Needed before you pay online. The person who comes can also call you." placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} /><Input name="Email" need hint="You can sign in with this. If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} /><PlacePick value={f.v.locationId} onChange={f.put('locationId')} /><Input name="House number and street" autoComplete="street-address" maxLength={200} value={f.v.address} onChangeText={f.put('address')} error={f.errors.address} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}</Card></Screen>;
}
