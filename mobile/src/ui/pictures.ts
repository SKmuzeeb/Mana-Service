import type { ImageSourcePropType } from 'react-native';

const help = require('../pictures/help.webp') as ImageSourcePropType, cleaning = require('../pictures/cleaning.webp') as ImageSourcePropType, repairs = require('../pictures/repairs.webp') as ImageSourcePropType, painting = require('../pictures/painting.webp') as ImageSourcePropType, plumbing = require('../pictures/plumbing.webp') as ImageSourcePropType, ac = require('../pictures/ac.webp') as ImageSourcePropType;
export const welcome = require('../pictures/welcome.webp') as ImageSourcePropType;
export const pictures = { help, cleaning, repairs, painting, plumbing, ac };
/** A real photo for anything that our office has not given one yet, chosen by its category. */
const BY: Record<string, ImageSourcePropType> = { house: help, 'hand-helping': help, utensils: help, 'chef-hat': help, baby: help, sparkles: cleaning, 'shower-head': cleaning, bug: cleaning, sofa: cleaning, shirt: cleaning, droplets: plumbing, fan: ac, refrigerator: ac, 'washing-machine': ac, tv: ac, 'paint-roller': painting };
export const pictureFor = (icon?: string | null) => BY[icon ?? ''] ?? repairs;
