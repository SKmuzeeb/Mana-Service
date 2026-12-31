import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, audience } from '../lib/api';
import { ago, phoneText } from '../lib/format';
import { useAction, useConfig, useForm } from '../lib/hooks';
import { LANGUAGES, useI18n, useT } from '../lib/i18n';
import { about, isOwner, isProvider, privacyPage } from '../lib/phone';
import { useSession } from '../lib/session';
import type { Notice as Note } from '../lib/types';
import { Mail, Bell, ChevronRight, CircleAlert, CircleCheck, Globe, Lock, LogOut, Payments, Phone, Star, type Icon } from '../ui/icons';
import { Avatar, Badge, Button, Card, Confirm, Dot, Empty, Failed, Head, Input, Loading, Notice, Screen, T, type Tone } from '../ui/kit';
import { APP } from '../ui/logo';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';
import { passwordError } from './auth';
import { LanguageSheet } from './language';
import { go, useGo } from './nav';

export const useNotices = (on = true) => useQuery({ queryKey: ['/notices'], queryFn: () => api.get<Note[]>(`/${audience}/notifications`), enabled: on, refetchInterval: 60_000 });
export function Notices() {
  const t = useT(), nav = useGo(), q = useNotices(), read = useAction(() => api.post(`/${audience}/notifications/read`)), fresh = q.data?.some((n) => !n.readAt);
  const [before, setBefore] = useState<string[]>([]);
  useEffect(() => { void q.refetch(); }, []); // eslint-disable-line -- a finish code may have come in just now
  useEffect(() => { if (fresh && !read.isPending) { setBefore(q.data!.filter((n) => !n.readAt).map((n) => n.id)); read.mutate(); } }, [fresh]); // eslint-disable-line
  return <Screen gap={8} head={<Head over={t('Activity')} title={t('Notifications')} sub={t(isOwner ? 'News about your orders' : isProvider ? 'Updates about your jobs' : 'Updates about your bookings')} />} refresh={q.refetch}>{q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading rows={5} height={92} /> : !q.data.length ? <Empty icon={Bell} title={t('Nothing yet')}>{t(isOwner ? 'News about your orders will be here.' : isProvider ? 'News about your jobs will be here.' : 'News about your bookings will be here.')}</Empty>
    : q.data.map((n) => { const money = (isProvider || isOwner) && n.link === 'wallet', open = money || /^[0-9a-f-]{36}$/.test(n.link ?? ''), isNew = before.includes(n.id), [I, tone] = look(n); return <Card key={n.id} onPress={open ? () => (money ? nav.navigate('Tabs', { screen: isOwner ? 'Takings' : 'Wallet' }) : nav.navigate(isOwner ? 'Order' : isProvider ? 'Job' : 'Booking', { id: n.link! })) : undefined} style={{ flexDirection: 'row', gap: 16, borderColor: isNew ? '#9FA5B0' : C.line }}><Dot icon={I} tone={tone} /><View style={{ flex: 1, gap: 4 }}><View style={[row, { gap: 6 }]}><T s="lead" w="semi" style={{ flex: 1 }}>{n.title}</T>{isNew && <Badge tone="amber">{t('New')}</Badge>}</View>{!!n.body && <T s="small" color={C.soft}>{n.body}</T>}<T s="small" color={C.soft}>{ago(n.createdAt, t)}</T></View></Card>; })}</Screen>;
}
/** The picture beside a message, from what it is about. */
function look(n: Note): [Icon, Tone] { const x = `${n.title} ${n.body ?? ''}`; return /₹/.test(n.title) || /pay|paid|refund/i.test(n.title) ? [Payments, 'blue'] : /cancel|problem|not |రద్దు|క్యాన్సిల్|ప్రాబ్లం|रद्द/i.test(n.title) ? [CircleAlert, 'gray'] : /accept|hurray|confirm|approved|హుర్రే|సూపర్|ఓకే|हुर्रे|स्वीकार/i.test(x) ? [CircleCheck, 'amber'] : /finish|done|complete|review/i.test(x) ? [Star, 'gray'] : [Bell, 'blue']; }
export function PasswordPage() {
  const t = useT(), nav = useGo(), me = useQuery({ queryKey: ['/me'], queryFn: () => api.get<{ hasPassword?: boolean }>(`/${audience}/me`) }), has = me.data?.hasPassword !== false, s = useSession(), [lost, setLost] = useState(false), [busy, setBusy] = useState(false);
  const f = useForm({ currentPassword: '', newPassword: '' }, (v) => ({ currentPassword: has && !v.currentPassword ? 'Enter your current password' : undefined, newPassword: passwordError(v.newPassword) }), async (v) => { await api.post(`/${audience}/me/password`, v); toast('Password changed'); nav.goBack(); });
  const forgot = async () => { await s.signOut(); setTimeout(() => { if (go.isReady()) go.navigate('Reset'); }, 500); };
  return <Screen head={<Head over={t('Account')} title={t(has ? 'Change password' : 'Set a password')} />} footer={<Button busy={f.busy} onPress={() => void f.submit()}>{t('Save')}</Button>}><Card style={{ gap: 18 }}>{!has && <Notice>{t('You sign in with Google. With a password you can also use your email.')}</Notice>}
    {has && <Input name="Current password" secret autoCapitalize="none" value={f.v.currentPassword} onChangeText={f.put('currentPassword')} error={f.errors.currentPassword} />}<Input name="New password" secret autoCapitalize="none" autoComplete="new-password" hint="10+ characters, with at least a letter and a number." value={f.v.newPassword} onChangeText={f.put('newPassword')} error={f.errors.newPassword} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}{has && <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setLost(true)}><T s="small" w="semi" color={C.bronze}>{t('Forgot your current password?')}</T></Pressable>}</Card>
    <Confirm art={Mail} open={lost} onClose={() => setLost(false)} title={t('Get a code by email?')} body={t(s.user?.email ? 'We sign you out and email a code to {email}. With it you choose a new password.' : 'Add your email under “Your details” first. The code goes there.', { email: s.user?.email ?? '' })} yes={t(s.user?.email ? 'Continue' : 'Your details')} no={t('Not now')} busy={busy} onYes={() => { setLost(false); if (!s.user?.email) { nav.navigate('Details'); return; } setBusy(true); void forgot().finally(() => setBusy(false)); }} /></Screen>;
}
export const Item = ({ icon: I, children, value, mono, onPress, first }: { icon: Icon; children: string; value?: string; mono?: boolean; onPress: () => void; first?: boolean }) => <Pressable accessibilityRole="button" onPress={onPress} android_ripple={{ color: C.low }} style={[row, { gap: 16, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderColor: C.line }]}><I size={26} color={C.navy} /><View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: 12 }}><T s="lead" w="semi">{children}</T>{value ? <T s={mono ? 'body' : 'small'} w={mono ? 'regular' : 'semi'} mono={mono} color={mono ? C.navy : C.bronze} style={{ flexShrink: 1 }}>{value}</T> : null}</View>{!value && <ChevronRight size={24} color={C.soft} />}</Pressable>;
/** A name on the left and what we know on the right. */
export const Detail = ({ name, children, last, empty }: { name: string; children: string; last?: boolean; empty?: boolean }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 9, borderBottomWidth: last ? 0 : 1, borderColor: C.line }}><T color={C.soft}>{name}</T><T s="small" w="semi" color={empty ? C.soft : C.ink} fit={children.includes('@')} style={{ flex: 1, textAlign: 'right' }}>{children}</T></View>;
/** Who is signed in, inside the dark header. */
export const Who = ({ name, phone, email, src, children }: { name: string; phone: string | null; email?: string | null; src?: string | null; children?: ReactNode }) => <View style={[row, { gap: 16, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassLine, borderRadius: R.l, padding: 16 }]}><Avatar name={name} src={src} size={50} /><View style={{ flex: 1, gap: 2 }}><T s="title" w="semi" color={C.white} style={{ fontSize: 18, lineHeight: 24 }}>{name}</T>{phone ? <T mono color={C.onNavy}>{phoneText(phone)}</T> : !!email && <T s="small" color={C.onNavy}>{email}</T>}{children}</View></View>;
/** Notifications, language, password and help: the same in all apps. */
export function Common({ signedIn = true, children }: { signedIn?: boolean; children?: ReactNode }) {
  const { t, lang } = useI18n(), nav = useGo(), s = useSession(), c = useConfig(), [language, setLanguage] = useState(false), [leave, setLeave] = useState(false), [busy, setBusy] = useState(false);
  return <>{signedIn && !!s.user && !s.user.email && <Notice tone="amber" title={t('Add your email')}>{t('If you forget your password, we send the code there. Add it under “Your details”.')}</Notice>}<Card style={{ padding: 0, overflow: 'hidden' }}>{children}{signedIn && <Item icon={Bell} first={!children} onPress={() => nav.navigate('Notices')}>{t('Notifications')}</Item>}<Item icon={Globe} first={!signedIn} value={LANGUAGES.find((l) => l.code === lang)?.native} onPress={() => setLanguage(true)}>{t('Language')}</Item>{signedIn && <Item icon={Lock} onPress={() => nav.navigate('Password')}>{t('Password')}</Item>}{c?.supportPhone && <Item icon={Phone} mono value={phoneText(c.supportPhone)} onPress={() => void Linking.openURL(`tel:${c.supportPhone}`)}>{t('Call our office')}</Item>}</Card>
    {signedIn && <Button kind="bad" icon={LogOut} style={{ borderRadius: R.l }} onPress={() => setLeave(true)}>{t('Sign out')}</Button>}
    <View style={{ gap: 6 }}>{signedIn && <Button kind="plain" small onPress={() => nav.navigate('DeleteAccount')}>{t('Delete account')}</Button>}<Button kind="plain" small onPress={() => void Linking.openURL(privacyPage)}>{t('Privacy')}</Button><T s="small" center color={C.faint}>{APP} {[about.version, about.stage].filter(Boolean).join(' · ')}</T></View><LanguageSheet open={language} onClose={() => setLanguage(false)} />
    <Confirm art={LogOut} open={leave} onClose={() => setLeave(false)} title={t('Sign out?')} body={t(isOwner ? 'This phone will no longer ring for new orders.' : isProvider ? 'This phone will no longer ring for new jobs.' : 'You will not get news about your bookings on this phone.')} yes={t('Sign out')} no={t('Stay')} danger busy={busy} onYes={() => { setBusy(true); void s.signOut().finally(() => { setBusy(false); setLeave(false); }); }} /></>;
}
