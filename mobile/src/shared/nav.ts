import { createNavigationContainerRef, useNavigation, type NavigationProp } from '@react-navigation/native';

/** Every page of all apps, with what it needs to open. */
export type Pages = {
  Tabs: { screen?: string } | undefined; Welcome: undefined; SignIn: undefined; SignUp: undefined; Reset: undefined; Password: undefined; Notices: undefined; Details: undefined; DeleteAccount: undefined; Tickets: undefined; Reviews: undefined;
  Services: { categoryId?: string; ids?: string; name?: string; search?: boolean }; Service: { slug: string; name?: string }; Shops: { id: string; name: string }; Stall: { id: string; name?: string }; ServiceReviews: { slug: string; name: string }; Book: { slug: string }; Basket: { group: string }; Booking: { id: string; pay?: boolean; fresh?: boolean }; Pay: { id: string };
  /** StallResto. */ Order: { id: string }; Dish: { id?: string } | undefined; Shop: { type?: 'stall' | 'restaurant' } | undefined;
  Job: { id: string }; Hours: undefined; Address: { id?: string } | undefined; Addresses: undefined; /** The wallet of a customer. */ Purse: undefined; Invite: undefined; Repeats: undefined; /** A page of ours, such as a bill. `paper` can be shared and saved. */ Web: { title: string; url: string; paper?: boolean };
};
declare global { namespace ReactNavigation { interface RootParamList extends Pages {} } }
export const go = createNavigationContainerRef<Pages>();
export const useGo = () => useNavigation<NavigationProp<Pages>>();
