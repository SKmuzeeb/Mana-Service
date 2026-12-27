import type { TextStyle, ViewStyle } from 'react-native';

/** Midnight sapphire, silk ivory and champagne bronze, from the Homiwell design system. */
export const C = {
  navy: '#0F1E3A', slate: '#1D2D4D', gold: '#E8D5BA', goldBright: '#E6BD76', goldInk: '#331A08', bronze: '#855234', sand: '#F6E8D8', sandLight: '#FAF1E8', tint: '#E8EDF7', tintInk: '#091B3A', bg: '#F8F6F2', field: '#FAF8F5', low: '#F6F3EF', mid: '#F0EDE9', white: '#FFFFFF', ink: '#1C1C1A', soft: '#494845', faint: '#6A6863', line: '#DDD8CE', strong: '#C9C3B7',
  onNavy: '#CFD3DA', glass: 'rgba(252,249,245,0.12)', glassLine: 'rgba(252,249,245,0.16)', bad: '#B4271F', badInk: '#910809', badSoft: '#FFECE9', badLine: '#EFC2BD', star: '#8A5100',
};
/** Every box has soft corners: 8 for time slots, 12 for fields and small boxes, 16 for buttons, 20 for cards, 24 for headers. */
export const R = { xs: 8, s: 12, m: 16, l: 20, xl: 24, pill: 99 };
export const shadow: ViewStyle = { boxShadow: '0px 2px 8px rgba(15, 30, 58, 0.06)' };
export const lift: ViewStyle = { boxShadow: '0px 8px 24px rgba(15, 30, 58, 0.16)' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export type Weight = 'regular' | 'medium' | 'semi' | 'bold';
const NUMBER: Record<Weight, TextStyle['fontWeight']> = { regular: '400', medium: '500', semi: '600', bold: '700' };
const FONT: Record<Weight, string> = { regular: 'Instrument-Regular', medium: 'Instrument-Medium', semi: 'Jakarta-SemiBold', bold: 'Jakarta-Bold' };
/** Reading text is Instrument Sans, headings and labels are Plus Jakarta Sans. Neither has Telugu or Hindi letters, so those languages use the phone's own font. */
export const font = (w: Weight, lang: string): TextStyle => (lang === 'en' ? { fontFamily: FONT[w] } : { fontWeight: NUMBER[w] });
export const MONO = 'Code-Medium';
/** Size and line height, first for reading text, then for labels and headings. */
export const SIZE = { tiny: [[12, 16], [12, 15]], small: [[12, 16], [13, 18]], body: [[14, 20], [15, 20]], lead: [[16, 24], [16, 22]], title: [[18, 24], [20, 26]], big: [[24, 30], [24, 30]], huge: [[28, 34], [28, 34]] } as const;
