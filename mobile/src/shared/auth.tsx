import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { cleanPhone, emailError, loginError, need, phoneError, useConfig, useEndless, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { isOwner, isProvider, privacyPage } from '../lib/phone';
import { useWeb } from './web';
import { api, audience } from '../lib/api';
import { useSession } from '../lib/session';
import type { Kind, Ref } from '../lib/types';
import { Verified } from '../ui/icons';
import { Button, Card, Head, Input, Notice, Screen, T } from '../ui/kit';
import { Brand } from '../ui/logo';
import { PlacePick } from '../ui/place';
import { Shade, Slides } from '../ui/slides';
import { C, R, row, SIZE } from '../ui/theme';
import { KindPick } from './kind';
import { LanguageButton } from './language';
import { useGo } from './nav';
import { useStory } from './story';
import { Tap } from '../ui/motion';

export const passwordError = (x: string) => (x.length < 10 ? 'Use at least 10 characters' : !/[A-Za-z]/.test(x) ? 'Include a letter' : !/\d/.test(x) ? 'Include a number' : undefined);

/** The first page: what we do, in photos that move by themselves. Customers may look around without an account. */
export function Welcome() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), { height } = useWindowDimensions(), story = useStory(), places = useEndless<{ id: string; name: string }>('/public/locations', { type: 'village,town,city,locality' }, { size: 3 }), show = !!places.list?.length && places.total <= 3;
  return <ScrollView style={{ flex: 1, backgroundColor: C.sage }} bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
    <Slides big pad={24} bottom={8} items={story} height={Math.max(420, height - i.bottom - (isProvider || isOwner ? 170 : 222))} style={{ flexGrow: 1 }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: i.top + 130 }}><View style={{ flex: 1, transform: [{ scaleY: -1 }] }}><Shade start={0} to={0.85} /></View></View>
      <View style={[row, { justifyContent: 'space-between', gap: 8, paddingHorizontal: 24, paddingTop: i.top + 16 }]}><Brand /><LanguageButton /></View>
      {show && <View style={[row, { alignSelf: 'flex-start', marginLeft: 24, marginTop: 14, gap: 5, backgroundColor: 'rgba(20,60,42,0.72)', borderRadius: R.pill, borderWidth: 1, borderColor: 'rgba(255,208,138,0.45)', paddingHorizontal: 11, paddingVertical: 5 }]}><Verified size={14} color={C.goldBright} /><T s="tiny" w="semi" color={C.white}>{places.list!.map((p) => p.name).join(' & ')}</T></View>}
    </Slides>
    <View style={{ paddingHorizontal: 24, paddingTop: 20, paddingBottom: i.bottom + 16, gap: 10 }}><Button kind="gold" next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button onPress={() => nav.navigate('SignUp')} style={{ backgroundColor: C.glass, borderWidth: 1, borderColor: 'rgba(255,208,138,0.45)' }}>{t(isOwner ? 'Add my stall or restaurant' : isProvider ? 'Apply to work with us' : 'Create account')}</Button>
      {!isProvider && !isOwner && <Tap accessibilityRole="button" onPress={() => nav.navigate('Tabs')} style={{ minHeight: 44, justifyContent: 'center' }}><T center w="semi" color={C.onDeep}>{t('Look around first (no account needed)')}</T></Tap>}</View>
  </ScrollView>;
}

function Frame({ title, sub, children, below }: { title: string; sub: string; children: ReactNode; below?: ReactNode }) {
  const nav = useGo(), t = useT(), web = useWeb();
  return <Screen gap={0} head={<Head title={title} sub={sub} back={() => (nav.canGoBack() ? nav.goBack() : nav.navigate('Welcome'))} />}><Card style={{ padding: 22, gap: 16, marginTop: 8, marginBottom: 20 }}>{children}</Card>{below}<Button kind="plain" small onPress={() => web(t('Privacy'), privacyPage)}>{t('Privacy')}</Button></Screen>;
}
const G = () => <Svg viewBox="0 0 48 48" width={20} height={20}><Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" /><Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></Svg>;
/** The second way in, below the form. */
function Google({ note }: { note?: boolean }) {
  const t = useT(), s = useSession(), c = useConfig();
  if (!c?.googleClientId || isOwner) return null;
  return <View style={{ gap: 20 }}><View style={[row, { gap: 16 }]}><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /><T s="small" color={C.soft}>{t('or')}</T><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /></View><View style={{ gap: 8 }}><Button kind="line" lead={<G />} busy={s.googleBusy} onPress={() => void s.google(c.googleClientId!)}>{t('Continue with Google')}</Button>{note && <T s="small" center color={C.soft}>{t('First time with Google? We will also ask your name, mobile number, and place.')}</T>}{!!s.googleError && <Notice tone="red">{t(s.googleError)}</Notice>}</View></View>;
}
const Other = ({ ask, act, onPress }: { ask: string; act: string; onPress: () => void }) => <Tap accessibilityRole="button" onPress={onPress} style={{ marginTop: 'auto', minHeight: 56, justifyContent: 'center' }}><T center color={C.soft}>{ask}  <T w="semi" color={C.sage}>{act}</T></T></Tap>;
/** Signed in: close these pages and go back to what they were doing. */
function useLeave() {
  const { user } = useSession(), nav = useGo(), id = user?.id;
  useEffect(() => {
    if (!id || isProvider || isOwner) return; // these apps show their own pages by themselves
    const routes = nav.getState()?.routes ?? [], n = routes.findIndex((r) => ['Welcome', 'SignIn', 'SignUp', 'Reset'].includes(r.name)), before = routes.slice(0, n).filter((r) => r.name !== 'Welcome');
    if (n < 0) return;
    const keep = before.length ? before : [{ name: 'Tabs' as const }];
    nav.reset({ index: keep.length - 1, routes: keep as never });
  }, [id, nav]);
}
/** A forgotten password: a code comes by email, then they choose a new one and are signed in. */
export function Reset() {
  const t = useT(), nav = useGo(), s = useSession(), [sent, setSent] = useState<{ login: string; until: number; testCode?: string } | null>(null), [now, setNow] = useState(0); useLeave();
  const left = sent ? Math.max(0, Math.ceil((sent.until - now) / 1000)) : 0;
  useEffect(() => { if (!left) return; const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (login: string) => { const r = await api.post<{ resendAfter: number; testCode?: string }>('/auth/code', { type: audience, login }); setNow(Date.now()); setSent({ login, until: Date.now() + r.resendAfter * 1000, testCode: r.testCode }); };
  // Going back to fix a typo and returning does not send another email while the last code is fresh.
  const ask = useForm({ login: '' }, (v) => ({ login: loginError(v.login) }), async (v) => { const x = v.login.trim(); if (sent?.login !== x || sent.until <= Date.now()) await send(x); setAsking(true); }), [asking, setAsking] = useState(false);
  const again = useForm({}, () => ({}), () => send(sent!.login));
  const f = useForm({ code: '', newPassword: '' }, (v) => ({ code: /^\d{6}$/.test(v.code) ? undefined : 'Enter the 6-digit code', newPassword: passwordError(v.newPassword) }),
    async (v) => { await api.post('/auth/password/reset', { type: audience, login: sent!.login, ...v }); await s.signIn(sent!.login, v.newPassword); });
  const below = <Other ask={t('Remembered it?')} act={t('Sign in')} onPress={() => nav.navigate('SignIn')} />;
  if (!asking || !sent) return <Frame title={t('Forgot your password?')} sub={t('We email you a code to choose a new one.')} below={below}>
    <Input name="Email or mobile number" placeholder="name@example.com" hint="The code goes to the email address of your account." keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={254} value={ask.v.login} onChangeText={ask.put('login')} error={ask.errors.login} onSubmitEditing={() => void ask.submit()} returnKeyType="send" />
    {!!ask.error && <Notice tone="red">{t(ask.error)}</Notice>}
    <Button next busy={ask.busy} onPress={() => void ask.submit()}>{t('Send code')}</Button>
  </Frame>;
  return <Frame title={t('Choose a new password')} sub={t(sent.login.includes('@') ? 'If {who} has an account, a 6-digit code is in its inbox.' : 'If {who} has an account, a 6-digit code is in the inbox of its email address.', { who: sent.login })} below={below}>
    {sent.testCode ? <Notice tone="amber">{t('Test mode: nothing was sent. Your code is {code}.', { code: sent.testCode })}</Notice> : <T s="small" color={C.soft}>{t('It can take a minute. Please also look in your spam folder.')}</T>}
    <Input name="6-digit code" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={f.v.code} onChangeText={(x) => f.put('code')(x.replace(/\D/g, ''))} error={f.errors.code} style={{ fontSize: SIZE.title[0], letterSpacing: 8 }} />
    <Input name="New password" placeholder={t('Create a password')} secret autoCapitalize="none" autoComplete="new-password" hint="10+ characters, with at least a letter and a number." value={f.v.newPassword} onChangeText={f.put('newPassword')} error={f.errors.newPassword} />
    {!!(f.error || again.error) && <Notice tone="red">{t(f.error || again.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t('Save and sign in')}</Button>
    {left > 0 ? <T s="small" center color={C.soft}>{t('You can ask for a new code in {n} seconds.', { n: left })}</T> : <Button kind="plain" small busy={again.busy} onPress={() => void again.submit()}>{t('Send a new code')}</Button>}
    <Button kind="plain" small onPress={() => { f.put('code')(''); setAsking(false); }}>{t('Use another email or number')}</Button>
  </Frame>;
}
export function SignIn() {
  const t = useT(), nav = useGo(), s = useSession(); useLeave();
  const f = useForm({ login: '', password: '' }, (v) => ({ login: loginError(v.login), password: need(v.password, 'Enter your password') }), (v) => s.signIn(v.login, v.password));
  if (s.newcomer) return <Newcomer />;
  return <Frame title={t('Sign in')} sub={t(isOwner ? 'Welcome back to StallResto' : 'Welcome back to Shaan')} below={<><Google /><Other ask={t(isOwner ? 'New to StallResto?' : 'New to Shaan?')} act={t(isProvider ? 'Apply to work with us' : 'Create account')} onPress={() => nav.navigate('SignUp')} /></>}>
    <Input name="Email or mobile number" placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={254} value={f.v.login} onChangeText={f.put('login')} error={f.errors.login} />
    <Input name="Password" placeholder={t('Enter your password')} secret autoCapitalize="none" autoComplete="current-password" value={f.v.password} onChangeText={f.put('password')} error={f.errors.password} onSubmitEditing={() => void f.submit()} returnKeyType="go" />
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Tap accessibilityRole="button" hitSlop={10} onPress={() => nav.navigate('Reset')} style={{ alignSelf: 'flex-end' }}><T s="small" w="semi" color={C.sage}>{t('Forgot your password?')}</T></Tap>
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t('Sign in')}</Button>
  </Frame>;
}
export function SignUp() {
  const { t, lang } = useI18n(), nav = useGo(), s = useSession(); useLeave();
  const f = useForm({ kind: null as Kind | null, fullName: '', email: '', phone: '', password: '', locationId: null as Ref | null, experienceYears: '', inviteCode: '' }, (v) => ({ kind: isProvider && !v.kind ? 'Choose service work or deliveries' : undefined, fullName: need(v.fullName, 'Enter your name'), email: need(v.email, 'Enter your email address') ?? emailError(v.email), phone: phoneError(v.phone), password: passwordError(v.password), locationId: isProvider && !v.locationId ? 'Choose your village, town or city' : undefined, experienceYears: /^\d{0,2}$/.test(v.experienceYears) && Number(v.experienceYears) <= 70 ? undefined : 'Enter 70 or less' }),
    (v) => s.signUp({ fullName: v.fullName.trim(), email: v.email.trim(), password: v.password, ...(!isOwner && { locationId: v.locationId?.id ?? null }), phone: cleanPhone(v.phone), language: lang, ...(isProvider ? { kind: v.kind, experienceYears: Number(v.experienceYears || 0) } : !isOwner ? { inviteCode: v.inviteCode.trim() || null } : {}) })), c = useConfig();
  if (s.newcomer) return <Newcomer />;
  return <Frame title={t(isProvider ? 'Apply to work with us' : 'Create account')} sub={t(isOwner ? 'First your account, then your shop. It is free.' : isProvider ? 'Our office checks your details and calls you.' : 'You need your email, mobile number and a password')} below={<><Google note={isProvider} /><Other ask={t('Already have an account?')} act={t('Sign in')} onPress={() => nav.navigate('SignIn')} /></>}>
    {isProvider && <KindPick value={f.v.kind} onChange={f.put('kind')} error={f.errors.kind} />}
    <Input name="Full name" placeholder="Ananya Reddy" autoComplete="name" autoCapitalize="words" maxLength={100} value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} />
    <Input name="Email" placeholder="name@example.com" hint="If you forget your password, the code comes here." keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} />
    <Input name="Mobile number" placeholder="98480 12345" hint={isProvider ? undefined : isOwner ? 'Our office can call you.' : 'The person who comes can call you.'} before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} />
    <Input name="Password" placeholder={t('Create a password')} secret autoCapitalize="none" autoComplete="new-password" hint="10+ characters, with at least a letter and a number." value={f.v.password} onChangeText={f.put('password')} error={f.errors.password} />
    {!isOwner && <PlacePick boxes value={f.v.locationId} onChange={f.put('locationId')} error={f.errors.locationId} />}
    {isProvider && <Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} error={f.errors.experienceYears} />}
    {!isProvider && !isOwner && !!c?.inviteReward && <Input name="Invite code (optional)" hint="If a friend sent you one." autoCapitalize="characters" autoCorrect={false} maxLength={12} value={f.v.inviteCode} onChangeText={f.put('inviteCode')} error={f.errors.inviteCode} />}
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t(isProvider ? 'Send application' : 'Create account')}</Button>
  </Frame>;
}
/** First visit of a provider with Google. The phone number is still needed, because the office and customers call them. */
function Newcomer() {
  const { t, lang } = useI18n(), s = useSession(), n = s.newcomer!;
  const f = useForm({ kind: null as Kind | null, fullName: n.name, phone: '', locationId: null as Ref | null, experienceYears: '' }, (v) => ({ kind: isProvider && !v.kind ? 'Choose service work or deliveries' : undefined, fullName: need(v.fullName, 'Enter your name'), phone: phoneError(v.phone), locationId: isProvider && !v.locationId ? 'Choose your village, town or city' : undefined }),
    (v) => s.join({ fullName: v.fullName.trim(), phone: cleanPhone(v.phone), locationId: v.locationId?.id ?? null, language: lang, ...(isProvider ? { kind: v.kind, experienceYears: Math.min(70, Number(v.experienceYears || 0)) } : {}) }));
  return <Frame title={t('One more step')} sub={t('Signed in as {email}. Add your mobile number so we can reach you about bookings.', { email: n.email })}>
    {isProvider && <KindPick value={f.v.kind} onChange={f.put('kind')} error={f.errors.kind} />}
    <Input name="Full name" value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} />
    <Input name="Mobile number" placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} />
    <PlacePick boxes value={f.v.locationId} onChange={f.put('locationId')} error={f.errors.locationId} />
    {isProvider && <Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} />}
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t(isProvider ? 'Send application' : 'Create account')}</Button>
    <Button kind="plain" onPress={s.dropNewcomer}>{t('Use an email and password')}</Button>
  </Frame>;
}
