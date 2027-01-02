import type { TextStyle, ViewStyle } from 'react-native';

/** Calm sage green for what can be tapped, a soft sage wash behind the pages, and mango for the one button that matters. `deepTop` and `deepEnd` are the two ends of the coloured boxes. */
export const C = {
  sage: '#2F7A5A', deepTop: '#36845F', deepEnd: '#1F5A42', slate: '#24634A', wash: '#D7EBDF', mango: '#FF9F1C', mangoInk: '#2A1A00', gold: '#FFD08A', goldBright: '#FF9F1C', goldInk: '#3B2100', bronze: '#9A5208', sand: '#FFEDCF', sandLight: '#FFF8EA', tint: '#E0F0E6', tintInk: '#1B4D38', bg: '#F1F7F3', field: '#F7FAF8', low: '#EDF3EF', mid: '#E4ECE7', white: '#FFFFFF', ink: '#1E2522', soft: '#3E4943', faint: '#56625C', line: '#DFE8E2', strong: '#BCCAC1',
  onDeep: '#DCEEE4', glass: 'rgba(252,249,245,0.13)', glassLine: 'rgba(252,249,245,0.18)', bad: '#B4271F', badInk: '#910809', badSoft: '#FFECE9', badLine: '#EFC2BD', star: '#D27A00',
};
/** Every box has soft corners: 8 for time slots, 12 for fields and small boxes, 16 for buttons, 20 for cards, 24 for headers. */
export const R = { xs: 8, s: 12, m: 16, l: 20, xl: 24, pill: 99 };
export const shadow: ViewStyle = { boxShadow: '0px 1px 2px rgba(20, 60, 42, 0.04), 0px 4px 16px rgba(20, 60, 42, 0.07)' };
export const lift: ViewStyle = { boxShadow: '0px 8px 24px rgba(20, 60, 42, 0.16)' };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export type Weight = 'regular' | 'semi' | 'bold';
const WEIGHT: Record<Weight, string> = { regular: 'Regular', semi: 'SemiBold', bold: 'Bold' };
/** The same fonts as our websites: Inter for English and other languages with Latin, Greek or Russian letters, Anek for Telugu and Hindi. */
export const font = (w: Weight, lang: string): TextStyle => ({ fontFamily: `${lang === 'te' ? 'AnekTelugu' : lang === 'hi' ? 'AnekHindi' : 'Inter'}-${WEIGHT[w]}` });
/** The one list of text looks, as size, line height and weight. `tiny` is for tabs and marks, `small` for side notes, `body` for reading and buttons, `lead` for the name of a card or a row, `title` for a section and the top of an inner page, `big` for the top of a main page, `huge` for words on a big photo, `amount` for the one figure a page is about. Only the first three can also be `semi`. */
export const SIZE = { tiny: [13, 17, 'regular'], small: [14, 20, 'regular'], body: [16, 23, 'regular'], lead: [17, 23, 'semi'], title: [20, 26, 'bold'], big: [24, 30, 'bold'], huge: [28, 34, 'bold'], amount: [40, 48, 'bold'] } as const satisfies Record<string, readonly [number, number, Weight]>;
