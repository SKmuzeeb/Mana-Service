import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from './session';

/** What our Android app tells its pages. `fullScreen` means that a job may cover the lock screen. */
export interface PhoneState { token: string | null; notifications: boolean; fullScreen: boolean }
interface Bridge { postMessage: (m: string) => void; onmessage: ((e: { data: string }) => void) | null }
const bridge = () => (window as unknown as { sevaApp?: Bridge }).sevaApp;
/** An older copy of the app has no bridge, so its pages behave like the website. */
export const linked = !!bridge();
export const tellPhone = (m: { type: 'hello' | 'bye' | 'allow' | 'ring' | 'stop'; [k: string]: unknown }) => bridge()?.postMessage(JSON.stringify(m));

let state: PhoneState | null = null; const watchers = new Set<(s: PhoneState) => void>();
if (linked) bridge()!.onmessage = (e) => { try { state = JSON.parse(e.data) as PhoneState; watchers.forEach((w) => w(state!)); } catch { /* not for us */ } };
export function usePhone() {
  const [s, set] = useState(state);
  useEffect(() => { watchers.add(set); return () => { watchers.delete(set); }; }, []);
  return s;
}
/** Keeps the server informed of where to reach this person, for as long as they are signed in. */
export function PhoneLink() {
  const { user, ready, audience } = useSession(), phone = usePhone(), id = user?.id, token = phone?.token;
  useEffect(() => { if (linked && ready) tellPhone({ type: id ? 'hello' : 'bye' }); }, [id, ready]);
  useEffect(() => { if (id && token) api.put(`/${audience}/me/device`, { token }).catch(() => {}); }, [id, token, audience]);
  return null;
}
