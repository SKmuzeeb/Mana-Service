import type { ImageSourcePropType } from 'react-native';

const help = require('../pictures/help.webp') as ImageSourcePropType, cleaning = require('../pictures/cleaning.webp') as ImageSourcePropType, repairs = require('../pictures/repairs.webp') as ImageSourcePropType, painting = require('../pictures/painting.webp') as ImageSourcePropType, plumbing = require('../pictures/plumbing.webp') as ImageSourcePropType, ac = require('../pictures/ac.webp') as ImageSourcePropType;
export const welcome = require('../pictures/welcome.webp') as ImageSourcePropType;
export const foods = { vegetables: require('../pictures/vegetables.webp') as ImageSourcePropType, tomatoes: require('../pictures/tomatoes.webp') as ImageSourcePropType, meal: require('../pictures/meal.webp') as ImageSourcePropType };
export const pictures = { help, cleaning, repairs, painting, plumbing, ac };
/** A real photo for work that our office has not given one yet. Undefined where none of ours fits: a wrong photo is worse than an icon. */
const BY: Record<string, ImageSourcePropType> = { house: help, 'hand-helping': help, utensils: require('../pictures/photos/food.webp') as ImageSourcePropType, 'chef-hat': help, baby: help, sparkles: cleaning, 'shower-head': cleaning, bug: cleaning, sofa: cleaning, shirt: cleaning, droplets: plumbing, fan: ac, refrigerator: ac, 'washing-machine': ac, tv: ac, 'paint-roller': painting, wrench: repairs, zap: repairs, plug: repairs, lightbulb: repairs };
export const pictureFor = (icon?: string | null): ImageSourcePropType | undefined => BY[icon ?? ''];
