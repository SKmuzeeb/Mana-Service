import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { ago, inr } from '../lib/format';
import { need, useAction, useEndless, useForm, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { useGo } from '../shared/nav';
import { Bank, Row, Take, type Entry } from '../shared/wallet';
import { ChevronRight, IndianRupee, PartyPopper, Payments, Wallet as WalletIcon } from '../ui/icons';
import { Button, Card, Confirm, Deep, Dot, Empty, Failed, H, Head, Info, Input, Loading, Notice, Screen, T } from '../ui/kit';
import { Tap } from '../ui/motion';
import { photos } from '../ui/photos';
import { C, lift, R, row } from '../ui/theme';
import { Trail, Warm, WarmCard } from '../ui/warm';

interface Purse { balance: number; canWithdraw: boolean; minWithdrawal: number; waiting: { id: string; amount: number; sentTo: string; createdAt: string; onItsWay: boolean } | null; bank: { bankName: string; accountLast4: string } | null;
  invite: { code: string; url: string; reward: number; when: 'join' | 'booking'; max: number; friends: number; paidFriends: number; earned: number; /** New here, and nobody invited them yet. */ canEnter: boolean } }
const usePurse = () => useGet<Purse>('/customer/wallet', {}, { every: 30_000 });

/** Money for the next bookings, or for their bank once they have had one. */
export function Purse() {
  const t = useT(), nav = useGo(), i = useSafeAreaInsets(), { data: w, error, refetch } = usePurse(), q = useEndless<Entry>('/customer/wallet/entries', {}, { every: 30_000 }), [open, setOpen] = useState<'take' | 'bank' | 'back' | null>(null), [pulling, setPulling] = useState(false), close = () => setOpen(null);
  const back = useAction((id: string) => api.post(`/customer/wallet/withdrawals/${id}/cancel`), { success: 'Withdrawal cancelled. The money is back in your wallet.', done: close });
  if (!w) return <Screen head={<Head title={t('Your wallet')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading rows={3} height={110} />}</Screen>;
  const can = !w.waiting && w.canWithdraw && w.balance >= w.minWithdrawal;
  const above = <View style={{ gap: 16, paddingBottom: 8 }}><Head title={t('Your wallet')}><View style={{ gap: 14 }}><View><T s="small" color={C.onDeep}>{t('For your next bookings')}</T><T s="amount" color={C.gold} fit>{inr(w.balance)}</T></View>
      {can && <Button kind="gold" icon={IndianRupee} onPress={() => setOpen(w.bank ? 'take' : 'bank')}>{t('Withdraw to my bank')}</Button>}{!can && !w.waiting && <T s="small" color={C.onDeep}>{w.canWithdraw ? t('You can withdraw from {amount}.', { amount: inr(w.minWithdrawal) }) : t('You can withdraw after your first booking is done and paid.')}</T>}</View></Head>
    <View style={{ paddingHorizontal: 16, gap: 16 }}>
      {w.waiting && <Notice tone="amber" icon={IndianRupee} title={t('{amount} is on its way', { amount: inr(w.waiting.amount) })}><T color={C.goldInk}>{t('Our office sends it to {account}. You asked {when}.', { account: w.waiting.sentTo, when: ago(w.waiting.createdAt, t) })}</T>{!w.waiting.onItsWay && <Tap accessibilityRole="button" hitSlop={10} onPress={() => setOpen('back')} style={{ paddingTop: 8 }}><T s="small" w="semi" color={C.bronze}>{t('Cancel withdrawal')}</T></Tap>}</Notice>}
      <Card style={{ gap: 4 }}><H>{t('How to use it')}</H><T color={C.soft}>{t('Book a service. On the payment page, tap “Use from my wallet”. You pay only the rest.')}</T></Card>
      {w.invite.reward > 0 && <Link icon={PartyPopper} title={t('Invite a friend, get {amount}', { amount: inr(w.invite.reward) })} text={t('Send your code. It takes a minute.')} onPress={() => nav.navigate('Invite')} />}
      {w.bank && <Link icon={Payments} title={w.bank.bankName} text={`•••• ${w.bank.accountLast4}`} onPress={w.waiting ? undefined : () => setOpen('bank')} />}
      <T s="title" accessibilityRole="header">{t('In and out')}</T></View></View>;
  return <View style={{ flex: 1, backgroundColor: C.bg }}><FlatList data={q.list ?? []} keyExtractor={(e) => String(e.id)} ListHeaderComponent={above} renderItem={({ item, index }) => <Row e={item} first={!index} last={index === (q.list?.length ?? 0) - 1} />} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 + i.bottom }} onEndReached={q.more} onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={pulling} colors={[C.sage]} progressViewOffset={i.top} onRefresh={() => { setPulling(true); void Promise.all([refetch(), q.refetch()]).finally(() => setPulling(false)); }} />} ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.sage} style={{ padding: 16 }} /> : undefined}
      ListEmptyComponent={q.list ? <Empty icon={WalletIcon} title={t('Nothing here yet')}>{t('Money for inviting friends comes here.')}</Empty> : q.error ? <Failed error={q.error} retry={q.refetch} /> : <View style={{ paddingHorizontal: 16 }}><Loading rows={2} height={72} /></View>} />
    {open === 'take' && <Take w={{ available: w.balance, minWithdrawal: w.minWithdrawal, bank: w.bank }} close={close} />}{open === 'bank' && <Bank next={!w.bank && can} close={close} done={() => { void refetch().then(() => setOpen(!w.bank && can ? 'take' : null)); }} />}
    <Confirm art={WalletIcon} open={open === 'back'} onClose={close} title={t('Cancel this withdrawal?')} body={t('The money goes back to your wallet.')} yes={t('Cancel withdrawal')} no={t('Keep it')} danger busy={back.isPending} onYes={() => w.waiting && back.mutate(w.waiting.id)} /></View>;
}
const Link = ({ icon, title, text, onPress }: { icon: typeof WalletIcon; title: string; text: string; onPress?: () => void }) => <Card onPress={onPress} style={[row, { gap: 14 }]}><Dot icon={icon} tone="amber" /><View style={{ flex: 1 }}><T s="lead">{title}</T><T s="small" color={C.soft}>{text}</T></View>{onPress && <ChevronRight size={22} color={C.soft} />}</Card>;

/** The own code, and the phone's own window to send it with. */
export function Invite() {
  const t = useT(), { data: w, error, refetch } = usePurse(), [typed, setTyped] = useState(false);
  const f = useForm({ code: '' }, (v) => ({ code: need(v.code, 'Enter the code') }), async (v) => { await add.mutateAsync(v.code.trim()); }), add = useAction((code: string) => api.post('/customer/invite', { code }), { success: 'Done. Your friend gets the thanks.', failed: () => true });
  if (!w) return <Screen head={<Head title={t('Invite a friend')} />}>{error ? <Failed error={error} retry={refetch} /> : <Loading rows={2} height={200} />}</Screen>;
  const x = w.invite, amount = inr(x.reward), full = x.paidFriends >= x.max;
  if (!x.reward) return <Screen head={<Head title={t('Invite a friend')} />}><Empty icon={PartyPopper} title={t('Inviting is switched off for now')} /></Screen>;
  const send = () => void Share.share({ message: t('I use Shaan for repairs, cleaning and deliveries at home. Join with my code {code}: {url}', { code: x.code, url: x.url }) });
  return <Screen head={<Head title={t('Invite a friend')} />} refresh={refetch} footer={<Button kind="book" next onPress={send}>{t('Send my code')}</Button>}>
    <WarmCard top={<Warm photo={photos.party} high={190} title={t('Get {amount} for each friend', { amount })} sub={t('It comes to your wallet.')} />} />
    <View accessible accessibilityLabel={`${t('Your code')}: ${x.code.split('').join(' ')}`} style={[{ borderRadius: R.xl }, lift]}><Deep style={{ borderRadius: R.xl, padding: 20, gap: 12 }}><T s="lead" color={C.gold}>{t('Your code')}</T><View style={{ flexDirection: 'row', gap: 8 }}>{x.code.split('').map((c, n) => <View key={n} style={{ flex: 1, height: 56, borderRadius: R.m, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}><T s="big" color={C.sage}>{c}</T></View>)}</View></Deep></View>
    <Card style={{ gap: 14 }}><H>{t('How it works')}</H><Trail at={-1} steps={[{ name: t('Send your code to a friend') }, { name: t(x.when === 'join' ? 'They create an account with your code and their mobile number' : 'They join with your code and finish their first booking') }, { name: t('{amount} comes to your wallet', { amount }), text: t('Use it for a booking. After your first finished booking you can also send it to your bank.') }]} /></Card>
    <Card><Info name={t('Friends who joined')}>{String(x.friends)}</Info><Info name={t('You got')} strong>{inr(x.earned)}</Info>{full && <T s="small" color={C.soft}>{t('You have reached the most friends we pay for. Thank you!')}</T>}</Card>
    {x.canEnter && <Card style={{ gap: 12 }}>{typed ? <><Input name="Code from a friend" autoFocus autoCapitalize="characters" autoCorrect={false} maxLength={12} value={f.v.code} onChangeText={f.put('code')} error={f.errors.code} />{!!f.error && <Notice tone="red">{t(f.error)}</Notice>}<Button busy={f.busy} onPress={() => void f.submit()}>{t('Save')}</Button></> : <Button kind="plain" onPress={() => setTyped(true)}>{t('Did a friend send you a code?')}</Button>}</Card>}
  </Screen>;
}
