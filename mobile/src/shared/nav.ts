import { createNavigationContainerRef, useNavigation, type NavigationProp } from '@react-navigation/native';

/** Every page of all apps, with what it needs to open. */
export type Pages = {
  Tabs: { screen?: string } | undefined; Welcome: undefined; SignIn: undefined; SignUp: undefined; Reset: undefined; Password: undefined; Notices: undefined; Details: undefined; DeleteAccount: undefined; Tickets: undefined; Reviews: undefined;
  Services: { categoryId?: string; ids?: string; name?: string; search?: boolean; /** What to look for at once. */ term?: string }; Service: { slug: string; name?: string }; Stall: { id: string; name?: string }; ServiceReviews: { slug: string; name: string }; /** `go`: they asked for it by voice, so it is booked by itself after a short wait. */ Book: { slug: string; day?: string; time?: string; quantity?: number; go?: boolean }; Basket: { group: string; go?: boolean }; Booking: { id: string; ask?: 'cancel' | 'move'; pay?: boolean; fresh?: boolean }; Pay: { id: string };
  /** StallResto. */ Order: { id: string }; Dish: { id?: string } | undefined; Shop: { type?: 'stall' | 'restaurant' } | undefined;
  Job: { id: string }; Hours: undefined; Address: { id?: string } | undefined; Addresses: undefined;
};
declare global { namespace ReactNavigation { interface RootParamList extends Pages {} } }
export const go = createNavigationContainerRef<Pages>();
export const useGo = () => useNavigation<NavigationProp<Pages>>();
