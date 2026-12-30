import type { ImageSourcePropType } from 'react-native';

const c = { clean: require('../pictures/cut/clean.webp') as ImageSourcePropType, bulb: require('../pictures/cut/bulb.webp') as ImageSourcePropType, tools: require('../pictures/cut/tools.webp') as ImageSourcePropType, fan: require('../pictures/cut/fan.webp') as ImageSourcePropType, biryani: require('../pictures/cut/biryani.webp') as ImageSourcePropType, veg: require('../pictures/cut/veg.webp') as ImageSourcePropType };
/** Real things without a background, for the tab of a group that has no picture of its own. */
export const CUTS: Record<string, ImageSourcePropType | undefined> = { house: c.clean, sparkles: c.clean, 'hand-helping': c.clean, zap: c.bulb, plug: c.bulb, lightbulb: c.bulb, wrench: c.tools, hammer: c.tools, fan: c.fan, refrigerator: c.fan, utensils: c.biryani, 'chef-hat': c.biryani, leaf: c.veg, carrot: c.veg };
