import { useEffect, useRef, useState } from 'react';
import { Animated, Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../lib/i18n';
import { CircleAlert, CircleCheck } from './icons';
import { T } from './kit';
import { C, lift, R, row } from './theme';

interface Note { text: string; tone: 'good' | 'bad'; n: number }
let show: ((t: Note) => void) | null = null, count = 0;
export const toast = (text: string, tone: Note['tone'] = 'good') => show?.({ text, tone, n: ++count });

export function Toaster() {
  const t = useT(), [note, set] = useState<Note | null>(null), at = useRef(new Animated.Value(0)).current, { top } = useSafeAreaInsets();
  useEffect(() => { show = set; return () => { show = null; }; }, []);
  useEffect(() => {
    if (!note) return;
    Animated.spring(at, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
    const h = setTimeout(() => Animated.timing(at, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => set((x) => (x?.n === note.n ? null : x))), 3800);
    return () => clearTimeout(h);
  }, [note, at]);
  if (!note) return null;
  const I = note.tone === 'good' ? CircleCheck : CircleAlert;
  return <View pointerEvents="none" style={{ position: 'absolute', top: top + 10, left: 16, right: 16 }}><Animated.View accessibilityLiveRegion="polite" style={[row, lift, { gap: 12, backgroundColor: note.tone === 'good' ? C.gold : C.bad, borderRadius: R.m, padding: 16, opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }] }]}>
    <Image source={I.pic!} fadeDuration={0} style={{ width: 28, height: 28 }} /><T w="medium" color={note.tone === 'good' ? C.goldInk : C.white} style={{ flex: 1 }}>{t(note.text)}</T></Animated.View></View>;
}
