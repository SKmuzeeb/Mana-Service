// What the home page says about Homiwell. It is fixed text and pictures, so the page is complete without asking the server.
const FILES = import.meta.glob<string>('../photos/**/*.webp', { eager: true, query: '?url', import: 'default' });
export const photo = (name: string) => FILES[`../photos/${name}.webp`];
/** `group` holds the group's address words. The first one that exists is opened, and otherwise all services. */
export const toGroup = (group: string) => `/services?group=${group}`;

const HELP = 'home-help,home-services';
export const CLEAN = 'cleaning-and-pest-control,home-cleaning,home-services', AC = 'ac-and-appliance-repair,ac-service,electrician-and-repairs', FIX = 'electrician-plumber-carpenter,electrician-and-repairs';
export const DAILY = [
  { photo: 'vegetables', name: 'Fresh vegetables', line: 'Brought to your door', group: 'veggies', focus: '50% 60%' },
  { photo: 'milk', name: 'Milk and meat', line: 'Brought to your door', group: 'milk-and-meat', focus: '50% 70%' },
  { photo: 'ac', name: 'AC repair and service', line: 'Done at your home', group: AC, focus: '35% 50%' },
  { photo: 'cleaning', name: 'House cleaning', line: 'Done at your home', group: CLEAN, focus: '40% 50%' },
  { photo: 'bathroom', name: 'Bathroom cleaning', line: 'Done at your home', group: CLEAN, focus: '70% 50%' },
  { photo: 'electrician', name: 'Electrician', line: 'Done at your home', group: FIX, focus: '30% 50%' },
  { photo: 'tap', name: 'Taps and plumbing', line: 'Done at your home', group: FIX, focus: '50% 50%' },
  { photo: 'cook', name: 'Cooking at home', line: 'Done at your home', group: HELP, focus: '70% 50%' },
];
/** `at` is minutes after midnight. */
export const DAY = [
  { at: 420, photo: 'pour', name: 'Milk for the first tea', text: 'Milk, curd and eggs come from a shop near you.', group: 'milk-and-meat', focus: '62% 50%', sky: 'linear-gradient(180deg, #1b2748, #54466a 55%, #b06f50)' },
  { at: 540, photo: 'vegetables', name: 'Vegetables for lunch', text: 'Choose what you want to cook. It is brought to your door.', group: 'veggies', focus: '60% 60%', sky: 'linear-gradient(180deg, #17375f, #2f6192 70%, #8a7a62)' },
  { at: 660, photo: 'cleaning', name: 'The house gets cleaned', text: 'Rooms, kitchen and bathroom, for one day or every day.', group: CLEAN, focus: '38% 50%', sky: 'linear-gradient(180deg, #13406f, #2a6a9f)' },
  { at: 870, photo: 'ac', name: 'The AC cools again', text: 'Service, repair and fitting for your AC and other machines.', group: AC, focus: '32% 50%', sky: 'linear-gradient(180deg, #174a78, #35708f 75%, #7d7a5c)' },
  { at: 1110, photo: 'electrician', name: 'The lights come on', text: 'An electrician from your area checks the board and the wiring.', group: FIX, focus: '35% 50%', sky: 'linear-gradient(180deg, #25244c, #6b3e52 60%, #b8693f)' },
  { at: 1200, photo: 'cook', name: 'Dinner is on the stove', text: 'A home cook makes the food you like, in your own kitchen.', group: HELP, focus: '72% 50%', moon: true, sky: 'linear-gradient(180deg, #070f24, #14264c)' },
];
/** `wide` is the share of a row of twelve. */
export const WORK = [
  { photo: 'vegetables', name: 'Vegetables', text: 'Tomatoes, onions, greens and more, from shops near you.', group: 'veggies', wide: 'lg:col-span-7' },
  { photo: 'milk', name: 'Milk and meat', text: 'Milk, curd, eggs, chicken, mutton and fish.', group: 'milk-and-meat', wide: 'lg:col-span-5' },
  { photo: 'cleaning', name: 'Cleaning', text: 'House, bathroom, kitchen and sofa cleaning, and pest control.', group: CLEAN, wide: 'lg:col-span-4' },
  { photo: 'ac', name: 'AC and appliances', text: 'AC, fridge, washing machine, geyser and TV repair.', group: AC, wide: 'lg:col-span-4' },
  { photo: 'carpenter', name: 'Repairs', text: 'Electrician, plumber and carpenter for every small and big job.', group: FIX, wide: 'lg:col-span-4' },
  { photo: 'cook', name: 'House help', text: 'Cooking, washing up, laundry and everyday work.', group: HELP, wide: 'lg:col-span-5' },
  { photo: 'painting', name: 'Painting and walls', text: 'One wall or the whole house, wallpaper and damp walls.', group: 'painting-and-walls,painting', wide: 'lg:col-span-7' },
];
export const FACTS = [
  ['Where we work', 'Macherla in Andhra Pradesh and Manikonda in Telangana'],
  ['What we do', 'More than 60 home services, and vegetables, milk and meat brought to you'],
  ['Who comes', 'People and shops from your own area'],
  ['We speak', 'Telugu, Hindi and English'],
] as const;
export const STEPS = [
  ['Choose and see the price', 'Pick what you need. The price is shown before you book.'],
  ['See who is coming', 'Their name, rating and phone number show up once someone is assigned.'],
  ['Give the start code', 'When they are at your door, tell them the code on your booking. The work can start only with it.'],
  ['Pay, then say it is done', 'You pay online once the work has started. You then get a second code. Give it only when you are happy with the work.'],
] as const;
export const APPS = [
  { name: 'Homiwell', who: 'For your home', text: 'Book help, order fresh food and see who is coming.', photo: 'help', to: '/app', focus: '50% 30%' },
  { name: 'Homiwell Provider', who: 'For people who do the work', text: 'Get jobs near you, choose your hours and see what you earn.', photo: 'electrician', to: '/work/app', focus: '30% 50%' },
  { name: 'StallResto', who: 'For stalls and restaurants', text: 'Add your items, take orders and see your money. We bring the order to the customer.', photo: 'vegetables', to: '/stallresto/app', focus: '50% 50%' },
] as const;
export const NAMES = ['AC repair', 'House cleaning', 'Fresh vegetables', 'Plumber', 'Milk', 'Bathroom cleaning', 'Electrician', 'Home cook', 'Chicken and fish', 'Geyser repair', 'Painting', 'Carpenter', 'Pest control', 'Washing machine repair'];
