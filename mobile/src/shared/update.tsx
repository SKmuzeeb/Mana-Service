// "Update available": the new version is fetched inside the app, and Android's install screen opens over it.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DeviceEventEmitter, Linking, View } from 'react-native';
import { api, audience } from '../lib/api';
import { useT } from '../lib/i18n';
import { about, kept, phone } from '../lib/phone';
import { Button, Notice, Sheet, T } from '../ui/kit';
import { C } from '../ui/theme';
import { go } from './nav';

interface Latest { storeUrl: string; build: { version: string; versionCode?: number; bytes: number } | null }
/** The new version, if there is one. */
export function useUpdate() {
  const { data } = useQuery({ queryKey: ['/public/apps'], queryFn: () => api.get<Latest>(`/public/apps/${audience}`), staleTime: 30 * 60_000 });
  return data?.build?.versionCode && data.build.versionCode > about.build && (!about.store || data.storeUrl) ? { build: data.build.versionCode, bytes: data.build.bytes, storeUrl: data.storeUrl } : null;
}
const DAY = 24 * 3600_000;
/** Never in the way of a booking or a payment. "Later" is good for a day. */
const quiet = (build: number) => { const [b, at] = (kept.later ?? '').split(':').map(Number); return (b === build && Date.now() - at! < DAY) || (go.isReady() && ['Book', 'Pay', 'Job'].includes(go.getCurrentRoute()?.name ?? '')); };

let ask: (() => void) | null = null;
/** From the account page. */
export const askUpdate = () => ask?.();
export function UpdateSheet() {
  const t = useT(), u = useUpdate(), build = u?.build, [open, setOpen] = useState(false), [percent, setPercent] = useState<number | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { ask = () => setOpen(true); return () => { ask = null; }; }, []);
  useEffect(() => { if (!build) return; const h = setTimeout(() => { if (!quiet(build)) setOpen(true); }, 1500); return () => clearTimeout(h); }, [build]);
  useEffect(() => { const s = DeviceEventEmitter.addListener('update', (p: number) => setPercent(p)); return () => s.remove(); }, []);
  if (!u) return null;
  const busy = percent !== null;
  const later = () => { kept.later = `${u.build}:${Date.now()}`; phone.keep('later', kept.later); setOpen(false); };
  const update = async () => {
    if (about.store) { void Linking.openURL(u.storeUrl); return; }
    setFailed(false); setPercent(0);
    const ok = await phone.update(u.build, u.bytes).catch(() => false);
    setPercent(null); setFailed(!ok);
  };
  return <Sheet open={open} onClose={busy ? () => setOpen(false) : later} title={t('Update available')} footer={<><Button busy={busy} onPress={() => void update()}>{t(failed ? 'Try again' : 'Update')}</Button>{!busy && <Button kind="line" onPress={later}>{t('Later')}</Button>}</>}><View style={{ gap: 14 }}>
    <T color={C.soft}>{t('A new version of Homiwell is ready. You stay signed in.')}</T>
    {!about.store && <T color={C.soft}>{t('Your phone asks before it installs. The first time, turn on “Allow from this source”. At the end, tap Open.')}</T>}
    {busy && <View style={{ gap: 6 }} accessibilityLiveRegion="polite"><View style={{ height: 8, borderRadius: 4, backgroundColor: C.mid, overflow: 'hidden' }}><View style={{ height: 8, width: `${percent}%`, backgroundColor: C.navy }} /></View><T s="small" color={C.soft}>{`${t('Downloading')} ${percent}%`}</T></View>}
    {failed && <Notice tone="red">{t('The update could not be downloaded. Please check your internet and try again.')}</Notice>}
  </View></Sheet>;
}
