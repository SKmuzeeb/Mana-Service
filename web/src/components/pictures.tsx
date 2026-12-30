// Icons are Lucide's lines. Popups carry a photo from pexels.com, whose licence allows free business use without credit.
// Every page takes its icons from here, so a name means the same on all websites.
export * from 'lucide-react';

const FILES = import.meta.glob<string>('../public/pictures/*.webp', { eager: true, query: '?url', import: 'default' });
/** Undefined where we have no photo: the popup then shows an icon. */
export const pictureUrl = (name: string): string | undefined => FILES[`../public/pictures/${name}.webp`];

const CUT = import.meta.glob<string>('../public/cut/*.webp', { eager: true, query: '?url', import: 'default' }), cut = (name: string) => CUT[`../public/cut/${name}.webp`];
/** Real things without a background, for the tab of a group that has no picture of its own. */
export const CUTS: Record<string, string | undefined> = { house: cut('clean'), sparkles: cut('clean'), 'hand-helping': cut('clean'), zap: cut('bulb'), plug: cut('bulb'), lightbulb: cut('bulb'), wrench: cut('tools'), hammer: cut('tools'), fan: cut('fan'), refrigerator: cut('fan'), utensils: cut('biryani'), 'chef-hat': cut('biryani'), leaf: cut('veg'), carrot: cut('veg') };
