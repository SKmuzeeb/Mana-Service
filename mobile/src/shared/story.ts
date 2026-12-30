import { useT } from '../lib/i18n';
import { isOwner, isProvider } from '../lib/phone';
import { foods, pictures, welcome } from '../ui/pictures';
import type { Slide } from '../ui/slides';

/** What we do, told with photos. */
export function useStory(): Slide[] {
  const t = useT(), p = pictures;
  const all: [Slide['src'], string, string][] = isOwner ? [[foods.vegetables, 'Sell to homes around you', 'Your stall or restaurant on Homiwell, in your own hands.'], [foods.tomatoes, 'Orders ring on this phone', 'You accept first. Then we send a delivery person.'], [foods.meal, 'Your menu, your prices', 'Add items and change prices at any time.']]
    : isProvider ? [[p.repairs, 'Jobs near your home', 'This phone rings when a customer near you books.'], [p.plumbing, 'See the price first', 'You know the pay before you accept.'], [p.painting, 'Work when you like', 'You choose your days, hours and services.'], [p.ac, 'Paid before you leave', 'The customer pays in the app, then gives you a code to finish the job.']]
    : [[welcome, 'We make your home happy', 'Vetted neighborhood specialists, transparent pricing, effortless booking.'], [p.repairs, 'People from your area', 'Verified specialists who live and work near you.'], [p.help, 'Price before booking', 'Clear rates, shown before you book.'], [p.ac, 'Pay only once work starts', 'Then you get a code. Give it when you are happy with the work.']];
  return all.map(([src, a, b]) => ({ src, title: t(a), text: t(b) }));
}
