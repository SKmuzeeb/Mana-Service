import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, useEffect, useRef, type ReactNode } from 'react';
import { Animated, AppState, Linking, StatusBar, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, audience } from './lib/api';
import { I18nProvider, useI18n, useT } from './lib/i18n';
import { about, isOwner, isProvider, kept, phone } from './lib/phone';
import { report } from './lib/report';
import { step } from './lib/steps';
import { SessionProvider, useSession } from './lib/session';
import { Notices, PasswordPage } from './shared/account';
import { Reset, SignIn, SignUp, Welcome } from './shared/auth';
import { WebPage } from './shared/web';
import { go, type Pages } from './shared/nav';
import { DeleteAccount } from './shared/delete';
import { UpdateGate } from './shared/update';
import { Account as MyAccount, Details as MyDetails } from './customer/account';
import { Addresses, AddressPage } from './customer/address';
import { BasketPage, BookPage } from './customer/book';
import { BookingPage } from './customer/booking';
import { Bookings } from './customer/bookings';
import { Tickets } from './customer/tickets-page';
import { Home } from './customer/home';
import { PayPage } from './customer/pay';
import { Invite, Purse } from './customer/purse';
import { Repeats } from './customer/repeats';
import { PlaceProvider } from './customer/place';
import { ServicePage, ServiceReviews } from './customer/service';
import { Services } from './customer/services';
import { Shops, StallPage } from './customer/stall';
import { Account as WorkAccount, Details as WorkDetails, Hours } from './provider/account';
import { History as JobHistory, Reviews } from './provider/history';
import { JobPage } from './provider/job';
import { Reports } from './provider/report';
import { Coming, useProvider } from './provider/bits';
import { Jobs } from './provider/jobs';
import { Money } from './provider/salary';
import { Wallet } from './shared/wallet';
import { MyServices } from './provider/services';
import { Menu, DishPage } from './owner/menu';
import { AddStall, useOwn } from './owner/bits';
import { OrderPage, Orders } from './owner/orders';
import { Account as ShopAccount, Details as OwnerDetails, ShopPage } from './owner/shop';
import { Bags, CalendarDays, Briefcase, CircleAlert, Payments, Truck, History as Clock, House, LayoutGrid, User, Utensils, Wallet as WalletIcon, type Icon } from './ui/icons';
import { Button, Dot, T } from './ui/kit';
import { Opening } from './ui/logo';
import { C, R } from './ui/theme';
import { Toaster } from './ui/toast';
import { Tap, useGlide } from './ui/motion';

const cache = new QueryClient({ defaultOptions: { queries: { staleTime: 5000, gcTime: 30 * 60_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } } });
const Stack = createNativeStackNavigator<Pages>(), Tab = createBottomTabNavigator();
const TABS: Record<string, [Icon, string]> = { Home: [House, 'Home'], Explore: [LayoutGrid, 'Services'], Bookings: [CalendarDays, 'Bookings'], History: [Clock, 'History'], Account: [User, 'Account'], Jobs: [Briefcase, 'Jobs'], Wallet: [WalletIcon, 'Wallet'], MyServices: [LayoutGrid, 'Services'], Orders: [Bags, 'Orders'], Menu: [Utensils, 'Menu'], Takings: [WalletIcon, 'Wallet'] };
/** People on a salary have no wallet. */
const DELIVERY: typeof TABS = { ...TABS, Wallet: [Payments, 'Salary'], MyServices: [Briefcase, 'My work'], Jobs: [Truck, 'Orders'] };
const WorkBar = (p: BottomTabBarProps) => <Bar {...p} tabs={useProvider().me?.kind === 'goods' ? DELIVERY : TABS} />;
function Bar({ state, navigation, tabs = TABS }: BottomTabBarProps & { tabs?: typeof TABS }) {
  const t = useT(), i = useSafeAreaInsets();
  return <View style={{ flexDirection: 'row', backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line, paddingTop: 7, paddingBottom: Math.max(i.bottom, 7), paddingHorizontal: 4, boxShadow: '0px -6px 20px rgba(20, 60, 42, 0.08)' }}>{state.routes.map((r, n) => { const [I, name] = tabs[r.name]!, on = n === state.index; return <BarItem key={r.key} icon={I} name={t(name)} on={on} onPress={() => { const e = navigation.emit({ type: 'tabPress', target: r.key, canPreventDefault: true }); if (!on && !e.defaultPrevented) { phone.tick?.(); navigation.navigate(r.name); } }} />; })}</View>;
}
/** The chosen one is filled and stands on a soft pill that grows from its middle. */
function BarItem({ icon: I, name, on, onPress }: { icon: Icon; name: string; on: boolean; onPress: () => void }) {
  const at = useGlide(on, 240);
  return <Tap depth={0.92} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4, marginHorizontal: 2 }}><View style={{ width: 60, height: 32, alignItems: 'center', justifyContent: 'center' }}><Animated.View style={{ position: 'absolute', width: 60, height: 32, borderRadius: R.m, backgroundColor: C.tint, opacity: at, transform: [{ scaleX: at.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }} /><I size={25} on={on} color={on ? C.sage : C.soft} /></View><T s="tiny" w="semi" color={on ? C.sage : C.soft} fit>{name}</T></Tap>;
}
const Explore = () => <Services tab />;
const bar = (p: BottomTabBarProps) => (isProvider ? <WorkBar {...p} /> : <Bar {...p} />);
/** The wallet of a stall or restaurant opens once they have added it. */
function Takings() { const { me, stall } = useOwn(); return <Wallet on={!!stall} over={stall?.name} none={me ? <AddStall /> : undefined} />; }
const Tabs = () => <Tab.Navigator tabBar={bar} screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: C.bg } }}>{isOwner ? <><Tab.Screen name="Orders" component={Orders} /><Tab.Screen name="Menu" component={Menu} /><Tab.Screen name="Takings" component={Takings} /><Tab.Screen name="Account" component={ShopAccount} /></> : isProvider ? <><Tab.Screen name="Jobs" component={Jobs} /><Tab.Screen name="Wallet" component={Money} /><Tab.Screen name="History" component={JobHistory} /><Tab.Screen name="MyServices" component={MyServices} /><Tab.Screen name="Account" component={WorkAccount} /></> : <><Tab.Screen name="Home" component={Home} /><Tab.Screen name="Explore" component={Explore} /><Tab.Screen name="Bookings" component={Bookings} /><Tab.Screen name="Account" component={MyAccount} /></>}</Tab.Navigator>;

/** A notification or an accepted job opens its page, also when the app was closed. */
function useOpen(ready: boolean, signedIn: boolean) {
  const wanted = useRef<string | null>(null), on = useRef(false);
  on.current = ready && signedIn;
  const open = () => { if (wanted.current && on.current && go.isReady()) { const id = wanted.current; wanted.current = null; if (id === 'wallet') { if (isProvider || isOwner) go.navigate('Tabs', { screen: isOwner ? 'Takings' : 'Wallet' }); else go.navigate('Purse'); } else go.navigate(isOwner ? 'Order' : isProvider ? 'Job' : 'Booking', { id }); } };
  useEffect(() => {
    const take = (url: string | null | undefined) => { const id = url?.startsWith(`${about.applicationId}://open/`) ? /open\/([0-9a-fA-F-]{36}|wallet)$/.exec(url)?.[1] : undefined; if (id) { wanted.current = id; open(); } };
    void Linking.getInitialURL().then(take); const s = Linking.addEventListener('url', (e) => take(e.url)); return () => s.remove();
  }, []); // eslint-disable-line
  useEffect(() => { const h = setTimeout(open, 300); return () => clearTimeout(h); }, [ready, signedIn]); // eslint-disable-line
  return open;
}
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: C.bg, primary: C.sage } };
function Root() {
  const { user } = useSession(), { lang } = useI18n(), open = useOpen(user !== undefined, !!user);
  useEffect(() => { if (user && !isProvider && !isOwner) { kept.seen = '1'; phone.keep('seen', '1'); } }, [user]);
  // The server writes the notifications, so it has to know the language chosen on this phone.
  useEffect(() => { const now = `${user?.id}:${lang}`; if (user && kept.langSaved !== now) api.patch(`/${audience}/me`, { language: lang }).then(() => { kept.langSaved = now; phone.keep('langSaved', now); }, () => {}); }, [user?.id, lang]); // eslint-disable-line
  useEffect(() => { step('open'); }, []);
  if (user === undefined) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const outside = <><Stack.Screen name="Welcome" component={Welcome} /><Stack.Screen name="SignIn" component={SignIn} /><Stack.Screen name="SignUp" component={SignUp} /><Stack.Screen name="Reset" component={Reset} /></>, both = <><Stack.Screen name="Notices" component={Notices} /><Stack.Screen name="Password" component={PasswordPage} /><Stack.Screen name="DeleteAccount" component={DeleteAccount} /></>;
  return <>{isProvider && !!user && <Coming />}<NavigationContainer ref={go} theme={theme} onReady={open}><Stack.Navigator initialRouteName={isProvider || isOwner ? undefined : user || kept.seen ? 'Tabs' : 'Welcome'} screenOptions={{ headerShown: false, animation: 'ios_from_right', contentStyle: { backgroundColor: C.bg } }}>
    {isOwner ? user ? <><Stack.Screen name="Tabs" component={Tabs} /><Stack.Screen name="Order" component={OrderPage} /><Stack.Screen name="Dish" component={DishPage} /><Stack.Screen name="Shop" component={ShopPage} /><Stack.Screen name="Details" component={OwnerDetails} />{both}</> : outside : isProvider ? user ? <><Stack.Screen name="Tabs" component={Tabs} /><Stack.Screen name="Job" component={JobPage} /><Stack.Screen name="Hours" component={Hours} /><Stack.Screen name="Reviews" component={Reviews} /><Stack.Screen name="Tickets" component={Reports} /><Stack.Screen name="Details" component={WorkDetails} />{both}</> : outside
      : <><Stack.Screen name="Tabs" component={Tabs} />{outside}<Stack.Screen name="Services" component={Services} /><Stack.Screen name="Service" component={ServicePage} /><Stack.Screen name="Shops" component={Shops} /><Stack.Screen name="Stall" component={StallPage} /><Stack.Screen name="ServiceReviews" component={ServiceReviews} /><Stack.Screen name="Book" component={BookPage} /><Stack.Screen name="Basket" component={BasketPage} /><Stack.Screen name="Booking" component={BookingPage} />{user && <><Stack.Screen name="Pay" component={PayPage} /><Stack.Screen name="Tickets" component={Tickets} /><Stack.Screen name="Details" component={MyDetails} /><Stack.Screen name="Address" component={AddressPage} /><Stack.Screen name="Addresses" component={Addresses} /><Stack.Screen name="Purse" component={Purse} /><Stack.Screen name="Invite" component={Invite} /><Stack.Screen name="Repeats" component={Repeats} />{both}</>}</>}
    <Stack.Screen name="Web" component={WebPage} />
  </Stack.Navigator></NavigationContainer></>;
}
/** Our name with its lamp takes over from the phone's own first screen and stays until the app knows who is here. */
function Start() { const ready = useSession().user !== undefined; useEffect(() => { requestAnimationFrame(() => phone.drawn()); }, []); return <Opening ready={ready} />; }
/** If a page breaks, this one offers a way back. The app never closes by itself. */
class Guard extends Component<{ children: ReactNode }, { broken: boolean; n: number }> {
  state = { broken: false, n: 0 };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: Error) { phone.drawn(); report(e, 'page'); console.error(e); }
  render() { return this.state.broken ? <Broken again={() => { cache.clear(); this.setState((s) => ({ broken: false, n: s.n + 1 })); }} /> : <View key={this.state.n} style={{ flex: 1 }}>{this.props.children}</View>; }
}
const Broken = ({ again }: { again: () => void }) => { const t = useT(); return <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 28, gap: 14 }}><View style={{ alignSelf: 'center' }}><Dot icon={CircleAlert} size={76} tone="amber" /></View><T s="title" center>{t('Something went wrong')}</T><T center color={C.soft}>{t('Your bookings are safe. Tap below to continue.')}</T><Button onPress={again}>{t('Continue')}</Button></View>; };

export default function App() {
  useEffect(() => { const s = AppState.addEventListener('change', (x) => focusManager.setFocused(x === 'active')); return () => s.remove(); }, []);
  return <SafeAreaProvider><QueryClientProvider client={cache}><I18nProvider><StatusBar barStyle="dark-content" /><Guard><SessionProvider><PlaceProvider><Root /><UpdateGate /><Start /></PlaceProvider></SessionProvider></Guard><Toaster /></I18nProvider></QueryClientProvider></SafeAreaProvider>;
}
