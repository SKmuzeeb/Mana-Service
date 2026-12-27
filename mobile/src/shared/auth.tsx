import { useEffect, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { phoneText } from '../lib/format';
import { cleanPhone, emailError, loginError, need, phoneError, useConfig, useEndless, useForm } from '../lib/hooks';
import { useI18n, useT } from '../lib/i18n';
import { isProvider } from '../lib/phone';
import { api, audience } from '../lib/api';
import { useSession } from '../lib/session';
import type { Ref } from '../lib/types';
import { CalendarDays, MapPin, Support, Tag, Verified, type Icon } from '../ui/icons';
import { Button, Card, Dot, Head, Input, Notice, Screen, T, type Tone } from '../ui/kit';
import { Brand } from '../ui/logo';
import { pictureFor, welcome } from '../ui/pictures';
import { PlacePick } from '../ui/place';
import { C, R, row } from '../ui/theme';
import { LanguageButton } from './language';
import { useGo } from './nav';

export const passwordError = (x: string) => (x.length < 10 ? 'Use at least 10 characters' : !/[A-Za-z]/.test(x) ? 'Include a letter' : !/\d/.test(x) ? 'Include a number' : undefined);

/** The first page. Customers may look around without an account. */
export function Welcome() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), places = useEndless<{ id: string; name: string }>('/public/locations', { type: 'village,town,city,locality' }, { size: 3 });
  const points: [Icon, Tone, string, string][] = isProvider ? [[MapPin, 'blue', 'Jobs near your home', 'This phone rings when a customer near you books.'], [Tag, 'amber', 'See the price first', 'You know the pay before you accept.'], [CalendarDays, 'blue', 'Work when you like', 'You choose your days, hours and services.']]
    : [[MapPin, 'blue', 'People from your area', 'Verified specialists who live and work near you.'], [Tag, 'amber', 'Price before booking', 'Clear rates, shown before you book.'], [CalendarDays, 'blue', 'Choose day and time', 'Pick a morning, afternoon, or evening slot that fits.']];
  return <ScrollView style={{ flex: 1, backgroundColor: C.bg }} bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
    <View style={{ backgroundColor: C.navy, borderBottomLeftRadius: R.xl, borderBottomRightRadius: R.xl, paddingHorizontal: 16, paddingTop: i.top + 14, paddingBottom: 30 }}>
      <View style={[row, { justifyContent: 'space-between', gap: 8, marginBottom: 16 }]}><Brand /><LanguageButton /></View>
      <View style={{ borderRadius: R.l, overflow: 'hidden', borderWidth: 1, borderColor: C.glassLine, marginBottom: 16 }}><Image source={isProvider ? pictureFor('fan') : welcome} resizeMode="cover" style={{ width: '100%', height: 176 }} />
        {!!places.list?.length && places.total <= 3 && <View style={[row, { position: 'absolute', left: 8, bottom: 8, gap: 4, backgroundColor: 'rgba(15,30,58,0.92)', borderRadius: R.pill, borderWidth: 1, borderColor: 'rgba(232,213,186,0.4)', paddingHorizontal: 9, paddingVertical: 4 }]}><Verified size={14} color={C.gold} /><T s="tiny" w="semi" color={C.white}>{places.list.map((p) => p.name).join(' & ')}</T></View>}</View>
      <T s="huge" w="bold" color={C.white} accessibilityRole="header">{t(isProvider ? 'Good work, close to home' : 'We make your home happy')}</T>
      <T color={C.onNavy} style={{ marginTop: 4 }}>{t(isProvider ? 'We find the customers. You do the work you are good at.' : 'Vetted neighborhood specialists, transparent pricing, effortless booking.')}</T>
    </View>
    <View style={{ flex: 1, padding: 16, paddingTop: 24, paddingBottom: i.bottom + 12, justifyContent: 'space-between', gap: 24 }}>
      <Card style={{ paddingVertical: 4 }}>{points.map(([I, tone, a, b], n) => <View key={a} style={[row, { gap: 16, paddingVertical: 16, borderTopWidth: n ? 1 : 0, borderColor: C.line }]}><Dot icon={I} tone={tone} /><View style={{ flex: 1 }}><T s="lead" w="semi">{t(a)}</T><T s="small" color={C.soft}>{t(b)}</T></View></View>)}</Card>
      <View style={{ gap: 8 }}><Button next onPress={() => nav.navigate('SignIn')}>{t('Sign in')}</Button><Button kind="line" onPress={() => nav.navigate('SignUp')}>{t(isProvider ? 'Apply to work with us' : 'Create account')}</Button>
        {!isProvider && <Button kind="plain" small onPress={() => nav.navigate('Tabs')}>{t('Look around first (no account needed)')}</Button>}</View>
    </View>
  </ScrollView>;
}

function Frame({ over, title, sub, children, below }: { over: string; title: string; sub: string; children: ReactNode; below?: ReactNode }) {
  const nav = useGo();
  return <Screen gap={0} head={<Head big over={over} title={title} sub={sub} back={() => (nav.canGoBack() ? nav.goBack() : nav.navigate('Welcome'))} />}><Card style={{ padding: 22, gap: 16, marginTop: 8, marginBottom: 20 }}>{children}</Card>{below}</Screen>;
}
const G = () => <Svg viewBox="0 0 48 48" width={20} height={20}><Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" /><Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></Svg>;
/** The second way in, below the form. */
function Google({ note }: { note?: boolean }) {
  const t = useT(), s = useSession(), c = useConfig();
  if (!c?.googleClientId) return null;
  return <View style={{ gap: 20 }}><View style={[row, { gap: 16 }]}><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /><T s="small" color={C.soft}>{t('or')}</T><View style={{ flex: 1, height: 1, backgroundColor: C.line }} /></View><View style={{ gap: 8 }}><Button kind="line" lead={<G />} busy={s.googleBusy} onPress={() => void s.google(c.googleClientId!)}>{t('Continue with Google')}</Button>{note && <T s="small" center color={C.soft}>{t('First time with Google? We will also ask your name, mobile number, and place.')}</T>}{!!s.googleError && <Notice tone="red">{t(s.googleError)}</Notice>}</View></View>;
}
const Other = ({ ask, act, onPress }: { ask: string; act: string; onPress: () => void }) => <Pressable accessibilityRole="button" onPress={onPress} style={{ marginTop: 'auto', minHeight: 56, justifyContent: 'center' }}><T center color={C.soft}>{ask}  <T w="semi" color={C.navy}>{act}</T></T></Pressable>;
/** Signed in: close these pages and go back to what they were doing. */
function useLeave() {
  const { user } = useSession(), nav = useGo(), id = user?.id;
  useEffect(() => {
    if (!id || isProvider) return; // the provider app shows its own pages by itself
    const routes = nav.getState()?.routes ?? [], n = routes.findIndex((r) => ['Welcome', 'SignIn', 'SignUp', 'Reset'].includes(r.name)), before = routes.slice(0, n).filter((r) => r.name !== 'Welcome');
    if (n < 0) return;
    const keep = before.length ? before : [{ name: 'Tabs' as const }];
    nav.reset({ index: keep.length - 1, routes: keep as never });
  }, [id, nav]);
}
function CallUs({ ask }: { ask: string }) {
  const t = useT(), c = useConfig();
  return c?.supportPhone ? <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:${c.supportPhone}`)} style={[row, { gap: 6, backgroundColor: C.sandLight, borderWidth: 1, borderColor: '#EADBCA', borderRadius: R.s, padding: 10, flexWrap: 'wrap' }]}><Support size={18} color={C.bronze} /><T s="small" color={C.soft} style={{ flexGrow: 1 }}>{t(ask)}</T><T s="small" w="semi" color={C.navy}>{t('Call us')}: {phoneText(c.supportPhone)}</T></Pressable> : null;
}
/** A forgotten password: a code comes by WhatsApp, then they choose a new one and are signed in. */
export function Reset() {
  const t = useT(), nav = useGo(), s = useSession(), c = useConfig(), [sent, setSent] = useState<{ phone: string; until: number; testCode?: string } | null>(null), [now, setNow] = useState(0); useLeave();
  const left = sent ? Math.max(0, Math.ceil((sent.until - now) / 1000)) : 0, byWhatsApp = c?.resetCodes === 'whatsapp';
  useEffect(() => { if (!left) return; const h = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(h); }, [left > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (number: string) => { const r = await api.post<{ resendAfter: number; testCode?: string }>('/auth/code', { type: audience, phone: number, purpose: 'reset' }); setNow(Date.now()); setSent({ phone: number, until: Date.now() + r.resendAfter * 1000, testCode: r.testCode }); };
  // Going back to fix a typo and returning does not spend another message while the last code is fresh.
  const ask = useForm({ phone: '' }, (v) => ({ phone: phoneError(v.phone) }), async (v) => { const n = cleanPhone(v.phone); if (sent?.phone !== n || sent.until <= Date.now()) await send(n); setAsking(true); }), [asking, setAsking] = useState(false);
  const again = useForm({}, () => ({}), () => send(sent!.phone));
  const f = useForm({ code: '', newPassword: '' }, (v) => ({ code: /^\d{6}$/.test(v.code) ? undefined : 'Enter the 6-digit code', newPassword: passwordError(v.newPassword) }),
    async (v) => { await api.post('/auth/password/reset', { type: audience, phone: sent!.phone, ...v }); await s.signIn(sent!.phone, v.newPassword); });
  const below = <Other ask={t('Remembered it?')} act={t('Sign in')} onPress={() => nav.navigate('SignIn')} />;
  if (!asking || !sent) return <Frame over={t('Member access')} title={t('Forgot your password?')} sub={t(byWhatsApp ? 'Enter your mobile number and we will send a code to your WhatsApp.' : 'Enter your mobile number and we will text you a code.')} below={below}>
    <Input name="Mobile number" placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={ask.v.phone} onChangeText={ask.put('phone')} error={ask.errors.phone} />
    {!!ask.error && <Notice tone="red">{t(ask.error)}</Notice>}
    <Button next busy={ask.busy} onPress={() => void ask.submit()}>{t('Send code')}</Button>
    <CallUs ask={byWhatsApp ? 'Not on WhatsApp?' : 'Need help?'} />
  </Frame>;
  return <Frame over={t('Member access')} title={t('Choose a new password')} sub={t(byWhatsApp ? 'If {phone} has an account, a 6-digit code is on its way to its WhatsApp.' : 'If {phone} has an account, a 6-digit code is on its way.', { phone: phoneText(sent.phone) })} below={below}>
    {!!sent.testCode && <Notice tone="amber">{t('Test mode: nothing was sent. Your code is {code}.', { code: sent.testCode })}</Notice>}
    <Input name="6-digit code" mono keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={f.v.code} onChangeText={(x) => f.put('code')(x.replace(/\D/g, ''))} error={f.errors.code} />
    <Input name="New password" placeholder={t('Create a password')} secret autoCapitalize="none" autoComplete="new-password" hint="10+ characters, with at least a letter and a number." value={f.v.newPassword} onChangeText={f.put('newPassword')} error={f.errors.newPassword} />
    {!!(f.error || again.error) && <Notice tone="red">{t(f.error || again.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t('Save and sign in')}</Button>
    {left > 0 ? <T s="small" center color={C.soft}>{t('You can ask for a new code in {n} seconds.', { n: left })}</T> : <Button kind="plain" small busy={again.busy} onPress={() => void again.submit()}>{t('Send a new code')}</Button>}
    <Button kind="plain" small onPress={() => setAsking(false)}>{t('Change number')}</Button>
    <CallUs ask={byWhatsApp ? 'Not on WhatsApp?' : 'Need help?'} />
  </Frame>;
}
export function SignIn() {
  const t = useT(), nav = useGo(), s = useSession(), c = useConfig(); useLeave();
  const f = useForm({ login: '', password: '' }, (v) => ({ login: loginError(v.login), password: need(v.password, 'Enter your password') }), (v) => s.signIn(v.login, v.password));
  if (s.newcomer) return <Newcomer />;
  return <Frame over={t(isProvider ? 'Homiwell for professionals' : 'Member access')} title={t('Sign in')} sub={t('Welcome back to Homiwell')} below={<><Google /><Other ask={t('New to Homiwell?')} act={t(isProvider ? 'Apply to work with us' : 'Create account')} onPress={() => nav.navigate('SignUp')} /></>}>
    <Input name="Email or mobile number" placeholder="name@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={254} value={f.v.login} onChangeText={f.put('login')} error={f.errors.login} />
    <Input name="Password" placeholder={t('Enter your password')} secret autoCapitalize="none" autoComplete="current-password" value={f.v.password} onChangeText={f.put('password')} error={f.errors.password} onSubmitEditing={() => void f.submit()} returnKeyType="go" />
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    {c?.resetCodes ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => nav.navigate('Reset')} style={{ alignSelf: 'flex-end' }}><T s="small" w="semi" color={C.navy}>{t('Forgot your password?')}</T></Pressable> : <CallUs ask="Forgot your password?" />}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t('Sign in')}</Button>
  </Frame>;
}
export function SignUp() {
  const { t, lang } = useI18n(), nav = useGo(), s = useSession(); useLeave();
  const f = useForm({ fullName: '', email: '', phone: '', password: '', locationId: null as Ref | null, experienceYears: '' }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), email: need(v.email, 'Enter your email address') ?? emailError(v.email), phone: isProvider ? phoneError(v.phone) : undefined, password: passwordError(v.password), locationId: isProvider && !v.locationId ? 'Choose your village, town or city' : undefined, experienceYears: /^\d{0,2}$/.test(v.experienceYears) && Number(v.experienceYears) <= 70 ? undefined : 'Enter 70 or less' }),
    (v) => s.signUp({ fullName: v.fullName.trim(), email: v.email.trim(), password: v.password, locationId: v.locationId?.id ?? null, language: lang, ...(isProvider ? { phone: cleanPhone(v.phone), experienceYears: Number(v.experienceYears || 0) } : {}) }));
  if (s.newcomer) return <Newcomer />;
  return <Frame over={t(isProvider ? 'Work with Homiwell' : 'Join Homiwell')} title={t(isProvider ? 'Apply to work with us' : 'Create account')} sub={t(isProvider ? 'Our office checks your details and calls you.' : 'With your email and a password')} below={<><Google note={isProvider} /><Other ask={t('Already have an account?')} act={t('Sign in')} onPress={() => nav.navigate('SignIn')} /></>}>
    <Input name="Full name" placeholder="Ananya Reddy" autoComplete="name" autoCapitalize="words" maxLength={100} value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} />
    <Input name="Email" placeholder="name@example.com" hint="You sign in with this." keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} value={f.v.email} onChangeText={f.put('email')} error={f.errors.email} />
    {isProvider && <Input name="Mobile number" placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} />}
    <Input name="Password" placeholder={t('Create a password')} secret autoCapitalize="none" autoComplete="new-password" hint="10+ characters, with at least a letter and a number." value={f.v.password} onChangeText={f.put('password')} error={f.errors.password} />
    <PlacePick boxes value={f.v.locationId} onChange={f.put('locationId')} error={f.errors.locationId} />
    {isProvider && <Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} error={f.errors.experienceYears} />}
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t(isProvider ? 'Send application' : 'Create account')}</Button>
  </Frame>;
}
/** First visit of a provider with Google. The phone number is still needed, because the office and customers call them. */
function Newcomer() {
  const { t, lang } = useI18n(), s = useSession(), n = s.newcomer!;
  const f = useForm({ fullName: n.name, phone: '', locationId: null as Ref | null, experienceYears: '' }, (v) => ({ fullName: need(v.fullName, 'Enter your name'), phone: phoneError(v.phone), locationId: isProvider && !v.locationId ? 'Choose your village, town or city' : undefined }),
    (v) => s.join({ fullName: v.fullName.trim(), phone: cleanPhone(v.phone), locationId: v.locationId?.id ?? null, language: lang, ...(isProvider ? { experienceYears: Math.min(70, Number(v.experienceYears || 0)) } : {}) }));
  return <Frame over={t(isProvider ? 'Work with Homiwell' : 'Join Homiwell')} title={t('One more step')} sub={t('Signed in as {email}. Add your mobile number so we can reach you about bookings.', { email: n.email })}>
    <Input name="Full name" value={f.v.fullName} onChangeText={f.put('fullName')} error={f.errors.fullName} />
    <Input name="Mobile number" placeholder="98480 12345" before="+91" keyboardType="phone-pad" autoComplete="tel" maxLength={14} value={f.v.phone} onChangeText={f.put('phone')} error={f.errors.phone} />
    <PlacePick boxes value={f.v.locationId} onChange={f.put('locationId')} error={f.errors.locationId} />
    {isProvider && <Input name="Years of experience" keyboardType="number-pad" maxLength={2} value={f.v.experienceYears} onChangeText={f.put('experienceYears')} />}
    {!!f.error && <Notice tone="red">{t(f.error)}</Notice>}
    <Button next busy={f.busy} onPress={() => void f.submit()}>{t(isProvider ? 'Send application' : 'Create account')}</Button>
    <Button kind="plain" onPress={s.dropNewcomer}>{t('Use an email and password')}</Button>
  </Frame>;
}
