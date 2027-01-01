// The voice button: the customer says what they want, the app answers, goes there and does it. Everything runs on the phone for free.
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { clock, dayName, inr, today } from '../lib/format';
import { LANGUAGES, useI18n, useT } from '../lib/i18n';
import { askMicrophone, kept, onVoice, phone } from '../lib/phone';
import { useConfig } from '../lib/hooks';
import { useSession } from '../lib/session';
import { chat, languageIn, match, messageIn, SPOKEN, starsIn, understand, type Meant, type Said } from '../lib/talk';
import type { Booking, BookingDetail, Card as Found, Ref } from '../lib/types';
import { go as nav } from '../shared/nav';
import { Sparkle, X } from '../ui/icons';
import { Button, IconButton, T } from '../ui/kit';
import { C, lift, R, row } from '../ui/theme';
import { bagOf, basket, inBasket, pickBasket, useBaskets } from './basket';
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

/** Pages with nothing at the bottom right that the button would cover. */
const ON = ['Tabs', 'Services', 'Service', 'Stall', 'Booking', 'Tickets', 'Addresses', 'Notices'];
const GLOW = ['#FF9F1C', '#FF6B5E', '#C65BCF', '#6C7BFF', '#16A6B6'], paint = (to: string, from: string[] = GLOW): ViewStyle => ({ experimental_backgroundImage: `linear-gradient(${to}, ${from.join(', ')})` });
export function VoiceButton({ page }: { page: string }) {
  const t = useT(), i = useSafeAreaInsets(), [open, setOpen] = useState(false), [can, setCan] = useState(false);
  useEffect(() => { phone.canListen().then(setCan, () => {}); }, []);
  if (!can) return null;
  return <>{ON.includes(page) && <Pressable accessibilityRole="button" accessibilityLabel={t('Book by speaking')} onPress={() => setOpen(true)} style={({ pressed }) => [{ position: 'absolute', right: 16, bottom: Math.max(i.bottom, 7) + 88, width: 60, height: 60, borderRadius: 30, backgroundColor: '#C65BCF', borderWidth: 3, borderColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 }, paint('135deg'), lift]}><Sparkle size={30} color={C.white} /></Pressable>}{open && <Listen onClose={() => setOpen(false)} />}</>;
}
type State = 'start' | 'talk' | 'listen' | 'think' | 'ask' | 'denied' | 'never';
const BARS = 31, STEPS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
/** The colour between the five, for one bar. */
const tint = (x: number) => { const at = x * (GLOW.length - 1), a = Math.min(GLOW.length - 2, Math.floor(at)), part = (h: string, k: number) => parseInt(h.slice(1 + k * 2, 3 + k * 2), 16); return `rgb(${[0, 1, 2].map((k) => Math.round(part(GLOW[a]!, k) + (part(GLOW[a + 1]!, k) - part(GLOW[a]!, k)) * (at - a))).join(',')})`; };
/** Spikes that move with the voice: theirs while it listens, its own while it speaks. */
function Spikes({ state, level }: { state: State; level: Animated.Value }) {
  const turn = useRef(new Animated.Value(0)).current, wave = useRef(new Animated.Value(0.1)).current;
  useEffect(() => { const a = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1300, easing: Easing.linear, useNativeDriver: true })); a.start(); return () => a.stop(); }, [turn]);
  useEffect(() => { Animated.timing(wave, { toValue: { talk: 0.6, think: 0.28, listen: 0.16 }[state as 'talk'] ?? 0.05, duration: 260, useNativeDriver: true }).start(); }, [state, wave]);
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[row, { height: 72, alignSelf: 'stretch', justifyContent: 'center', gap: 4 }]}>{Array.from({ length: BARS }, (_, n) => {
    const x = n / (BARS - 1), hill = 0.25 + 0.75 * Math.sin(Math.PI * x) ** 2, beat = (k: number) => turn.interpolate({ inputRange: STEPS, outputRange: STEPS.map((s) => hill * (0.5 + 0.5 * Math.sin(2 * Math.PI * (s * k) + n * 1.7))) });
    return <Animated.View key={n} style={{ width: 5, height: 70, borderRadius: 3, backgroundColor: tint(x), transform: [{ scaleY: Animated.add(0.05, Animated.add(Animated.multiply(wave, beat(1)), Animated.multiply(level, Animated.multiply(0.75, beat(2))))) }] }} />; })}</View>;
}
/** The assistant itself: a living ball of light that flies in from the button, breathes, and grows with the voice. */
function Orb({ state, level }: { state: State; level: Animated.Value }) {
  const { width, height } = useWindowDimensions(), size = Math.min(190, height * 0.24), come = useRef(new Animated.Value(0)).current, spin = useRef(new Animated.Value(0)).current, beat = useRef(new Animated.Value(0)).current, force = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    Animated.spring(come, { toValue: 1, speed: 7, bounciness: 9, useNativeDriver: true }).start();
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true })), b = Animated.loop(Animated.sequence([1, 0].map((toValue) => Animated.timing(beat, { toValue, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }))));
    a.start(); b.start(); return () => { a.stop(); b.stop(); };
  }, [come, spin, beat]);
  useEffect(() => { Animated.timing(force, { toValue: { talk: 1, think: 0.55, listen: 0.3 }[state as 'talk'] ?? 0.15, duration: 300, useNativeDriver: true }).start(); }, [state, force]);
  const life = Animated.add(Animated.multiply(force, beat), level), swell = (by: number) => Animated.add(1, Animated.multiply(life, by)), turn = (n: number) => spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 * n}deg`] }), ball = (part: number): ViewStyle => ({ position: 'absolute', width: size * part, height: size * part, borderRadius: size });
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size * 1.6, height: size * 1.6, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', transform: [{ translateX: come.interpolate({ inputRange: [0, 1], outputRange: [width / 2 - 46, 0] }) }, { translateY: come.interpolate({ inputRange: [0, 1], outputRange: [height * 0.5, 0] }) }, { scale: come.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
    {[[1.5, 0.1, 0.16, '#C65BCF'], [1.26, 0.16, 0.12, '#6C7BFF']].map(([part, opacity, by, color]) => <Animated.View key={String(part)} style={[ball(part as number), { opacity: opacity as number, backgroundColor: color as string, transform: [{ scale: swell(by as number) }] }]} />)}
    <Animated.View style={{ width: size, height: size, transform: [{ scale: swell(0.1) }] }}><View style={[ball(1), { overflow: 'hidden', backgroundColor: '#C65BCF' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, paint('135deg'), { transform: [{ rotate: turn(1) }, { scale: 1.45 }] }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: turn(-2) }] }]}><View style={[ball(0.8), { left: -size * 0.16, top: size * 0.3, backgroundColor: '#6C7BFF', opacity: 0.5 }]} /><View style={[ball(0.62), { right: -size * 0.1, top: -size * 0.08, backgroundColor: '#FFD08A', opacity: 0.55 }]} /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: turn(3) }] }]}><View style={[ball(0.5), { left: size * 0.4, top: size * 0.46, backgroundColor: '#7FE3EC', opacity: 0.5 }]} /></Animated.View>
      <View style={[ball(0.42), { left: size * 0.16, top: size * 0.1, backgroundColor: '#FFFFFF', opacity: 0.28 }]} />
    </View></Animated.View>
  </Animated.View>;
}
type Ask = { kind: 'yes'; run: () => unknown } | { kind: 'when'; day: string; time: string; run: (day: string, time: string) => unknown } | { kind: 'say'; /** What to take from the answer, when the AI read it. */ take?: 'stars' | 'place' | 'language'; run: (heard: string) => unknown };
function Listen({ onClose }: { onClose: () => void }) {
  const { t, lang, setLang } = useI18n(), { user, signOut } = useSession(), { place, setPlace } = usePlace(), bags = useBaskets(), i = useSafeAreaInsets(), smarter = !!useConfig()?.assistant;
  const [state, show] = useState<State>('start'), [text, setText] = useState(''), [say, setSay] = useState(''), level = useRef(new Animated.Value(0)).current, on = useRef(true), last = useRef('');
  // They may speak another language than the one the pages are in.
  const [speak, setSpeak] = useState(() => (kept.talk && SPOKEN.some(([l]) => l === kept.talk) ? kept.talk : lang)), voice = `${speak}-IN`, question = useRef('');
  const translated = async (m: string, l: string) => (l === lang ? m : (await api.post<{ text: string }>('/public/assistant/say', { text: m, lang: l }).catch(() => null))?.text ?? m);
  /** Asks the free AI what was meant. Null when there is none, or it is used up. */
  const think = (heard: string) => api.post<Meant>('/public/assistant', { said: heard.slice(0, 300), lang: speak, asked: asked.current ? question.current : '' }).catch(() => null);
  /** The question that waits for an answer. */
  const asked = useRef<Ask | null>(null), silent = useRef(0), live = useRef<State>('start');
  /** At once, because the phone may answer before the next drawing. */
  const move = (x: State) => { live.current = x; show(x); if (x !== 'listen') Animated.timing(level, { toValue: 0, duration: 200, useNativeDriver: true }).start(); };
  const start = async (hello = false) => {
    setText(''); setSay(''); last.current = '';
    const r = await askMicrophone().catch(() => 'no' as const);
    if (!on.current) return;
    if (r !== 'yes') { move(r === 'never' ? 'never' : 'denied'); return; }
    if (hello) talk(t('Hello! What do you need today?')); else { move('listen'); phone.listen(voice); }
  };
  /** Says it, then listens for the answer. */
  const talk = async (m: string, next: Ask | null = null, l = speak, done = false) => { asked.current = next; question.current = m; const w = done ? m : await translated(m, l); if (on.current) { setSay(w); move('talk'); phone.say(w, `${l}-IN`); } };
  const leave = (run: () => void, words?: string) => { if (on.current) { if (words) void translated(words, speak).then((w) => phone.say(w, voice)); onClose(); run(); } };
  const tab = (screen: string) => leave(() => nav.navigate('Tabs', { screen }));
  const whenIs = (b: Booking) => `${dayName(b.scheduledDate, t)}, ${clock(b.startTime)}`;
  /** Asks for the day and the time, whichever is missing. */
  const when = (name: string, day: string, time: string, run: (day: string, time: string) => unknown) => (day && time ? run(day, time) : talk(t(day ? 'What time should we come?' : time ? 'Which day should we come?' : 'For {name}, which day and time?', { name }), { kind: 'when', day, time, run }));
  const book = (s: Found, x: Said) => {
    if (s.inStock === false || !s.onlineBooking) return leave(() => nav.navigate('Service', { slug: s.slug, name: s.name }));
    if (inBasket(s)) {
      const g = bagOf(s), p = s.pricing, step = p.step ?? 1, min = p.minQuantity ?? step, n = Math.min(p.maxQuantity ?? 100, Math.max(min, Math.round((x.quantity ?? min) / step) * step)), empty = !bags[g]?.list.length;
      return leave(() => { basket.put(g, { id: s.id, slug: s.slug, quantity: Number(n.toFixed(3)), amount: p.amount ?? 0, answers: {} }, s.stallName ?? s.categoryName); nav.navigate('Basket', { group: g, go: empty }); });
    }
    if (!user) return leave(() => { nav.navigate('Book', { slug: s.slug, day: x.day, time: x.time }); nav.navigate('SignIn'); });
    return when(s.name, x.day, x.time, (day, time) => leave(() => nav.navigate('Book', { slug: s.slug, day, time, go: true })));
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
      const open = (words?: string) => leave(() => nav.navigate('Booking', { id: b.id }), words);
      if (wish === 'pay') return leave(() => nav.navigate('Pay', { id: b.id }));
      if (wish === 'call') return leave(() => void Linking.openURL(`tel:${b.provider!.phone}`).catch(() => {}));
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
    const q = asked.current;
    if (!smart && !['en', 'te', 'hi'].includes(speak)) smart = await think(heard);
    const c = smart ? smart.answer : chat(heard); let x: Said = smart ? { ...smart, wish: smart.wish === 'chat' ? 'services' : smart.wish } : understand(heard, today());
    /** The phone was not sure, so the AI has a look. */
    const again = async () => { if (smart) return false; const m = await think(heard); if (!m || !on.current) return false; asked.current = q; await act(heard, m); return true; };
    asked.current = null;
    try {
      if (c === 'bye') return leave(() => {}, t('Okay. Tap the mic when you need me.'));
      if (q?.kind === 'yes' && c === 'yes') return await q.run();
      if (q && c === 'no') return talk(t('All right. What do you need?'));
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
      if (c === 'no' && !x.words.length) return leave(() => {}, t('Okay. Tap the mic when you need me.'));
      if (c === 'how') return talk(t('I am fine, thank you! What can I book for you?'));
      if (c === 'who') return talk(t('I am the Shaan helper. I can book services, order food, and show your bookings. What do you need?'));
      if (c === 'thanks') return talk(t('You are welcome! Anything else?'));
      if ((c === 'hello' || c === 'yes') && !x.words.length) return talk(t('Hello! What do you need today?'));
      if (x.wish === 'services' && !x.words.length && !/service|సర్వీస|सर्विस/i.test(heard) && (await again())) return;
      if (x.wish === 'services' && !smart && !/service|సర్వీస|सर्विस/i.test(heard)) return talk(t('What would you like to book?'));
      switch (x.wish) {
        case 'home': return tab('Home');
        case 'services': return tab('Explore');
        case 'bookings': return tab('Bookings');
        case 'history': return tab('History');
        case 'account': return tab('Account');
        case 'back': return leave(() => { if (nav.canGoBack()) nav.goBack(); });
        case 'basket': case 'checkout': { const g = pickBasket(bags); return g ? leave(() => nav.navigate('Basket', { group: g, go: x.wish === 'checkout' })) : talk(t('Your basket is empty. What should I add?')); }
        case 'place': {
          const word = smart?.place || x.words.filter((w) => !/locat|change|place|set|లొకేషన్|మార్చు|लोकेशन|बदल/.test(w)).pop();
          const set = async (h: string): Promise<unknown> => { const [p] = await api.get<Ref[]>(`/public/locations?pageSize=5&search=${encodeURIComponent(h.trim())}`); if (!p) return talk(t('We do not work in {name} yet.', { name: h })); setPlace({ id: p.id, name: p.name }); return talk(t('Your place is now {name}. What do you need?', { name: p.name })); };
          return word ? await set(word) : talk(t('Which town or area?'), { kind: 'say', take: 'place', run: set });
        }
      }
      if (x.wish !== 'book' && x.wish !== 'show') {
        if (!user) return leave(() => nav.navigate('SignIn'), t('Please sign in first.'));
        switch (x.wish) {
          case 'help': return leave(() => nav.navigate('Tickets'));
          case 'addresses': return leave(() => nav.navigate('Addresses'));
          case 'notices': return leave(() => nav.navigate('Notices'));
          case 'password': return leave(() => nav.navigate('Password'));
          case 'details': return leave(() => nav.navigate('Details'));
          case 'signout': return talk(t('Sign out of Shaan? Say yes or no.'), { kind: 'yes', run: () => leave(() => void signOut()) });
        }
        return await about(x.wish, smart?.stars ? String(smart.stars) : heard, x, smart ? smart.message : messageIn(heard));
      }
      const near = place ? `&locationId=${place.id}` : '', found = await match(x.words, (w) => api.get<Found[]>(`/public/services?pageSize=50&search=${encodeURIComponent(w)}${near}`));
      if (!found?.sure && (await again())) return;
      if (!found) return talk(t('We could not find “{name}” here. Please say it another way.', { name: x.words.join(' ') }));
      const s = found.s;
      if (!found.sure && x.wish === 'book') return talk(t('Do you mean {name}?', { name: s.name }), { kind: 'yes', run: () => book(s, x) });
      if (!found.sure) return leave(() => nav.navigate('Services', { term: x.words.reduce((a, b) => (b.length > a.length ? b : a)) }));
      return x.wish === 'show' ? leave(() => nav.navigate('Service', { slug: s.slug, name: s.name })) : book(s, x);
    } catch (e) { return talk(t((e as Error).message)); }
  };
  /** Speaks another language from now on. The pages change too, when we have them in it. */
  const swap = (l: string) => { const own = LANGUAGES.some((y) => y.code === l); if (!SPOKEN.some(([y]) => y === l)) return talk(t('I cannot speak that language yet.')); if (own) setLang(l); kept.talk = own ? '' : l; phone.keep('talk', kept.talk || null); setSpeak(l); const done: Record<string, string> = { te: 'ఇప్పుడు తెలుగులో మాట్లాడదాం. మీకు ఏం కావాలి?', hi: 'अब हिंदी में बात करते हैं। आपको क्या चाहिए?', en: 'Now we speak English. What do you need?' }; return talk(done[l] ?? t('Hello! What do you need today?'), null, l, !!done[l]); };
  const next = useRef(act), tongue = useRef(voice), words = useRef(t), speaks = useRef(talk); next.current = act; tongue.current = voice; words.current = t; speaks.current = talk;
  useEffect(() => {
    const off = onVoice((v) => {
      if (!on.current) return;
      if (v.kind === 'spoken') { if (live.current === 'talk') { setText(''); last.current = ''; move('listen'); phone.listen(tongue.current); } }
      else if (live.current !== 'listen') return; // the end of an earlier try
      else if (v.kind === 'level') Animated.timing(level, { toValue: v.level, duration: 90, useNativeDriver: true }).start();
      else if (v.kind === 'heard') { last.current = v.text; setText(v.text); }
      else if ((v.kind === 'final' && v.text) || last.current) { const said = v.kind === 'final' && v.text ? v.text : last.current; last.current = ''; void next.current(said); }
      else if ((v.kind === 'final' || v.text === 'quiet') && !silent.current++) void speaks.current(words.current('Are you there? Tell me what you need.'), asked.current);
      else { setSay(words.current(v.text === 'net' ? 'Please check your internet and try again.' : v.text === 'language' ? 'Your phone cannot listen in this language. Choose English in Account, or add the language in the Google app.' : v.text === 'quiet' || v.kind === 'final' ? 'We did not hear anything.' : 'The microphone did not work. Please try again.')); move('ask'); }
    });
    void start(true);
    const a = AppState.addEventListener('change', (x) => { if (x === 'background') onClose(); });
    return () => { on.current = false; off(); a.remove(); phone.stopListening(); if (live.current === 'talk') phone.hush(); };
  }, []); // eslint-disable-line
  const blocked = state === 'denied' || state === 'never', note = state === 'think' ? 'One moment…' : state === 'listen' ? 'Listening…' : state === 'talk' ? 'Speaking…' : blocked ? 'The microphone is off' : state === 'ask' ? 'Please try again' : 'Book by speaking';
  return <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}><View accessibilityViewIsModal style={[{ flex: 1, backgroundColor: '#FBF6FC', paddingTop: i.top + 8, paddingBottom: i.bottom + 16 }, paint('180deg', ['#F1E6FA', '#FFF4EA', '#F0FAFB'])]}>
    <View style={[row, { paddingHorizontal: 16, gap: 10 }]}><View style={{ width: 42 }} /><T w="semi" center color={C.soft} accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1 }}>{t(note)}</T><IconButton icon={X} label={t('Close')} size={42} bg={C.white} onPress={onClose} /></View>
    <View style={{ flex: 1, justifyContent: 'center', gap: 10 }}>
      <Orb state={state} level={level} />
      {blocked ? <T center color={C.soft} style={{ paddingHorizontal: 32 }}>{t('Allow the microphone, so that you can book by speaking. It listens only while this is open.')}</T> : <>
        <Spikes state={state} level={level} />
        <View style={{ minHeight: 96, paddingHorizontal: 28, gap: 8 }}>{!!say && <T s="big" w="semi" center color={C.navy}>{say}</T>}{!!text && <T center color={C.soft}>{`“${text}”`}</T>}</View></>}
    </View>
    <View style={{ gap: 14, paddingHorizontal: 20 }}>
      {!blocked && !text && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>{['Book sofa cleaning tomorrow at 10', 'Order 1 kg chicken', 'Where is my order?', 'Cancel my booking', 'What is my code?'].map((x) => <Pressable key={x} accessibilityRole="button" onPress={() => { phone.hush(); phone.stopListening(); void act(t(x)); }} style={{ backgroundColor: C.white, borderRadius: R.pill, borderWidth: 1, borderColor: '#E6D6EE', paddingHorizontal: 14, paddingVertical: 9 }}><T s="small" w="medium">{t(x)}</T></Pressable>)}</ScrollView>}
      {!blocked && <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>{SPOKEN.filter(([l]) => smarter || ['en', 'te', 'hi'].includes(l)).map(([l, name]) => <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: l === speak }} onPress={() => { phone.hush(); phone.stopListening(); void swap(l); }} style={{ borderRadius: R.pill, borderWidth: 1, borderColor: l === speak ? C.navy : C.line, backgroundColor: l === speak ? C.navy : C.white, paddingHorizontal: 12, paddingVertical: 6 }}><T s="small" w="semi" color={l === speak ? C.white : C.ink}>{name}</T></Pressable>)}</ScrollView>}
      {state === 'never' ? <Button onPress={() => phone.allow('location')}>{t('Open settings')}</Button> : (state === 'ask' || state === 'denied') && <Button onPress={() => void start()}>{t('Speak again')}</Button>}
    </View>
  </View></Modal>;
}
