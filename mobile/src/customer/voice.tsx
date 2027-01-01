// The voice assistant: the customer says "Hey Shaan" and says what they want, the app answers, goes there and does it. Everything runs on the phone for free.
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, BackHandler, Easing, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { clock, dayName, inr, today } from '../lib/format';
import { LANGUAGES, useI18n } from '../lib/i18n';
import { about, askMicrophone, kept, mayListen, onVoice, phone, setWake, useWake } from '../lib/phone';
import { useConfig } from '../lib/hooks';
import { useSession } from '../lib/session';
import { another, beyond, called, chat, interrupts, kindOf, languageIn, match, messageIn, onlyStop, pointsBack, SPOKEN, starsIn, understand, wantsAgain, type Meant, type Said } from '../lib/talk';
import type { Booking, BookingDetail, Card as Found, Ref } from '../lib/types';
import { go as nav } from '../shared/nav';
import { Mic, X } from '../ui/icons';
import { Button, Sheet, T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';
import { bagOf, basket, inBasket, pickBasket, useBaskets } from './basket';
import { OPEN } from './bits';
import { usePlace } from './place';

const WAIT = 6;
/** Counts down before something they asked for is booked, so a word heard wrong can still be stopped. */
export function Soon({ total, what, when, onGo, onStop }: { total: number | null; what: string; when?: string; onGo: () => void; onStop: () => void }) {
  const { t, lang } = useI18n(), [left, setLeft] = useState(WAIT), run = useRef(onGo), done = useRef(false);
  run.current = onGo;
  useEffect(() => { const h = setTimeout(() => phone.say(t('Booking {name} now. Press Stop if this is wrong.', { name: what }), `${lang}-IN`), 2000); return () => clearTimeout(h); }, []); // eslint-disable-line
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

/** Pages where nobody should be listened to: secrets and payments. */
const OFF = ['Pay', 'SignIn', 'SignUp', 'Reset', 'Password', 'DeleteAccount', 'Welcome', ''];
/** Waits for "Hey Shaan" while the app is open, then opens the assistant. There is no button. */
export function HeyShaan({ page }: { page: string }) {
  const { t, lang } = useI18n(), { user } = useSession(), wake = useWake(), [can, setCan] = useState(false), [open, setOpen] = useState<string | null>(null), [seen, setSeen] = useState(''), i = useSafeAreaInsets(), [front, setFront] = useState(AppState.currentState === 'active');
  useEffect(() => { phone.canListen().then(setCan, () => {}); const a = AppState.addEventListener('change', (x) => setFront(x === 'active')); return () => a.remove(); }, []);
  const quiet = OFF.includes(page), tongue = kept.talk || lang;
  useEffect(() => {
    if (!can || wake !== '1' || open !== null || !front || quiet) return;
    let on = true, h: ReturnType<typeof setTimeout> | undefined, heard = '', fails = 0, soon: ReturnType<typeof setTimeout> | undefined;
    const again = (ms: number) => { clearTimeout(h); h = setTimeout(() => { void mayListen().then((ok) => { if (!on || !ok) { if (on) show('no microphone'); return; } heard = ''; show('waiting'); phone.waitForName(`${tongue}-IN`); again(30_000); }); }, ms); }; // also when the phone never answers
    const show = (x: string) => { if (about.stage) setSeen(x); };
    const take = (x: string) => { const rest = called(x); if (rest === null) return false; on = false; setOpen(rest); return true; };
    const off = onVoice((v) => {
      if (!on) return;
      if (v.kind === 'level') return;
      clearTimeout(soon);
      if (v.kind === 'heard' || v.kind === 'final') show(`heard: ${v.text.split('\n')[0] || '-'}`); else if (v.kind === 'error' && v.text !== 'quiet') show(`${v.text} ${v.level}`);
      if (v.kind === 'heard') { heard = v.text; fails = 0; if (called(heard) !== null) soon = setTimeout(() => { if (on) take(heard); }, 1000); } // at once, when they say no more
      else if (v.kind === 'final') { fails = 0; if (!take(v.text) && !take(heard)) again(250); }
      else if (v.kind === 'error') { if (heard && take(heard)) return; if (v.text === 'quiet') fails = 0; else fails++; again(v.text === 'quiet' || v.text === 'again' ? 250 : v.text === 'busy' ? 2000 : Math.min(8000, 700 * fails)); }
    });
    again(1500); // the last answer may still be spoken
    return () => { on = false; clearTimeout(h); clearTimeout(soon); off(); phone.stopListening(); };
  }, [can, wake, open, front, quiet, tongue]);
  useEffect(() => { if (quiet) setOpen(null); }, [quiet]);
  return <>{can && !!user && !wake && page === 'Tabs' && <Sheet open onClose={() => setWake(false)} title={t('Say “Hey Shaan”')} footer={<><Button onPress={() => void askMicrophone().then((r) => setWake(r === 'yes'))}>{t('Turn on')}</Button><Button kind="plain" onPress={() => setWake(false)}>{t('Not now')}</Button></>}><T color={C.soft}>{t('Say “Hey Shaan” to book, order or ask by speaking. While the app is open, the microphone waits for these words. Your phone’s speech service, usually from Google, does the listening. It is off when the app is closed, when you pay and when you sign in. You can turn it off in Account.')}</T></Sheet>}{!!about.stage && wake === '1' && open === null && !quiet && !!seen && <View pointerEvents="none" style={{ position: 'absolute', top: i.top + 2, alignSelf: 'center', backgroundColor: 'rgba(0,45,62,0.85)', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 2 }}><T s="tiny" color={C.white} numberOfLines={1}>{seen}</T></View>}{open !== null && <Listen first={open} onClose={() => setOpen(null)} />}</>;
}
type State = 'start' | 'talk' | 'listen' | 'think' | 'denied' | 'never';
/** A low curve in our own colours, from the left side of the phone to the right. A warm light in it grows with the voice. */
function Hill({ life, height: h }: { life: Live; height: number }) {
  const { width: w } = useWindowDimensions(), r = (w * w / 4 + 576) / 48, edge = 50 * w / (2 * r); // a big circle, of which only the top is seen: its middle is 24 higher than its sides
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}><View style={[{ position: 'absolute', left: w / 2 - r, top: 0, width: 2 * r, height: 2 * r, borderRadius: r, overflow: 'hidden', backgroundColor: C.navy, borderWidth: 1.5, borderColor: 'rgba(255,208,138,0.6)' }, { experimental_backgroundImage: `linear-gradient(90deg, ${C.slate} ${50 - edge}%, ${C.navy} 50%, ${C.slate} ${50 + edge}%)` } as ViewStyle]}>
    <Animated.View style={[{ position: 'absolute', left: r - 130, top: -h * 0.48, width: 260, height: h * 1.5, opacity: Animated.add(0.35, Animated.multiply(life, 0.45)), transform: [{ scale: Animated.add(1, Animated.multiply(life, 0.15)) }] }, { experimental_backgroundImage: 'radial-gradient(ellipse at center, rgba(255,159,28,0.55) 0%, rgba(255,159,28,0.22) 38%, rgba(255,159,28,0) 70%)' } as ViewStyle]} />
  </View></View>;
}
type Live = Animated.AnimatedAddition;
const middle: ViewStyle = { alignItems: 'center', justifyContent: 'center' }, disc = (size: number, backgroundColor: string): ViewStyle => ({ width: size, height: size, borderRadius: size, backgroundColor, ...middle });
/** The owl listens with wide eyes, which look around and open more with the voice. While it speaks there is a microphone. */
function Owl({ state, level, life }: { state: State; level: Animated.Value; life: Live }) {
  const look = useRef(new Animated.Value(0)).current, turn = useRef(new Animated.Value(0)).current, speaks = state === 'talk';
  useEffect(() => { Animated.spring(turn, { toValue: speaks ? 1 : 0, speed: 16, bounciness: 5, useNativeDriver: true }).start(); }, [speaks, turn]);
  useEffect(() => {
    // Quick while it thinks, else a calm glance to each side now and then.
    const to = (toValue: number, duration: number) => Animated.timing(look, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const a = Animated.loop(Animated.sequence(state === 'think' ? [to(5, 480), to(-5, 480)] : [Animated.delay(2200), to(4, 260), Animated.delay(700), to(-4, 380), Animated.delay(700), to(0, 260)])); a.start(); return () => a.stop();
  }, [state, look]);
  return <View style={[{ width: 92, height: 46 }, middle]}>
    <Animated.View style={{ position: 'absolute', flexDirection: 'row', gap: 3, opacity: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }), transform: [{ scale: turn.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }] }}>
      {[0, 1].map((n) => <View key={n} style={[disc(42, C.sandLight), { borderWidth: 2.5, borderColor: C.gold }]}><Animated.View style={[disc(27, C.goldBright), { transform: [{ translateX: look }] }]}><Animated.View style={[disc(16, '#0B2A33'), { transform: [{ scale: Animated.add(1, Animated.multiply(level, 0.35)) }] }]}><View style={{ position: 'absolute', right: 2, top: 2, width: 5, height: 5, borderRadius: 5, backgroundColor: C.white }} /></Animated.View></Animated.View></View>)}
      <View style={{ position: 'absolute', left: 38.5, bottom: -3, width: 10, height: 10, backgroundColor: C.gold, borderRadius: 2, borderTopRightRadius: 5, borderBottomLeftRadius: 5, transform: [{ rotate: '45deg' }] }} />
    </Animated.View>
    <Animated.View style={[{ position: 'absolute', opacity: turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] }), transform: [{ scale: turn.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }, middle]}>
      <Animated.View style={[disc(60, 'rgba(255,208,138,0.18)'), { position: 'absolute', transform: [{ scale: Animated.add(0.92, Animated.multiply(life, 0.22)) }] }]} />
      <View style={[disc(46, C.tintInk), { borderWidth: 2, borderColor: C.gold }]}><Mic size={26} color={C.gold} /></View>
    </Animated.View>
  </View>;
}
/** How alive it is, from 0 to 1: its own beat while it speaks, the customer's voice while it listens. */
function useLife(state: State, level: Animated.Value) {
  const beat = useRef(new Animated.Value(0)).current, force = useRef(new Animated.Value(0)).current;
  useEffect(() => { const b = Animated.loop(Animated.sequence([1, 0].map((toValue) => Animated.timing(beat, { toValue, duration: 560, easing: Easing.inOut(Easing.sin), useNativeDriver: true })))); b.start(); return () => b.stop(); }, [beat]);
  useEffect(() => { Animated.timing(force, { toValue: { talk: 0.9, think: 0.4, listen: 0.1 }[state as 'talk'] ?? 0, duration: 350, useNativeDriver: true }).start(); }, [state, force]);
  return useRef(Animated.add(Animated.multiply(force, beat), level)).current;
}
type Ask = { kind: 'yes'; run: () => unknown } | { kind: 'when'; day: string; time: string; run: (day: string, time: string) => unknown } | { kind: 'say'; /** What to take from the answer, when the AI read it. */ take?: 'stars' | 'place' | 'language'; run: (heard: string) => unknown };
function Listen({ first, onClose }: { /** What they said together with "Hey Shaan". */ first: string; onClose: () => void }) {
  const { t, lang, setLang } = useI18n(), { user, signOut } = useSession(), { place, setPlace } = usePlace(), bags = useBaskets(), i = useSafeAreaInsets(), smarter = !!useConfig()?.assistant;
  const [state, show] = useState<State>('start'), [text, setText] = useState(''), [say, setSay] = useState(''), level = useRef(new Animated.Value(0)).current, on = useRef(true), last = useRef('');
  // They may speak another language than the one the pages are in.
  const [speak, setSpeak] = useState(() => (kept.talk && SPOKEN.some(([l]) => l === kept.talk) ? kept.talk : lang)), voice = `${speak}-IN`, question = useRef('');
  const translated = async (m: string, l: string) => (l === lang ? m : (await api.post<{ text: string }>('/public/assistant/say', { text: m, lang: l }).catch(() => null))?.text ?? m);
  /** Asks the free AI what was meant. Null when there is none, or it is used up. */
  const before = useRef<string[]>([]), wait = useRef<ReturnType<typeof setTimeout>>(undefined), down = useRef(false), think = (heard: string) => (clearTimeout(wait.current), wait.current = setTimeout(() => { if (on.current && live.current === 'think' && smarter) phone.say(t('One moment…'), `${lang}-IN`); }, 1500), api.post<Meant>('/public/assistant', { said: heard.slice(0, 300), lang: speak, asked: asked.current ? question.current : '', before: pointsBack(heard) ? before.current.slice(0, -1) : [] }).then((m) => { down.current = false; return m; }, () => { down.current = true; return null; }).finally(() => clearTimeout(wait.current)) ) as Promise<Meant | null>;
  /** The question that waits for an answer. */
  const asked = useRef<Ask | null>(null), silent = useRef(0), live = useRef<State>('start');
  /** At once, because the phone may answer before the next drawing. */
  const move = (x: State) => { live.current = x; show(x); if (x !== 'listen') Animated.timing(level, { toValue: 0, duration: 200, useNativeDriver: true }).start(); };
  /** What it is saying now, and what to take out of the next words because it was its own voice. */
  const saying = useRef(''), echo = useRef(''), turn = useRef(0), fails = useRef(0), other = useRef('');
  const listen = (l = speak) => { echo.current = ''; other.current = ''; last.current = ''; setText(''); move('listen'); phone.listen(`${l}-IN`); };
  /** Another language than the chosen one is not answered. It only says so on the screen, and goes on listening. */
  const ignore = (q: Ask | null) => { asked.current = q; setSay(t('I am listening only in {language}.', { language: SPOKEN.find(([l]) => l === speak)?.[1] ?? 'English' })); listen(); };
  const start = async (hello = false) => {
    setText(''); setSay(''); last.current = '';
    const r = await askMicrophone().catch(() => 'no' as const);
    if (!on.current) return;
    if (r !== 'yes') { move(r === 'never' ? 'never' : 'denied'); return; }
    if (hello) talk(t('Yes, I am here. What do you need?')); else listen();
  };
  /** Says it, then listens for the answer. */
  const talk = async (m: string, next: Ask | null = null, l = speak, done = false) => { asked.current = next; question.current = m; const w = done ? m : await translated(m, l); if (!on.current) return;
    const n = ++turn.current; setSay(w); setText(''); last.current = ''; saying.current = w; other.current = ''; move('talk');
    phone.listenOver(`${l}-IN`); // it can be interrupted
    setTimeout(() => { if (on.current && turn.current === n && live.current === 'talk') phone.say(w, `${l}-IN`); }, 600); };
  const leave = (run: () => void, words?: string) => { if (on.current) { if (words) void translated(words, speak).then((w) => phone.say(w, voice)); onClose(); run(); } };
  /** Opens a page behind the drawer, so that they see it happen, and stays for the next wish. */
  const shown = useRef(''), calm = useRef(false), go = (run: () => void, words?: string, next: Ask | null = null) => { if (!on.current) return; run(); calm.current = true; return talk(words ?? t('Here it is. Anything else?'), next); };
  const TAB: Record<string, string> = { Home: 'Okay, here is the home page. What do you need?', Explore: 'Sure, here are our services. Which one do you need?', Bookings: 'Okay, here are your bookings. Anything else?', History: 'Sure, here are your past bookings. Anything else?', Account: 'Okay, here is your account. Anything else?' };
  const tab = (screen: string) => go(() => nav.navigate('Tabs', { screen }), t(TAB[screen]!));
  const whenIs = (b: Booking) => `${dayName(b.scheduledDate, t)}, ${clock(b.startTime)}`;
  /** Asks for the day and the time, whichever is missing. */
  const when = (name: string, day: string, time: string, run: (day: string, time: string) => unknown) => (day && time ? run(day, time) : talk(t(day ? 'What time should we come?' : time ? 'Which day should we come?' : 'Sure, I can book {name}. Which day and time?', { name }), { kind: 'when', day, time, run }));
  const book = (s: Found, x: Said) => {
    if (s.inStock === false || !s.onlineBooking) return go(() => nav.navigate('Service', { slug: s.slug, name: s.name }), t('{name} cannot be booked here right now. I opened its page for you. Anything else?', { name: s.name }));
    if (inBasket(s)) {
      const g = bagOf(s), p = s.pricing, step = p.step ?? 1, min = p.minQuantity ?? step, n = Math.min(p.maxQuantity ?? 100, Math.max(min, Math.round((x.quantity ?? min) / step) * step)), empty = !bags[g]?.list.length;
      return leave(() => { basket.put(g, { id: s.id, slug: s.slug, quantity: Number(n.toFixed(3)), amount: p.amount ?? 0, answers: {} }, s.stallName ?? s.categoryName); nav.navigate('Basket', { group: g, go: empty }); }, t(empty ? 'Okay, I will order {name} for you.' : 'Okay, I added {name} to your basket.', { name: s.name }));
    }
    if (!user) return leave(() => { nav.navigate('Book', { slug: s.slug, day: x.day, time: x.time }); nav.navigate('SignIn'); }, t('Sure, I will book {name}. Please sign in first.', { name: s.name }));
    if (!x.day || !x.time) nav.navigate('Service', { slug: s.slug, name: s.name }); // they see it while it asks
    return when(s.name, x.day, x.time, (day, time) => leave(() => nav.navigate('Book', { slug: s.slug, day, time, go: true }), t('Okay, I will start booking {name}.', { name: s.name })));
  };
  /** Everything about a booking they already have. */
  const about = async (wish: Said['wish'], heard: string, x: Said, said: string) => {
    if (wish === 'rate') {
      const b = (await api.get<Booking[]>('/customer/bookings?status=completed&pageSize=5')).find((y) => y.rating == null);
      if (!b) return talk(t('There is nothing to rate now. Anything else?'));
      const send = async (h: string): Promise<unknown> => { const n = starsIn(h); if (!n) return talk(t('How many stars for {name}, from 1 to 5?', { name: b.serviceName }), { kind: 'say', take: 'stars', run: send }); await api.post(`/customer/bookings/${b.id}/review`, { rating: n, comment: '' }); return talk(t('Thank you! {n} stars given to {name}. Anything else?', { n, name: b.serviceName })); };
      return send(heard);
    }
    const list = await api.get<Booking[]>(`/customer/bookings?status=${OPEN}&pageSize=10`);
    if (!list.length) return talk(t('You have no open bookings.'));
    // The words may name one of them: "cancel my sofa cleaning".
    const named = list.filter((b) => x.words.some((w) => w.length > 2 && b.serviceName.toLowerCase().includes(w))), some = named.length ? named : list;
    const all = await Promise.all(some.map((b) => api.get<BookingDetail>(`/customer/bookings/${b.id}`)));
    const fit = all.filter((b) => (wish === 'pay' ? b.payNow > 0 : wish === 'code' ? b.finishCode || b.startCode : wish === 'cancel' ? b.canCancel : wish === 'move' ? b.canReschedule : wish === 'call' ? b.provider?.phone : wish === 'message' ? b.provider : true));
    if (!fit.length) return talk(t(wish === 'pay' ? 'Nothing is due now.' : wish === 'code' ? 'There is no code yet. It comes when somebody takes your booking.' : wish === 'cancel' ? 'This booking cannot be cancelled now.' : wish === 'move' ? 'The time of this booking cannot be changed now.' : 'Nobody has taken your booking yet.'));
    const run = async (b: BookingDetail): Promise<unknown> => {
      const open = (words?: string) => go(() => nav.navigate('Booking', { id: b.id }), words);
      if (wish === 'pay') return leave(() => nav.navigate('Pay', { id: b.id }), t('Okay, here is the payment page. Please pay there yourself.'));
      if (wish === 'call') return leave(() => void Linking.openURL(`tel:${b.provider!.phone}`).catch(() => {}), t('Okay, calling {name}.', { name: b.provider!.name }));
      if (wish === 'code') { const c = b.finishCode ?? b.startCode!; return open(t(b.finishCode ? 'Your finish code is {code}. Tell it only when the work is done.' : 'Your start code is {code}. Tell it when they reach you.', { code: c.split('').join(' ') })); }
      if (wish === 'status') return open(b.provider ? t('{name} is taking care of your {service}, {when}.', { name: b.provider.name, service: b.serviceName, when: whenIs(b) }) : t('We are still finding somebody for your {service}.', { service: b.serviceName }));
      if (wish === 'cancel') return talk(b.cancelFee > 0 ? t('Cancel {name}, {when}? The fee is {fee}. Say yes or no.', { name: b.serviceName, when: whenIs(b), fee: inr(b.cancelFee) }) : t('Cancel {name}, {when}? Say yes or no.', { name: b.serviceName, when: whenIs(b) }), { kind: 'yes', run: async () => { await api.post(`/customer/bookings/${b.id}/cancel`, { reason: 'Cancelled by voice' }); return open(t('Your booking is cancelled.')); } });
      if (wish === 'move') return when(b.serviceName, x.day, x.time, (scheduledDate, startTime) => talk(t('Move {name} to {when}? Say yes or no.', { name: b.serviceName, when: `${dayName(scheduledDate, t)}, ${clock(startTime)}` }), { kind: 'yes', run: async () => { await api.post(`/customer/bookings/${b.id}/reschedule`, { scheduledDate, startTime }); return open(t('The time is changed.')); } }));
      const send = async (body: string): Promise<unknown> => { if (!body.trim()) return talk(t('What should I tell {name}?', { name: b.provider!.name }), { kind: 'say', run: send }); await api.post(`/customer/bookings/${b.id}/messages`, { body: body.trim() }); return open(t('Your message is sent.')); };
      return send(said);
    };
    if (fit.length === 1) return run(fit[0]!);
    const names = fit.slice(0, 4).map((b) => `${b.serviceName}, ${whenIs(b)}`).join('; ');
    return talk(t('Which one? {names}', { names }), { kind: 'say', run: (h) => { const w = understand(h, today()), one = fit.filter((b) => (!w.day || b.scheduledDate === w.day) && (!w.words.length || w.words.some((y) => b.serviceName.toLowerCase().includes(y)))); return one.length === 1 ? run(one[0]!) : tab('Bookings'); } });
  };
  const act = async (heard: string, smart?: Meant | null): Promise<unknown> => {
    setText(heard); move('think'); silent.current = 0;
    if (!smart && wantsAgain(heard) && saying.current) return talk(saying.current, asked.current, speak, true);
    const q = asked.current; calm.current = false; if (!smart) before.current = [...before.current, heard.slice(0, 200)].slice(-5);
    if (!smart && !['en', 'te', 'hi'].includes(speak)) { smart = await think(heard); if (!smart) return talk('AI is down now. You can still speak English, Telugu or Hindi.', null, 'en', true); }
    if (smart?.other && !smart.language) return ignore(q);
    const c = smart ? smart.answer : chat(heard); let x: Said = smart ? { ...smart, wish: smart.wish === 'chat' ? 'services' : smart.wish } : understand(heard, today());
    /** The phone was not sure, so the AI has a look. */
    const again = async () => { if (smart) return false; const m = await think(heard); if (!m || !on.current) return false; asked.current = q; await act(heard, m); return true; };
    asked.current = null; down.current = false;
    try {
      if (c === 'bye') return leave(() => {}, t('Okay. Say “Hey Shaan” when you need me.'));
      if (q?.kind === 'yes' && c === 'yes') return await q.run();
      if ((q && c === 'no') || another(heard)) return talk(t('All right. What do you need?'));
      if (q?.kind === 'say') return await q.run((q.take && smart?.[q.take]?.toString()) || heard);
      if (q?.kind === 'when') {
        if (!smart && !q.time && !x.time) x = { ...understand(`at ${heard}`, today()), day: x.day }; // "10" alone answers "what time?"
        if (x.day || x.time) return await when('', x.day || q.day, x.time || q.time, q.run);
        if (await again()) return;
      }
      if (smart?.wish === 'chat' && smart.reply && !smart.language) return talk(smart.reply, null, speak, true);
      const other = smart ? smart.language : languageIn(heard);
      if (x.wish === 'language' || (other && !x.words.some((w) => w !== 'speak' && w !== 'talk' && !languageIn(w)))) {
        if (!other) return talk(t('Which language?'), { kind: 'say', take: 'language', run: (h) => { const l = SPOKEN.find(([y]) => y === h)?.[0] ?? languageIn(h); return l ? swap(l) : tab('Account'); } });
        return swap(other);
      }
      if (c === 'no' && !x.words.length) return leave(() => {}, t('Okay. Say “Hey Shaan” when you need me.'));
      if (c === 'how') return talk(t('I am fine, thank you! What can I book for you?'));
      if (c === 'who') return talk(t('I am the Shaan helper. I can book services, order food, and show your bookings. What do you need?'));
      if (c === 'thanks') return talk(t('You are welcome! Anything else?'));
      if ((c === 'hello' || c === 'yes') && !x.words.length) return talk(t('Hello! What do you need today?'));
      if (x.wish === 'services' && !x.words.length && !/service|సర్వీస|सर्विस/i.test(heard) && (await again())) return;
      if (x.wish === 'services' && !smart && !/service|సర్వీస|सर्विस/i.test(heard)) return talk(t(down.current ? 'AI is down now. You can still book, order and see your bookings.' : 'What would you like to book?'));
      switch (x.wish) {
        case 'home': return tab('Home');
        case 'services': return tab('Explore');
        case 'bookings': return tab('Bookings');
        case 'history': return tab('History');
        case 'account': return tab('Account');
        case 'back': return go(() => { if (nav.canGoBack()) nav.goBack(); }, t('Okay, I went back. Anything else?'));
        case 'basket': case 'checkout': { const g = pickBasket(bags); return g ? (x.wish === 'checkout' ? leave : go)(() => nav.navigate('Basket', { group: g, go: x.wish === 'checkout' })) : talk(t('Your basket is empty. What should I add?')); }
        case 'place': {
          const word = smart?.place || x.words.filter((w) => !/locat|change|place|set|లొకేషన్|మార్చు|लोकेशन|बदल/.test(w)).pop();
          const set = async (h: string): Promise<unknown> => { const [p] = await api.get<Ref[]>(`/public/locations?pageSize=5&search=${encodeURIComponent(h.trim())}`); if (!p) return talk(t('We do not work in {name} yet.', { name: h })); setPlace({ id: p.id, name: p.name }); return talk(t('Your place is now {name}. What do you need?', { name: p.name })); };
          return word ? await set(word) : talk(t('Which town or area?'), { kind: 'say', take: 'place', run: set });
        }
      }
      if (x.wish !== 'book' && x.wish !== 'show') {
        if (!user) return leave(() => nav.navigate('SignIn'), t('Please sign in first.'));
        switch (x.wish) {
          case 'help': return go(() => nav.navigate('Tickets'));
          case 'addresses': return go(() => nav.navigate('Addresses'));
          case 'notices': return go(() => nav.navigate('Notices'));
          case 'password': return leave(() => nav.navigate('Password'), t('Okay, you can change your password here.'));
          case 'details': return go(() => nav.navigate('Details'));
          case 'signout': return talk(t('Sign out of Shaan? Say yes or no.'), { kind: 'yes', run: () => leave(() => void signOut()) });
        }
        return await about(x.wish, smart?.stars ? String(smart.stars) : heard, x, smart ? smart.message : messageIn(heard));
      }
      const near = place ? `&locationId=${place.id}` : '', found = await match(x.words, (w) => api.get<Found[]>(`/public/services?pageSize=50&search=${encodeURIComponent(w)}${near}`));
      // "Restaurants" or "plumber" is a kind of work, not one service.
      const kind = !found?.sure || found.many ? kindOf(x.words, await api.get<Ref[]>('/public/categories')) : undefined;
      if (kind) return go(() => nav.navigate('Services', { categoryId: kind.id, name: kind.name }), t('Sure, here is {name}. Which one do you need?', { name: kind.name }));
      if (found?.sure && found.many) return go(() => nav.navigate('Services', { term: x.words.reduce((a, b) => (b.length > a.length ? b : a)) }), t('I found a few. Which one do you need?'));
      if (!found?.sure && !(found && !found.partly && x.words.length === 1) && (await again())) return;
      if (!found && down.current) return talk(t('AI is down now. You can still book, order and see your bookings.'));
      if (!found) return talk(t('Sorry, {name} is not listed here. What else do you need?', { name: x.words.join(' ') }));
      const s = found.s;
      // The AI may take the service from our own question. They did not ask for it again, so do not show it again.
      if (smart && shown.current === s.id && !pointsBack(heard) && !x.day && !x.time && !s.name.toLowerCase().split(/\W+/).some((w) => w.length > 2 && heard.toLowerCase().includes(w))) return talk(t('Sorry, I did not get that. Which service do you need?'));
      shown.current = s.id;
      if (found.partly) return talk(t('Sorry, {name} is not listed here. The closest is {other}. Shall I open it?', { name: x.words.join(' '), other: s.name }), { kind: 'yes', run: () => book(s, x) });
      if (!found.sure && x.wish === 'book') return talk(t('Do you mean {name}?', { name: s.name }), { kind: 'yes', run: () => book(s, x) });
      if (!found.sure) return go(() => nav.navigate('Services', { term: x.words.reduce((a, b) => (b.length > a.length ? b : a)) }));
      return x.wish === 'show' ? go(() => nav.navigate('Service', { slug: s.slug, name: s.name }), t('Sure, here is {name}. Shall I book it?', { name: s.name }), { kind: 'yes', run: () => book(s, x) }) : book(s, x);
    } catch (e) { return talk(t((e as Error).message)); }
  };
  /** Speaks another language from now on. The pages change too, when we have them in it. */
  const swap = (l: string) => { const own = LANGUAGES.some((y) => y.code === l); if (!SPOKEN.some(([y]) => y === l)) return talk(t('I cannot speak that language yet.')); if (own) setLang(l); kept.talk = own ? '' : l; phone.keep('talk', kept.talk || null); setSpeak(l); const done: Record<string, string> = { te: 'ఇప్పుడు తెలుగులో మాట్లాడదాం. మీకు ఏం కావాలి?', hi: 'अब हिंदी में बात करते हैं। आपको क्या चाहिए?', en: 'Now we speak English. What do you need?' }; return talk(done[l] ?? t('Hello! What do you need today?'), null, l, !!done[l]); };
  const next = useRef(act), tongue = useRef(voice), words = useRef(t), speaks = useRef(talk), shut = useRef(onClose), hear = useRef(listen), skip = useRef(ignore), gone = useRef((m: string) => leave(() => {}, m)); gone.current = (m) => leave(() => {}, m); shut.current = onClose; hear.current = listen; skip.current = ignore; next.current = act; tongue.current = voice; words.current = t; speaks.current = talk;
  useEffect(() => {
    const off = onVoice((v) => {
      if (!on.current) return;
      if (v.kind === 'heard' || v.kind === 'final') fails.current = 0;
      if (v.kind === 'tongue') { if (v.level >= 3) other.current = v.text.slice(0, 2).toLowerCase(); return; }
      const mine = v.kind === 'heard' || v.kind === 'final' ? beyond(v.text, live.current === 'talk' ? saying.current : echo.current) : '';
      if (live.current === 'talk') {
        if (v.kind === 'spoken') { if (last.current) { echo.current = saying.current; move('listen'); setText(last.current); } else hear.current(tongue.current.slice(0, 2)); return; } // they had just begun: let them finish
        if (v.kind === 'heard') last.current = mine;
        if (mine && interrupts(mine)) { phone.hush(); turn.current++; echo.current = saying.current; move('listen'); } // they speak: be quiet
        else return;
      }
      if (v.kind === 'spoken') return;
      else if (live.current !== 'listen') return; // the end of an earlier try
      else if (v.kind === 'level') Animated.timing(level, { toValue: v.level, duration: 90, useNativeDriver: true }).start();
      else if (v.kind === 'heard') { const x = echo.current ? mine : v.text; last.current = x; setText(x); }
      else if ((v.kind === 'final' && (echo.current ? mine : v.text)) || last.current) {
        const said = (v.kind === 'final' && (echo.current ? mine : v.text)) || last.current; last.current = '';
        const own = said.trim().split(/\s+/).length > 2 && !beyond(said, saying.current); // the end of its own sentence, still in the air
        if (own || onlyStop(said)) hear.current(tongue.current.slice(0, 2));
        else if (other.current && other.current !== tongue.current.slice(0, 2) && said.trim().split(/\s+/).length > 2) skip.current(asked.current);
        else void next.current(said);
      }
      else if (v.kind === 'final' || v.text === 'quiet') {
        // Nobody spoke: keep listening without a word, ask once, and in the end wait for "Hey Shaan" again.
        const n = ++silent.current;
        if (n >= (calm.current ? 3 : 4)) shut.current();
        else if (n === 2 && !calm.current) void speaks.current(words.current('Are you there? Tell me what you need.'), asked.current);
        else hear.current(tongue.current.slice(0, 2));
      }
      // The speech service often fails for a moment. It tries again by itself, so nobody has to press anything.
      else if (v.text !== 'language' && fails.current++ < 5) setTimeout(() => { if (on.current && live.current === 'listen') hear.current(tongue.current.slice(0, 2)); }, 350 * fails.current);
      else gone.current(words.current(v.text === 'net' ? 'Please check your internet and try again.' : v.text === 'language' ? 'Your phone cannot listen in this language. Choose English in Account, or add the language in the Google app.' : 'I cannot hear you now. Please say “Hey Shaan” again in a moment.'));
    });
    if (first) void next.current(first); else void start(true);
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    const a = AppState.addEventListener('change', (x) => { if (x === 'background') onClose(); });
    return () => { on.current = false; clearTimeout(wait.current); off(); back.remove(); a.remove(); phone.stopListening(); if (live.current === 'talk') phone.hush(); };
  }, []); // eslint-disable-line
  const [tongues, setTongues] = useState(false), blocked = state === 'denied' || state === 'never', note = state === 'think' ? 'One moment…' : state === 'listen' ? 'Listening…' : state === 'talk' ? 'Speaking…' : blocked ? 'The microphone is off' : 'Shaan';
  const line = blocked ? t('Allow the microphone, so that you can book by speaking.') : state === 'listen' && text ? text : say || text || t('One moment…');
  const life = useLife(state, level), high = 122 + i.bottom, chip: ViewStyle = { height: 30, borderRadius: R.pill, backgroundColor: 'rgba(255,255,255,0.14)', ...middle };
  // Low, so the page behind it stays in sight and can still be used.
  return <View pointerEvents="box-none" accessibilityViewIsModal={false} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, gap: 10 }}>
    {tongues && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 8 }}>{SPOKEN.filter(([l]) => smarter || ['en', 'te', 'hi'].includes(l)).map(([l, name]) => <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: l === speak }} onPress={() => { setTongues(false); phone.hush(); phone.stopListening(); void swap(l); }} style={[{ borderRadius: R.pill, backgroundColor: l === speak ? C.navy : C.white, paddingHorizontal: 14, paddingVertical: 8 }, lift]}><T s="small" w="semi" color={l === speak ? C.white : C.ink}>{name}</T></Pressable>)}</ScrollView>}
    <View pointerEvents="box-none" style={{ height: high }}>
      <Hill life={life} height={high} />
      <View pointerEvents="box-none" style={{ flex: 1, paddingTop: 12, paddingBottom: i.bottom + 8, paddingHorizontal: 18 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', height: 46 }}>
          <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'flex-start', justifyContent: 'flex-end' }}><Pressable accessibilityRole="button" accessibilityLabel={t('Language')} hitSlop={8} onPress={() => setTongues(!tongues)} style={[chip, { paddingHorizontal: 14 }]}><T s="small" w="semi" color={C.white}>{SPOKEN.find(([l]) => l === speak)?.[1] ?? 'English'}</T></Pressable></View>
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel={t(note)}><Owl state={state} level={level} life={life} /></View>
          <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'flex-end', justifyContent: 'flex-end' }}><Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={8} onPress={onClose} style={[chip, { width: 30 }]}><X size={18} color={C.white} /></Pressable></View>
        </View>
        {blocked ? <View style={[row, { flex: 1, gap: 10 }]}><T s="small" w="medium" numberOfLines={2} color={C.white} style={{ flex: 1 }}>{line}</T><Button small kind="line" onPress={() => { if (state === 'never') phone.allow('location'); else void start(); }}>{t(state === 'never' ? 'Open settings' : 'Turn on')}</Button></View>
          : <Pressable accessibilityRole="button" accessibilityLabel={t('Speak now')} disabled={state !== 'talk'} onPress={() => { phone.hush(); turn.current++; listen(); }} style={{ flex: 1, justifyContent: 'center' }}><T s={line.length > 70 ? 'small' : 'body'} w="semi" center numberOfLines={3} color={C.white}>{line}</T></Pressable>}
      </View>
    </View>
  </View>;
}
