// The voice button: the customer says what they want, the app goes there and does it. Everything runs on the phone for free.
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { inr, today } from '../lib/format';
import { useI18n, useT } from '../lib/i18n';
import { askMicrophone, onVoice, phone } from '../lib/phone';
import { useSession } from '../lib/session';
import { chat, match, understand, type Said } from '../lib/talk';
import type { Booking, BookingDetail, Card as Found } from '../lib/types';
import { useGo } from '../shared/nav';
import { Mic } from '../ui/icons';
import { Button, Sheet, T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';
import { bagOf, basket, inBasket, useBaskets } from './basket';
import { OPEN } from './bits';
import { usePlace } from './place';

const WAIT = 6;
/** Counts down before something they asked for is booked, so a word heard wrong can still be stopped. */
export function Soon({ total, what, when, onGo, onStop }: { total: number | null; what: string; when?: string; onGo: () => void; onStop: () => void }) {
  const { t, lang } = useI18n(), [left, setLeft] = useState(WAIT), run = useRef(onGo), done = useRef(false);
  run.current = onGo;
  useEffect(() => { phone.say(t('Booking {name} now. Press Stop if this is wrong.', { name: what }), `${lang}-IN`); }, []); // eslint-disable-line
  useEffect(() => {
    if (done.current) return;
    if (left <= 0) { done.current = true; run.current(); return; }
    const h = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(h);
  }, [left]);
  // Nothing is booked behind their back: leaving the app stops it.
  useEffect(() => { const s = AppState.addEventListener('change', (x) => { if (x !== 'active') onStop(); }); return () => s.remove(); }, []);
  if (left <= 0) return null;
  return <View style={[row, { gap: 12, backgroundColor: C.sandLight, borderRadius: R.m, padding: 12, marginBottom: 8 }]}><View style={{ flex: 1 }}><T w="bold" color={C.goldInk}>{t('Booking in {n} seconds', { n: left })}</T><T s="small" color={C.goldInk}>{[what, when, total != null && inr(total)].filter(Boolean).join(' • ')}</T></View><Button small kind="bad" onPress={onStop}>{t('Stop')}</Button></View>;
}

export function VoiceButton() {
  const t = useT(), i = useSafeAreaInsets(), [open, setOpen] = useState(false), [can, setCan] = useState(false);
  useEffect(() => { phone.canListen().then(setCan, () => {}); }, []);
  if (!can) return null;
  return <><Pressable accessibilityRole="button" accessibilityLabel={t('Book by speaking')} onPress={() => setOpen(true)} style={({ pressed }) => [{ position: 'absolute', right: 16, bottom: Math.max(i.bottom, 7) + 84, width: 58, height: 58, borderRadius: 29, backgroundColor: C.gold, borderWidth: 3, borderColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 }, lift]}><Mic size={28} color={C.goldInk} /></Pressable>{open && <Listen onClose={() => setOpen(false)} />}</>;
}
type State = 'start' | 'talk' | 'listen' | 'think' | 'ask' | 'denied' | 'never';
function Listen({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n(), nav = useGo(), { user } = useSession(), { place } = usePlace(), bags = useBaskets();
  const [state, show] = useState<State>('start'), [text, setText] = useState(''), [say, setSay] = useState(''), size = useRef(new Animated.Value(0)).current, on = useRef(true), last = useRef(''), voice = `${lang}-IN`;
  /** What they are in the middle of booking, and what we asked about it. */
  const draft = useRef<{ s: Found; x: Said; asked: 'this' | 'day' | 'time' } | null>(null), silent = useRef(0), live = useRef<State>('start');
  /** At once, because the phone may answer before the next drawing. */
  const move = (x: State) => { live.current = x; show(x); };
  const start = async (hello = false) => {
    setText(''); setSay(''); last.current = '';
    const r = await askMicrophone().catch(() => 'no' as const);
    if (!on.current) return;
    if (r !== 'yes') { move(r === 'never' ? 'never' : 'denied'); return; }
    if (hello) talk(t('Hello! What do you need today?')); else { move('listen'); phone.listen(voice); }
  };
  /** Says it, then listens for the answer. */
  const talk = (m: string) => { if (on.current) { setText(''); setSay(m); move('talk'); phone.say(m, voice); } };
  const act = async (heard: string) => {
    setText(heard); move('think');
    silent.current = 0;
    const d = draft.current, c = chat(heard), to = (run: () => void) => { if (on.current) { onClose(); run(); } };
    let x = understand(heard, today());
    draft.current = null;
    try {
      if (d?.asked === 'this' && c === 'yes') return book(d.s, d.x, to);
      if (d?.asked === 'this' && c === 'no') return talk(t('All right. What do you need?'));
      if (d && d.asked !== 'this' && c !== 'bye' && c !== 'no') {
        // "10" alone is an answer to "what time?".
        if (d.asked === 'time' && !x.time) x = understand(`at ${heard}`, today());
        if (x.day || x.time) return book(d.s, { ...d.x, day: x.day || d.x.day, time: x.time || d.x.time }, to);
      }
      if (c === 'bye' || (c === 'no' && !x.words.length)) { phone.say(t('Okay. Tap the mic when you need me.'), voice); return onClose(); }
      if (c === 'how') return talk(t('I am fine, thank you! What can I book for you?'));
      if (c === 'who') return talk(t('I am the Shaan helper. I can book services, order food, and show your bookings. What do you need?'));
      if (c === 'thanks') return talk(t('You are welcome! Anything else?'));
      if (c === 'hello' && !x.words.length) return talk(t('Hello! What do you need today?'));
      if (x.wish === 'services' && !/service|సర్వీస|सर्विस/i.test(heard)) return talk(t('What would you like to book?'));
      switch (x.wish) {
        case 'home': return to(() => nav.navigate('Tabs', { screen: 'Home' }));
        case 'services': return to(() => nav.navigate('Tabs', { screen: 'Explore' }));
        case 'bookings': return to(() => nav.navigate('Tabs', { screen: 'Bookings' }));
        case 'history': return to(() => nav.navigate('Tabs', { screen: 'History' }));
        case 'account': return to(() => nav.navigate('Tabs', { screen: 'Account' }));
      }
      if (x.wish !== 'book' && x.wish !== 'show') {
        if (!user) return to(() => nav.navigate('SignIn'));
        if (x.wish === 'help') return to(() => nav.navigate('Tickets'));
        if (x.wish === 'addresses') return to(() => nav.navigate('Addresses'));
        const list = await api.get<Booking[]>(`/customer/bookings?status=${OPEN}&pageSize=10`);
        if (!list.length) return talk(t('You have no open bookings.'));
        if (x.wish === 'pay' || x.wish === 'code') {
          const all = await Promise.all(list.map((b) => api.get<BookingDetail>(`/customer/bookings/${b.id}`))), fit = all.filter((b) => (x.wish === 'pay' ? b.payNow > 0 : b.finishCode || b.startCode));
          if (!fit.length) return talk(t(x.wish === 'pay' ? 'Nothing is due now.' : 'There is no code yet. It comes when somebody takes your booking.'));
          const one = fit.length === 1 ? fit[0]! : null;
          return to(() => (!one ? nav.navigate('Tabs', { screen: 'Bookings' }) : x.wish === 'pay' ? nav.navigate('Pay', { id: one.id }) : nav.navigate('Booking', { id: one.id })));
        }
        // With several bookings they choose which one. Cancelling always needs their tap.
        return to(() => (list.length === 1 ? nav.navigate('Booking', { id: list[0]!.id, ask: x.wish as 'cancel' | 'move' }) : nav.navigate('Tabs', { screen: 'Bookings' })));
      }
      const near = place ? `&locationId=${place.id}` : '', found = await match(x.words, (w) => api.get<Found[]>(`/public/services?pageSize=50&search=${encodeURIComponent(w)}${near}`));
      if (!found) return talk(x.words.length ? t('We could not find “{name}” here. Please say it another way.', { name: x.words.join(' ') }) : t('What would you like to book?'));
      const s = found.s;
      if (!found.sure && x.wish === 'book') { draft.current = { s, x, asked: 'this' }; return talk(t('Do you mean {name}?', { name: s.name })); }
      if (!found.sure) return to(() => nav.navigate('Services', { term: x.words.reduce((a, b) => (b.length > a.length ? b : a)) }));
      if (x.wish === 'show') return to(() => nav.navigate('Service', { slug: s.slug, name: s.name }));
      return book(s, x, to);
    } catch (e) { talk(t((e as Error).message)); }
  };
  const book = (s: Found, x: Said, to: (run: () => void) => void) => {
      if (s.inStock === false || !s.onlineBooking) return to(() => nav.navigate('Service', { slug: s.slug, name: s.name }));
      if (inBasket(s)) {
        const g = bagOf(s), p = s.pricing, step = p.step ?? 1, min = p.minQuantity ?? step, n = Math.min(p.maxQuantity ?? 100, Math.max(min, Math.round((x.quantity ?? min) / step) * step)), empty = !bags[g]?.list.length;
        return to(() => { basket.put(g, { id: s.id, slug: s.slug, quantity: Number(n.toFixed(3)), amount: p.amount ?? 0, answers: {} }, s.stallName ?? s.categoryName); nav.navigate('Basket', { group: g, go: empty }); });
      }
      if (user && (!x.day || !x.time)) { draft.current = { s, x, asked: x.day ? 'time' : 'day' }; return talk(t(x.day ? 'What time should we come?' : x.time ? 'Which day should we come?' : 'For {name}, which day and time?', { name: s.name })); }
      return to(() => { nav.navigate('Book', { slug: s.slug, day: x.day, time: x.time, go: !!x.day && !!x.time }); if (!user) nav.navigate('SignIn'); });
  };
  const next = useRef(act); next.current = act;
  useEffect(() => {
    const off = onVoice((v) => {
      if (!on.current) return;
      if (v.kind === 'spoken') { if (live.current === 'talk') { move('listen'); phone.listen(voice); } }
      else if (live.current !== 'listen') return; // the end of an earlier try
      else if (v.kind === 'level') Animated.timing(size, { toValue: v.level, duration: 90, useNativeDriver: true }).start();
      else if (v.kind === 'heard') { last.current = v.text; setText(v.text); }
      else if (v.kind === 'final' || last.current) { const said = v.text && v.kind === 'final' ? v.text : last.current; last.current = ''; if (said) void next.current(said); else { setSay(t('We did not hear anything.')); move('ask'); } }
      else if (v.text === 'quiet' && !silent.current++) talk(t('Are you there? Tell me what you need.'));
      else { setSay(t(v.text === 'net' ? 'Please check your internet and try again.' : v.text === 'quiet' ? 'We did not hear anything.' : v.text === 'language' ? 'Your phone cannot listen in this language. Choose English in Account, or add the language in the Google app.' : 'The microphone did not work. Please try again.')); move('ask'); }
    });
    void start(true);
    const a = AppState.addEventListener('change', (x) => { if (x === 'background') onClose(); });
    return () => { on.current = false; off(); a.remove(); phone.stopListening(); if (live.current === 'talk') phone.hush(); };
  }, []); // eslint-disable-line
  const title = state === 'think' ? t('One moment…') : state === 'talk' ? t('Shaan') : state === 'listen' ? t('Listening…') : state === 'start' ? t('Book by speaking') : state === 'ask' ? t('Please try again') : t('The microphone is off');
  return <Sheet open onClose={onClose} title={title} footer={state === 'never' ? <Button onPress={() => phone.allow('location')}>{t('Open settings')}</Button> : state === 'ask' || state === 'denied' ? <Button icon={Mic} onPress={() => void start()}>{t('Speak again')}</Button> : undefined}>
    <View style={{ alignItems: 'center', gap: 18, paddingVertical: 12 }}>
      <View style={{ width: 168, height: 168, alignItems: 'center', justifyContent: 'center' }}>{[168, 128].map((n, k) => <Animated.View key={n} style={{ position: 'absolute', width: n, height: n, borderRadius: n, backgroundColor: k ? C.gold : C.sand, opacity: state === 'listen' ? 0.7 : 0.3, transform: [{ scale: size.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }] }} />)}<View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' }}><Mic size={40} color={C.white} /></View></View>
      {state === 'denied' || state === 'never' ? <T center color={C.soft}>{t('Allow the microphone, so that you can book by speaking. It listens only while this is open.')}</T> : <>{!!text && <T s="title" w="semi" center>{`“${text}”`}</T>}{!!say && <T s={text ? 'body' : 'title'} w={text ? 'regular' : 'semi'} center color={text ? C.soft : C.navy}>{say}</T>}
        {!text && <View style={{ gap: 6 }}><T s="small" center color={C.soft}>{t('You can say:')}</T>{['Book sofa cleaning tomorrow at 10', 'Order 1 kg chicken', 'Show my bookings', 'What is my code?'].map((x) => <T key={x} center w="medium">{t(x)}</T>)}</View>}</>}
    </View>
  </Sheet>;
}
