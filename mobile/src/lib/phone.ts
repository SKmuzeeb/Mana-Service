// What the Android side offers: storage, alerts, the job alarm, location and other apps. See PhoneModule.java.
import { AppState, DeviceEventEmitter, NativeModules, PermissionsAndroid, type Permission } from 'react-native';
import { useEffect, useState, useSyncExternalStore } from 'react';

export interface PhoneState { token: string | null; notifications: boolean; fullScreen: boolean }
export interface RingingJob { id: string; key: string; service: string; when: string; place: string; price: string; distance: string; /** Of what was ordered. */ photo: string }
interface Phone {
  getConstants: () => { kept: Record<string, string>; app: 'customer' | 'provider' | 'stall'; applicationId: string; version: string; site: string; test: boolean; /** Goes up with every build. */ build: number; /** Came from Google Play, which updates it. */ store: boolean; /** Empty in the real app. */ stage: '' | 'DEV' | 'QA' };
  keep: (key: string, value: string | null) => void;
  keepSecret: (key: string, value: string | null) => Promise<boolean>;
  readSecret: (key: string) => Promise<string | null>;
  drawn: () => void;
  state: () => Promise<PhoneState>;
  allow: (what: 'notifications' | 'fullScreen' | 'location' | 'gps') => void;
  ring: (jobs: RingingJob[]) => void;
  stopRinging: (id: string | null) => void;
  /** A small copy of a photo they choose. Null when they chose none, 'bad' when it cannot be used. */
  pickPhoto: () => Promise<string | null>;
  locate: () => Promise<{ latitude: number; longitude: number } | null>;
  /** Fetches the new version and opens Android's install screen. Tells `update` how many percent are there. */
  update: (build: number, bytes: number) => Promise<boolean>;
  /** For copies from Google Play: whether Play has a newer version, and with `start` its own update screen. */
  playUpdate: (start: boolean) => Promise<boolean>;
  /** The phone's own free speech recognition and voice. Only the customer app uses them. */
  canListen: () => Promise<boolean>;
  listen: (lang: string) => void;
  /** Listens without silencing what is being said, so that people can interrupt. */
  listenOver: (lang: string) => void;
  /** Listens quietly for "Hey Shaan". */
  waitForName: (lang: string) => void;
  stopListening: () => void;
  /** A `spoken` event comes when it has finished. */
  say: (text: string, lang: string) => void;
  hush: () => void;
  openPayApp: (url: string) => Promise<boolean>;
  /** Lets the payment page see and open the UPI apps on this phone. Call it before the page loads. */
  payBridge: () => Promise<boolean>;
  /** Google's token, 'cancelled', null when this phone cannot show the sheet, or `!` and why Google refused. */
  googleSheet: (clientId: string) => Promise<string | null>;
  googleSignIn: () => Promise<boolean>;
  googleSecret: () => Promise<string | null>;
}
export const phone = NativeModules.Phone as Phone;
export const about = phone.getConstants();
export const isProvider = about.app === 'provider';
/** StallResto, for the owner of a stall or restaurant. */
export const isOwner = about.app === 'stall';
export const kept = about.kept;
/** `https://host`, without the path that the provider website has. */
export const origin = /^https?:\/\/[^/]+/.exec(about.site)![0];
/** What we keep about people and why. Google Play asks for this page inside the app. */
export const privacyPage = `${origin}/privacy`;

/** `ring`: a job came in. `news`: a notification came in. `phone`: permissions or the push address may have changed. */
export function onPhone(run: (what: 'ring' | 'news' | 'phone') => void) {
  const s = DeviceEventEmitter.addListener('phone', (e: { what: 'ring' | 'news' | 'phone' }) => run(e.what));
  return () => s.remove();
}
export function usePhoneState() {
  const [s, set] = useState<PhoneState | null>(null);
  useEffect(() => {
    let on = true;
    const look = () => { phone.state().then((x) => { if (on) set(x); }, () => {}); };
    look();
    const off = onPhone((w) => { if (w === 'phone') look(); }), a = AppState.addEventListener('change', (x) => { if (x === 'active') look(); });
    return () => { on = false; off(); a.remove(); };
  }, []);
  return s;
}
/** Android shows one question at a time, and drops a second one that comes meanwhile. So they wait for each other. */
let line: Promise<unknown> = Promise.resolve();
const inTurn = <A,>(ask: () => Promise<A>): Promise<A> => { const r = line.then(ask); line = r.catch(() => null); return r; };
/** Android asks at most twice. After that only the settings page can turn it on. */
export async function askNotifications() {
  const p = 'android.permission.POST_NOTIFICATIONS' as Permission;
  const r = await inTurn(() => PermissionsAndroid.request(p)).catch(() => 'never_ask_again');
  if (r === 'never_ask_again' && !(await phone.state()).notifications) phone.allow('notifications');
}
export const mayLocate = async () => (await PermissionsAndroid.check('android.permission.ACCESS_COARSE_LOCATION')) || PermissionsAndroid.check('android.permission.ACCESS_FINE_LOCATION');
/** For accepting a job: where the phone is, if the provider shares that and it is found within a few seconds. */
export const spotNow = async () => (kept.near === '1' && (await mayLocate()) ? (await Promise.race([phone.locate(), new Promise<null>((done) => { setTimeout(() => done(null), 4000); })]).catch(() => null)) ?? {} : {});
/** Asks for permission first. `null` means refused or not found. */
export async function locate() {
  if (!(await mayLocate())) {
    const r = await inTurn(() => PermissionsAndroid.requestMultiple(['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION']));
    if (!Object.values(r).includes('granted')) { if (Object.values(r).includes('never_ask_again')) phone.allow('location'); return null; }
  }
  return phone.locate();
}
export interface Voice { kind: 'heard' | 'final' | 'level' | 'error' | 'spoken' | 'tongue'; text: string; level: number }
export function onVoice(run: (v: Voice) => void) { const s = DeviceEventEmitter.addListener('voice', run); return () => s.remove(); }
/** Asks for the microphone. 'never' means only the settings page can turn it on. */
export async function askMicrophone(): Promise<'yes' | 'no' | 'never'> {
  const r = await inTurn(() => PermissionsAndroid.request('android.permission.RECORD_AUDIO')).catch(() => 'denied');
  return r === 'granted' ? 'yes' : r === 'never_ask_again' ? 'never' : 'no';
}
export const mayListen = () => PermissionsAndroid.check('android.permission.RECORD_AUDIO');
/** Whether the app waits for "Hey Shaan": '1' on, '0' off, nothing until they chose. */
const waiters = new Set<() => void>();
export const setWake = (on: boolean) => { kept.wake = on ? '1' : '0'; phone.keep('wake', kept.wake); waiters.forEach((f) => f()); };
export const useWake = () => useSyncExternalStore((f) => { waiters.add(f); return () => waiters.delete(f); }, () => kept.wake ?? '');
