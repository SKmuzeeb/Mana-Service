// The small movements of our apps: what is tapped sinks a little, and what arrives appears softly. Nothing moves when the phone asks for less motion.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

let less = false;
void AccessibilityInfo.isReduceMotionEnabled().then((x) => { less = x; });
AccessibilityInfo.addEventListener('reduceMotionChanged', (x) => { less = x; });
export const calm = () => less;

const Touch = Animated.createAnimatedComponent(Pressable);
/** Use this for everything that can be tapped. It springs back when the finger leaves. */
export function Tap({ style, depth = 0.97, onPressIn, onPressOut, ...p }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; /** How far it sinks. Large boxes sink less. */ depth?: number }) {
  const at = useRef(new Animated.Value(1)).current;
  const to = (toValue: number) => { if (!less) Animated.spring(at, { toValue, useNativeDriver: true, speed: toValue < 1 ? 60 : 26, bounciness: toValue < 1 ? 0 : 5 }).start(); };
  return <Touch {...p} onPressIn={(e) => { to(depth); onPressIn?.(e); }} onPressOut={(e) => { to(1); onPressOut?.(e); }} style={[style, { transform: [{ scale: at }] }]} />;
}
/** Comes up softly when it is first shown, and again when `id` changes. */
export function Appear({ id, rise = 10, delay = 0, style, children }: { id?: unknown; rise?: number; delay?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const at = useRef(new Animated.Value(less ? 1 : 0)).current;
  useLayoutEffect(() => {
    if (less) return;
    at.setValue(0); const a = Animated.timing(at, { toValue: 1, duration: 260, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }); a.start();
    return () => a.stop();
  }, [id, at, delay]);
  return <Animated.View style={[style, { opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>{children}</Animated.View>;
}
/** 0 while off and 1 while on, with the way between. */
export function useGlide(on: boolean, ms = 220) {
  const at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { const a = Animated.timing(at, { toValue: on ? 1 : 0, duration: less ? 0 : ms, easing: Easing.out(Easing.cubic), useNativeDriver: true }); a.start(); return () => a.stop(); }, [on, ms, at]);
  return at;
}
/** Keeps something on screen until it has left: `shown` stays true while `at` runs back to 0. */
export function useLeaving(open: boolean) {
  const at = useRef(new Animated.Value(0)).current, [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (!shown) return;
    const a = open && !less ? Animated.spring(at, { toValue: 1, useNativeDriver: true, damping: 26, stiffness: 260, mass: 0.9 }) : Animated.timing(at, { toValue: open ? 1 : 0, duration: less ? 0 : 190, easing: Easing.in(Easing.quad), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !open) setShown(false); });
    return () => a.stop();
  }, [open, shown, at]);
  return { at, shown };
}
