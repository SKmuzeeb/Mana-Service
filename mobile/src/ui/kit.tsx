import { useIsFocused, useNavigation } from '@react-navigation/native';
import { isValidElement, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Dimensions, Easing, Image, Keyboard, KeyboardAvoidingView, Modal, PanResponder, Pressable, RefreshControl, ScrollView, StatusBar, Text, TextInput, useWindowDimensions, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pic } from '../lib/api';
import { label } from '../lib/format';
import { spoken, useI18n, useT } from '../lib/i18n';
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleAlert, CircleCheck, Clock, Eye, EyeOff, Search, Star, StarFull, WifiOff, X, type Icon } from './icons';
import { CATEGORY_PICTURES } from './category-icons';
import { pictureFor } from './pictures';
import { C, font, R, row, shadow, SIZE } from './theme';
import { Appear, calm, Tap, useGlide, useLeaving } from './motion';

/** Every word in the apps goes through here, so that one kind of text looks the same on every page. Large text of the phone is followed up to a limit, lower on narrow phones, so that no word breaks in the middle. `fit` keeps short texts and amounts on one line, a little smaller if they must be. */
export function T({ s = 'body', w, color = C.ink, center, fit, style, ...p }: TextProps & { fit?: boolean; s?: keyof typeof SIZE; /** For names and prices in smaller text. Headings have their own weight. */ w?: 'semi' | 'regular'; color?: string; center?: boolean }) {
  const { lang } = useI18n(), [fontSize, lineHeight, own] = SIZE[s];
  return <Text maxFontSizeMultiplier={Dimensions.get('window').width < 350 ? 1.1 : 1.25} {...(fit && { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.68 })} {...p} style={[{ fontSize, lineHeight: lang === 'en' ? lineHeight : Math.round(lineHeight * 1.18), color, letterSpacing: lang !== 'en' ? 0 : fontSize * (fontSize >= 20 ? -0.02 : -0.01) }, center && { textAlign: 'center' }, font(own === 'regular' ? w ?? own : own, lang), style]} />;
}
/** The hairline that goes around every white box. */
export const edge: ViewStyle = { borderWidth: 1, borderColor: C.line };

type Kind = 'book' | 'main' | 'soft' | 'line' | 'bad' | 'gold' | 'plain';
const LOOK: Record<Kind, [string, string, string?]> = { /** The one step that matters most. */ book: [C.mango, C.mangoInk], main: [C.sage, C.white], soft: [C.sand, C.goldInk, '#F2DFBF'], line: [C.white, C.sage, C.line], bad: [C.white, C.bad, C.badLine], gold: [C.gold, C.goldInk], plain: ['transparent', C.soft] };
/** `next` adds the arrow of a step that leads on. */
export function Button({ children, onPress, kind = 'main', icon: I, busy, disabled, small, next, style, lead }: { children: string; onPress: () => void; kind?: Kind; icon?: Icon; lead?: ReactNode; busy?: boolean; disabled?: boolean; small?: boolean; next?: boolean; style?: StyleProp<ViewStyle> }) {
  const [bg, fg, line] = LOOK[kind], off = disabled || busy;
  return <Tap accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress} android_ripple={{ color: kind === 'main' ? 'rgba(255,255,255,0.14)' : 'rgba(20,60,42,0.07)' }}
    style={[row, { minHeight: small ? 44 : 50, justifyContent: 'center', gap: 8, paddingHorizontal: small ? 14 : 20, paddingVertical: 8, borderRadius: small ? R.s : R.m, backgroundColor: bg, borderWidth: line ? 1 : 0, borderColor: line, overflow: 'hidden', opacity: disabled && !busy ? 0.45 : 1 }, style]}>
    {busy ? <ActivityIndicator color={fg} /> : lead ?? (I && <I size={small ? 18 : 20} color={fg} />)}<T s={small ? 'small' : 'body'} w="semi" color={fg} center style={{ flexShrink: 1 }}>{children}</T>{next && !busy && <ArrowRight size={18} color={fg} />}
  </Tap>;
}
export const IconButton = ({ icon: I, label: name, onPress, color = C.ink, bg = C.low, dot, size = 44, disabled }: { icon: Icon; label: string; onPress: () => void; color?: string; bg?: string; dot?: boolean; size?: number; disabled?: boolean }) =>
  <Tap accessibilityRole="button" accessibilityLabel={name} hitSlop={6} disabled={disabled} onPress={onPress} style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }]}><I size={Math.round(size * 0.48)} color={color} />{dot && <View style={{ position: 'absolute', top: size * 0.22, right: size * 0.22, width: 10, height: 10, borderRadius: 5, backgroundColor: C.mango, borderWidth: 2, borderColor: C.white }} />}</Tap>;
/** An icon in a soft circle, as in lists. */
export const Dot = ({ icon: I, tone = 'blue', size = 40 }: { icon: Icon; tone?: Tone; size?: number }) => <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: TONE[tone][0], alignItems: 'center', justifyContent: 'center' }}><I size={size / 2} color={TONE[tone][1]} /></View>;

export const Card = ({ children, style, onPress, onPressIn, label: name }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; onPressIn?: () => void; label?: string }) => {
  const look = [{ backgroundColor: C.white, borderRadius: R.l, padding: 16 }, edge, shadow, style];
  return onPress ? <Tap accessibilityRole="button" accessibilityLabel={name} onPress={onPress} onPressIn={onPressIn} depth={0.98} style={look}>{children}</Tap> : <View style={look}>{children}</View>;
};
export const Heading = ({ children, action, onPress }: { children: string; action?: string; onPress?: () => void }) => <View style={[row, { justifyContent: 'space-between', gap: 12, marginBottom: 8 }]}><T s="title" accessibilityRole="header" style={{ flex: 1 }}>{children}</T>{action && <Tap accessibilityRole="button" hitSlop={12} onPress={onPress} ><T s="small" w="semi" color={C.sage}>{action}</T></Tap>}</View>;
export const H = ({ children }: { children: string }) => <T s="title" accessibilityRole="header">{children}</T>;

const TONE = { blue: [C.tint, C.tintInk], amber: [C.sand, C.goldInk], red: [C.badSoft, C.badInk], gray: [C.mid, C.soft] } as const;
export type Tone = keyof typeof TONE;
export const Badge = ({ tone, children }: { tone: Tone; children: string }) => <View style={{ alignSelf: 'flex-start', backgroundColor: TONE[tone][0], borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4 }}><T s="tiny" w="semi" color={TONE[tone][1]}>{children}</T></View>;
/** One meaning per colour, everywhere: green is approved or done, orange waits, blue is going on or can be chosen, red was stopped. */
const MARK = { green: ['#E4F3E6', '#17602A', '#1F8A3B'], orange: ['#FDEFDA', '#8A4B08', '#D9820F'], blue: ['#E6EEFB', '#1B55AE', '#2468D2'], red: [C.badSoft, C.badInk, C.bad], gray: [C.mid, C.soft, '#8C8980'] } as const;
export type MarkTone = keyof typeof MARK;
export const markInk = (tone: MarkTone) => MARK[tone][1];
export const Mark = ({ tone, children }: { tone: MarkTone; children: string }) => <View style={[row, { alignSelf: 'flex-start', gap: 6, backgroundColor: MARK[tone][0], borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 5 }]}>{tone === 'orange' ? <Clock size={14} color={MARK.orange[2]} /> : <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MARK[tone][2] }} />}<T s="tiny" w="semi" color={MARK[tone][1]} numberOfLines={1} style={{ flexShrink: 1 }}>{children}</T></View>;
const STATUS: Record<string, [MarkTone, string?]> = { requested: ['orange', 'Request sent'], pending_confirmation: ['orange', 'Request sent'], confirmed: ['blue'], provider_assigned: ['blue', 'Accepted'], in_progress: ['blue', 'Work under way'], completed: ['green', 'Finished'], cancelled: ['red'], rejected: ['red'], paid: ['green'], partially_paid: ['orange'], unpaid: ['orange'], refunded: ['gray'], pending: ['orange', 'Waiting for approval'], approved: ['green'], open: ['orange'], looking: ['blue', 'We are on it'], resolved: ['green'] };
/** States in the words of someone outside our office. */
export const Status = ({ value, delivery }: { value: string; delivery?: boolean }) => { const t = spoken(useT(), 'customer', delivery), [tone, text] = STATUS[value] ?? ['gray']; return <Mark tone={tone}>{t(text ?? label(value))}</Mark>; };

export const Stars = ({ value, size = 16, onChange }: { value: number; size?: number; onChange?: (n: number) => void }) => { const t = useT(); return <View style={[row, { gap: onChange ? 10 : 2 }]}>{[1, 2, 3, 4, 5].map((n) => { const S = n <= value ? StarFull : Star, s = <S size={size} color={n <= value ? C.star : C.strong} />; return onChange ? <Tap key={n} accessibilityRole="button" accessibilityLabel={t('{n} out of 5', { n })} accessibilityState={{ selected: n === value }} hitSlop={6} onPress={() => onChange(n)}>{s}</Tap> : <View key={n}>{s}</View>; })}</View>; };
export const Rating = ({ value, count, light }: { value: number; count?: number; light?: boolean }) => <View style={[row, { gap: 4 }]}><StarFull size={16} color={light ? C.gold : C.star} /><T s="small" w="semi" color={light ? C.white : C.ink}>{Number(value).toFixed(1)}{count != null ? ` (${count})` : ''}</T></View>;

/** A photo that appears softly. Without one of its own, it shows our photo of that kind of work. */
export function Photo({ src, icon, style, round = R.m }: { src?: string | null; icon?: string | null; style?: StyleProp<ViewStyle>; round?: number }) {
  const uri = pic(src), [bad, setBad] = useState(false), source = uri && !bad ? { uri } : pictureFor(icon);
  if (!source) return <View style={[{ backgroundColor: C.sand, borderRadius: round, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}><Image source={CATEGORY_PICTURES[icon ?? ''] ?? CATEGORY_PICTURES.wrench!} fadeDuration={0} resizeMode="cover" style={{ width: '100%', height: '100%' }} /></View>;
  return <View style={[{ backgroundColor: C.mid, borderRadius: round, overflow: 'hidden' }, style]}><Image source={source} onError={() => setBad(true)} fadeDuration={180} resizeMode="cover" resizeMethod="resize" style={{ width: '100%', height: '100%' }} /></View>;
}
const letters = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((x) => x.charAt(0).toUpperCase()).join('');
export const Avatar = ({ name, src, size = 56 }: { name: string; src?: string | null; size?: number }) => { const uri = pic(src); return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.sand, borderWidth: 2, borderColor: C.gold, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> : <T w="semi" color={C.goldInk} style={{ fontSize: size * 0.36, lineHeight: size * 0.5 }}>{letters(name)}</T>}</View>; };

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const at = useRef(new Animated.Value(0.5)).current;
  useEffect(() => { const a = Animated.loop(Animated.sequence([Animated.timing(at, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(at, { toValue: 0.5, duration: 700, useNativeDriver: true })])); a.start(); return () => a.stop(); }, [at]);
  return <Animated.View style={[{ backgroundColor: '#EAE6DF', borderRadius: R.s, height: 20, opacity: at }, style]} />;
}
export const Loading = ({ rows = 3, height = 104 }: { rows?: number; height?: number }) => <View style={{ gap: 12 }}>{Array.from({ length: rows }, (_, i) => <Skeleton key={i} style={{ height, borderRadius: R.l }} />)}</View>;
/** A picture under an arch in the light of our lamp, for empty pages. */
export const Scene = ({ icon: I, size = 120 }: { icon: Icon; size?: number }) => <View style={{ width: size * 1.3, height: size, borderTopLeftRadius: size * 0.62, borderTopRightRadius: size * 0.62, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, overflow: 'hidden', backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center' }}>{I.pic ? <Image source={I.pic} fadeDuration={0} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : <I size={size * 0.4} color={C.goldInk} />}<View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(255,205,120,0.42), rgba(255,205,120,0) 60%)' }} /></View>;
export const Empty = ({ icon: I, title, children, action, onPress }: { icon: Icon; title: string; children?: string; action?: string; onPress?: () => void }) => <View style={{ alignItems: 'center', paddingVertical: 44, paddingHorizontal: 24 }}><Scene icon={I} size={150} /><T s="title" center style={{ marginTop: 16 }}>{title}</T>{children && <T color={C.soft} center style={{ marginTop: 6 }}>{children}</T>}{action && onPress && <Button onPress={onPress} style={{ marginTop: 20, paddingHorizontal: 28 }}>{action}</Button>}</View>;
export const Failed = ({ error, retry }: { error: unknown; retry: () => unknown }) => { const t = useT(); return <Empty icon={WifiOff} title={t('Could not load this')} action={t('Try again')} onPress={() => void retry()}>{t((error as Error).message)}</Empty>; };

export function Notice({ tone = 'blue', icon: I, title, children }: { tone?: Tone; icon?: Icon; title?: string; children?: ReactNode }) {
  const [bg, fg] = TONE[tone];
  return <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, backgroundColor: tone === 'amber' ? C.sandLight : bg, borderRadius: R.m, borderWidth: 1, borderColor: { blue: C.line, amber: '#F2DFBF', red: C.badLine, gray: C.line }[tone], padding: 14 }}>{I && <I size={24} color={tone === 'red' ? C.bad : fg} />}<View style={{ flex: 1, gap: 2 }}>{title && <T s="lead" color={fg}>{title}</T>}{typeof children === 'string' ? <T color={fg}>{children}</T> : children}</View></View>;
}
export const Info = ({ name, children, strong, bronze }: { name: string; children: ReactNode; strong?: boolean; bronze?: boolean }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 20, paddingVertical: 4 }}><T s={strong ? 'lead' : 'body'} w={strong ? 'semi' : 'regular'} color={strong ? C.sage : bronze ? C.bronze : C.soft} style={{ flexShrink: 1 }}>{name}</T>{typeof children === 'string' ? <T s={strong ? 'lead' : 'body'} w={strong ? 'semi' : 'regular'} color={strong ? C.sage : bronze ? C.bronze : C.ink} style={children.length <= 12 ? { flexShrink: 0, marginLeft: 'auto', textAlign: 'right' } : { flex: 1, textAlign: 'right' }}>{children}</T> : children}</View>;
export const Line = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[{ height: 1, backgroundColor: C.line, marginVertical: 8 }, style]} />;

/* ---------- fields ---------- */
export const Field = ({ name, error, hint, need, children }: { name?: string; error?: string; hint?: string; need?: boolean; children: ReactNode }) => { const t = useT(); return <View style={{ gap: 5 }}>{name && <T s="small" w="semi">{t(name)}{need && <T s="small" w="semi" color={C.bronze}> *</T>}</T>}{children}{error ? <T s="small" color={C.bad} accessibilityLiveRegion="polite">{t(error)}</T> : hint ? <T s="small" color={C.soft}>{t(hint)}</T> : null}</View>; };
const box = (on: boolean, bad?: boolean): ViewStyle => ({ ...row, minHeight: 48, borderRadius: R.s, borderWidth: on || bad ? 1.5 : 1, borderColor: bad ? C.bad : on ? C.sage : C.line, backgroundColor: on ? C.white : C.field, paddingHorizontal: 16, gap: 10 });
export function Input({ name, error, hint, need, icon: I, before, secret, lines, plain, round, style, ...p }: Omit<TextInputProps, 'style'> & { name?: string; error?: string; hint?: string; need?: boolean; icon?: Icon; before?: string; secret?: boolean; lines?: number; /** The white search box of a header. */ plain?: boolean; round?: boolean; style?: TextStyle }) {
  const { t, lang } = useI18n(), [on, setOn] = useState(false), [hide, setHide] = useState(!!secret);
  return <Field name={name} error={error} hint={hint} need={need}><View style={[box(on, !!error), plain && { backgroundColor: C.white, borderWidth: 0, borderRadius: round ? R.pill : R.m }, /* A search box is the first thing people look for. */ I === Search && { backgroundColor: C.white, borderWidth: 2, borderColor: C.sage, borderRadius: R.pill, minHeight: 54, paddingLeft: 18, paddingRight: 5 }, !!lines && { alignItems: 'flex-start', paddingVertical: 4 }]}>{I && I !== Search && <I size={20} color={C.sage} />}{before && <T color={C.soft}>{before}</T>}
    <TextInput accessibilityLabel={name ? t(name) : p.placeholder} placeholderTextColor={I === Search ? C.soft : C.faint} cursorColor={C.sage} selectionColor="#BFDECB" maxFontSizeMultiplier={1.4} multiline={!!lines} secureTextEntry={hide} {...p} onFocus={(e) => { setOn(true); p.onFocus?.(e); }} onBlur={(e) => { setOn(false); p.onBlur?.(e); }}
      style={[{ flex: 1, fontSize: SIZE.body[0], color: C.ink, paddingVertical: 8, paddingHorizontal: 0, backgroundColor: 'transparent' }, !!lines && { minHeight: lines * 24, textAlignVertical: 'top' }, font('regular', lang), style]} />
    {I === Search && <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.mango, alignItems: 'center', justifyContent: 'center' }}><Search size={21} color={C.mangoInk} /></View>}
    {secret && <Tap accessibilityRole="button" accessibilityLabel={t(hide ? 'Show password' : 'Hide password')} hitSlop={12} onPress={() => setHide(!hide)}>{hide ? <Eye size={20} color={C.soft} /> : <EyeOff size={20} color={C.soft} />}</Tap>}</View></Field>;
}
export const Pick = ({ name, error, hint, need, value, placeholder, onPress }: { name?: string; error?: string; hint?: string; need?: boolean; value?: string | null; placeholder: string; onPress: () => void }) => { const t = useT(); return <Field name={name} error={error} hint={hint} need={need}><Tap accessibilityRole="button" accessibilityLabel={`${name ? t(name) : ''} ${value ?? placeholder}`} onPress={onPress} style={[box(false, !!error)]}><T color={value ? C.ink : C.faint} style={{ flex: 1 }}>{value ?? placeholder}</T><ChevronDown size={22} color={C.soft} /></Tap></Field>; };
export const Tick = ({ on, onPress, children, hint, right }: { on: boolean; onPress: () => void; children: string; hint?: string; right?: ReactNode }) => <Tap accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} style={[row, { gap: 12, minHeight: 46, paddingVertical: 7 }]}><View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: on ? 0 : 1.5, borderColor: C.strong, backgroundColor: on ? C.sage : C.white, alignItems: 'center', justifyContent: 'center' }}>{on && <Check size={18} color={C.white} />}</View><View style={{ flex: 1 }}><T>{children}</T>{hint && <T s="small" color={C.faint}>{hint}</T>}</View>{right}</Tap>;
export const Chip = ({ on, onPress, children, icon: I, disabled, sub }: { on?: boolean; onPress: () => void; children: string; icon?: Icon; disabled?: boolean; /** The smaller chips of a second row. */ sub?: boolean }) => <Tap accessibilityRole="button" accessibilityState={{ selected: !!on, disabled: !!disabled }} disabled={disabled} hitSlop={4} onPress={onPress} style={[row, { gap: 6, minHeight: sub ? 32 : 36, paddingHorizontal: sub ? 12 : 15, borderRadius: R.pill, backgroundColor: on ? (sub ? C.sand : C.tint) : C.white, borderWidth: 1, borderColor: on ? (sub ? C.sand : C.sage) : C.line, opacity: disabled ? 0.4 : 1 }]}>{I && <I size={16} color={C.sage} />}<T s={sub ? 'tiny' : 'small'} w="semi" color={on ? (sub ? C.goldInk : C.sage) : sub ? C.soft : C.ink}>{children}</T></Tap>;
/** One of a few boxes of the same width, such as start times. */
export const Slot = ({ on, onPress, children, icon: I, high = 42 }: { on?: boolean; onPress: () => void; children: string; icon?: Icon; high?: number }) => <Tap accessibilityRole="radio" accessibilityState={{ checked: !!on }} onPress={onPress} style={[row, { flex: 1, minHeight: high, justifyContent: 'center', gap: 5, borderRadius: high > 42 ? R.s : 10, borderWidth: 1, borderColor: on ? C.sage : C.line, backgroundColor: on ? C.sage : high > 42 ? C.white : C.low, paddingHorizontal: 6 }]}>{I && <I size={18} color={on ? C.white : C.ink} />}<T s={high > 42 ? 'small' : 'tiny'} w="semi" color={on ? C.white : C.ink}>{children}</T></Tap>;
/** Quiet on purpose: the page below it matters more. */
export const Segments = <V extends string>({ value, onChange, items }: { value: V; onChange: (v: V) => void; items: { value: V; label: string }[] }) => <View style={[row, edge, { backgroundColor: C.mid, borderRadius: R.l, padding: 4 }]}>{items.map((i) => <Segment key={i.value} on={i.value === value} onPress={() => onChange(i.value)}>{i.label}</Segment>)}</View>;
function Segment({ on, onPress, children }: { on: boolean; onPress: () => void; children: string }) {
  const at = useGlide(on);
  return <Tap accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress} style={{ flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: R.m, backgroundColor: C.white, boxShadow: '0px 1px 4px rgba(20, 60, 42, 0.16)', opacity: at, transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }} /><T w="semi" center color={on ? C.sage : C.soft}>{children}</T></Tap>;
}

/* ---------- screens ---------- */
/** A box in our colour that grows a little deeper towards its end. */
export const Deep = ({ style, live, children }: { style?: StyleProp<ViewStyle>; /** Read aloud when it changes. */ live?: boolean; children?: ReactNode }) => <View accessibilityLiveRegion={live ? 'polite' : undefined} style={[{ backgroundColor: C.sage, experimental_backgroundImage: `linear-gradient(to bottom, rgba(255,205,120,0.13), rgba(255,205,120,0) 55%), linear-gradient(to bottom, ${C.deepTop}, ${C.deepEnd})`, overflow: 'hidden' }, style]}>{children}</View>;
/** A soft shade over the top of a photo, so that the clock can be read on it. */
export const TopShade = ({ high }: { high: number }) => <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: high, experimental_backgroundImage: 'linear-gradient(to bottom, rgba(4,22,27,0.55), rgba(4,22,27,0))' }} />;
/** The clock and the signs at the top of the phone, dark on white pages and light on coloured ones. */
export const PhoneBar = ({ light }: { light?: boolean }) => (useIsFocused() ? <StatusBar barStyle={light ? 'light-content' : 'dark-content'} /> : null);
/** The soft sage light behind the top of every page. */
export const WASH = { backgroundColor: C.bg, experimental_backgroundImage: `linear-gradient(to bottom, ${C.wash}, ${C.bg})` };
/** The top of a page, with a large title. Main figures stand below it in a coloured box, unless `flat`. Without a title it is the top of a home page. */
export function Head({ title, sub, right, back, flat, children }: { title?: string; sub?: string; right?: ReactNode; back?: boolean | (() => void); flat?: boolean; children?: ReactNode }) {
  const nav = useNavigation(), t = useT(), i = useSafeAreaInsets(), canBack = back ?? nav.canGoBack();
  if (title == null) return <View style={[WASH, { paddingHorizontal: 16, paddingTop: i.top + 12, paddingBottom: 6, gap: 14 }]}><PhoneBar />{children}</View>;
  return <View style={[WASH, { paddingHorizontal: 16, paddingTop: i.top + 10, paddingBottom: children ? 10 : 6, gap: 14 }]}><PhoneBar />
    <View style={[row, { gap: 12, minHeight: 46 }]}>{canBack && <IconButton icon={ArrowLeft} label={t('Back')} bg={C.white} onPress={typeof back === 'function' ? back : () => nav.goBack()} />}<View style={{ flex: 1 }}><T s={canBack ? 'title' : 'big'} accessibilityRole="header" {...(title.length <= 24 ? { fit: true } : { numberOfLines: 2 })}>{title}</T>{sub && <T s="small" color={C.soft} numberOfLines={2}>{sub}</T>}</View>{right}</View>{!children ? null : flat ? children : <Deep style={{ borderRadius: R.xl, padding: 18 }}>{children}</Deep>}</View>;
}
export const Pill = ({ children, big }: { children: string; big?: boolean }) => <View style={{ backgroundColor: C.gold, borderRadius: R.pill, paddingHorizontal: big ? 10 : 9, paddingVertical: 4 }}><T s={big ? 'title' : 'tiny'} w="semi" color={C.goldInk}>{children}</T></View>;
/** The white bar at the bottom that holds the main button. */
export const Foot = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => { const i = useSafeAreaInsets(); return <View style={[{ backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 16, paddingTop: 8, paddingBottom: i.bottom + 8, boxShadow: '0px -4px 16px rgba(20, 60, 42, 0.07)' }, style]}>{children}</View>; };
/** A page that scrolls below its header, keeps clear of the keyboard, and can hold a button at the bottom. */
export function Screen({ head, children, footer, refresh, gap = 16 }: { head: ReactNode; children: ReactNode; footer?: ReactNode; refresh?: () => Promise<unknown>; gap?: number }) {
  const i = useSafeAreaInsets(), [busy, setBusy] = useState(false), /* still loading */ wait = isValidElement(children) && children.type === Loading;
  const pull = refresh && (() => { setBusy(true); refresh().catch(() => {}).finally(() => setBusy(false)); });
  return <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>{head}
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: (footer ? 0 : i.bottom) + 28, flexGrow: 1 }} refreshControl={pull ? <RefreshControl refreshing={busy} onRefresh={pull} colors={[C.sage]} /> : undefined}><Appear id={wait} style={{ gap, flexGrow: 1 }}>{children}</Appear></ScrollView>
    {footer && <Foot>{footer}</Foot>}
  </KeyboardAvoidingView>;
}
/** Slides up from below. With `art` it opens with a big picture and the title below it. */
export function Sheet({ open, onClose, title, art, children, footer }: { open: boolean; onClose: () => void; title: string; art?: Icon; children: ReactNode; footer?: ReactNode }) {
  const i = useSafeAreaInsets(), t = useT(), { at, shown } = useLeaving(open), { height } = useWindowDimensions(), pull = useRef(new Animated.Value(0)).current, close = useRef<() => void>(onClose);
  // It slides away first, and only then the page hears of it, as many pages take the sheet away at once.
  close.current = () => Animated.timing(at, { toValue: 0, duration: calm() ? 0 : 190, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => { onClose(); setTimeout(() => { if (still.current) Animated.spring(at, { toValue: 1, useNativeDriver: true }).start(); }, 80); });
  const still = useRef(open); still.current = open; useEffect(() => () => { still.current = false; }, []);
  const leave = () => { Keyboard.dismiss(); close.current(); };
  useEffect(() => { if (open) pull.setValue(0); }, [open, pull]);
  // The top of the sheet can be pulled down to close it.
  const drag = useMemo(() => PanResponder.create({ onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && g.dy > Math.abs(g.dx), onPanResponderMove: (_e, g) => pull.setValue(Math.max(0, g.dy)), onPanResponderTerminate: () => pull.setValue(0), onPanResponderRelease: (_e, g) => { if (g.dy > 110 || g.vy > 0.9) { Keyboard.dismiss(); close.current(); } Animated.spring(pull, { toValue: 0, useNativeDriver: true, bounciness: 3 }).start(); } }), [pull]);
  if (!shown) return null;
  return <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={leave}><KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(6, 30, 38, 0.52)', opacity: at.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }}><Pressable accessibilityLabel={t('Close')} onPress={leave} style={{ flex: 1 }} /></Animated.View>
    <Animated.View accessibilityViewIsModal style={{ backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingBottom: i.bottom + 16, maxHeight: '90%', overflow: 'hidden', transform: [{ translateY: Animated.add(at.interpolate({ inputRange: [0, 1], outputRange: [height * 0.7, 0], extrapolate: 'clamp' }), pull) }] }}><View {...drag.panHandlers}>{art ? <Banner art={art} /> : <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 10 }} />}
      {art ? <><T s="title" center style={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8 }} accessibilityRole="header">{title}</T><View style={{ position: 'absolute', top: 14, right: 14 }}><IconButton icon={X} label={t('Close')} size={38} bg={C.white} onPress={leave} /></View></> : <View style={[row, { paddingHorizontal: 20, paddingVertical: 12, gap: 12 }]}><T s="title" style={{ flex: 1 }} accessibilityRole="header">{title}</T><IconButton icon={X} label={t('Close')} size={36} onPress={leave} /></View>}</View>
      <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>{children}</ScrollView>{footer && <View style={{ paddingHorizontal: 20, paddingTop: 10, gap: 10 }}>{footer}</View>}</Animated.View>
  </KeyboardAvoidingView></Modal>;
}
/** The warm top of a popup, with its picture. */
function Banner({ art }: { art: Icon }) {
  const at = useRef(new Animated.Value(0.7)).current;
  useEffect(() => { Animated.spring(at, { toValue: 1, useNativeDriver: true, speed: 9, bounciness: 11 }).start(); }, [at]);
  if (art.pic) return <View style={{ height: 172, overflow: 'hidden', backgroundColor: C.sand }}><Animated.Image source={art.pic} fadeDuration={0} resizeMode="cover" style={{ width: '100%', height: '100%', transform: [{ scale: at.interpolate({ inputRange: [0.7, 1], outputRange: [1.12, 1], extrapolate: 'clamp' }) }] }} /><View style={{ position: 'absolute', top: 8, alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.85)' }} /></View>;
  return <View style={{ height: 148, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{[330, 230].map((n) => <View key={n} style={{ position: 'absolute', width: n, height: n, borderRadius: n, backgroundColor: 'rgba(255,255,255,0.42)' }} />)}<View style={{ position: 'absolute', top: 8, width: 40, height: 4, borderRadius: 2, backgroundColor: '#DCC4A6' }} /><Animated.View style={{ marginTop: 10, transform: [{ scale: at }] }}><Dot icon={art} size={92} tone="amber" /></Animated.View></View>;
}
/** Asks before something that matters. With `reason`, the person writes why. */
export function Confirm({ open, onClose, title, body, art, yes, no, danger, reason, busy, onYes }: { open: boolean; onClose: () => void; art?: Icon; title: string; body: string; yes: string; no: string; danger?: boolean; reason?: string; busy: boolean; onYes: (reason: string) => void }) {
  const [why, setWhy] = useState(''), [tried, setTried] = useState(false);
  return <Sheet open={open} onClose={onClose} title={title} art={art ?? (danger ? CircleAlert : CircleCheck)} footer={<><Button kind={danger ? 'bad' : 'main'} busy={busy} onPress={() => { setTried(true); if (!reason || why.trim()) onYes(why.trim()); }}>{yes}</Button><Button kind={danger ? 'main' : 'line'} disabled={busy} onPress={onClose}>{no}</Button></>}><View style={{ gap: 16 }}><T color={C.soft} center>{body}</T>{reason && <Input name={reason} need lines={3} maxLength={500} value={why} onChangeText={setWhy} error={tried && !why.trim() ? 'This is required' : undefined} />}</View></Sheet>;
}
