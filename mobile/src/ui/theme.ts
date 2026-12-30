import type { TextStyle, ViewStyle } from 'react-native';

/** Calm peacock blue, silk ivory and mango, from the Homiwell design system. */
export const C = {
  navy: '#00607A', slate: '#0A7089', gold: '#FFD08A', goldBright: '#FF9F1C', goldInk: '#3B2100', bronze: '#9A5208', sand: '#FFEDCF', sandLight: '#FFF6E8', tint: '#E3F1F5', tintInk: '#004B60', bg: '#F8F6F2', field: '#FAF8F5', low: '#F6F3EF', mid: '#F0EDE9', white: '#FFFFFF', ink: '#1C1C1A', soft: '#494845', faint: '#6A6863', line: '#DDD8CE', strong: '#C9C3B7',
  onNavy: '#DDEDF2', glass: 'rgba(252,249,245,0.12)', glassLine: 'rgba(252,249,245,0.16)', bad: '#B4271F', badInk: '#910809', badSoft: '#FFECE9', badLine: '#EFC2BD', star: '#8A5100',
};
/** Every box has soft corners: 8 for time slots, 12 for fields and small boxes, 16 for buttons, 20 for cards, 24 for headers. */
export const R = { xs: 8, s: 12, m: 16, l: 20, xl: 24, pill: 99 };
export const shadow: ViewStyle = { boxShadow: '0px 2px 8px rgba(6, 50, 64, 0.06)' };
export const lift: ViewStyle = { boxShadow: '0px 8px 24px rgba(6, 50, 64, 0.16)' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export type Weight = 'regular' | 'medium' | 'semi' | 'bold';
const WEIGHT: Record<Weight, string> = { regular: 'Regular', medium: 'Medium', semi: 'SemiBold', bold: 'Bold' };
/** The same fonts as our websites: Plus Jakarta Sans for English, Anek for Telugu and Hindi. */
export const font = (w: Weight, lang: string): TextStyle => ({ fontFamily: `${lang === 'te' ? 'AnekTelugu' : lang === 'hi' ? 'AnekHindi' : 'Jakarta'}-${WEIGHT[w]}` });
export const MONO = 'Code-Medium';
/** Size and line height, first for reading text, then for labels and headings. */
export const SIZE = { tiny: [[12, 16], [12, 15]], small: [[12, 16], [13, 18]], body: [[14, 20], [15, 20]], lead: [[16, 24], [16, 22]], title: [[18, 24], [20, 26]], big: [[24, 30], [24, 30]], huge: [[28, 34], [28, 34]] } as const;
