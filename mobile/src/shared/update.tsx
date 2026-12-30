// An old version cannot be used any more: the new one is fetched inside the app, and Android's install screen opens over it. Copies from Google Play are updated by Play itself.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DeviceEventEmitter, Image, Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { useT } from '../lib/i18n';
import { about, isOwner, phone } from '../lib/phone';
import { Button, Notice, T } from '../ui/kit';
import { Brand } from '../ui/logo';
import { pictures, welcome } from '../ui/pictures';
import { Shade } from '../ui/slides';
import { C, R } from '../ui/theme';
import { go } from './nav';

interface Latest { build: { version: string; versionCode?: number; bytes: number } | null }
/** The new version, if there is one. */
function useUpdate() {
  // Google Play knows best what it can give to this phone. Our own list can be ahead of it while Google still reviews an update.
  const play = useQuery({ queryKey: ['/public/play-update'], queryFn: () => phone.playUpdate(false).catch(() => false), enabled: about.store, staleTime: 10 * 60_000, refetchOnWindowFocus: 'always' });
  const own = useQuery({ queryKey: ['/public/apps'], queryFn: () => api.get<Latest>(`/public/apps/${about.app}`), enabled: !about.store, staleTime: 5 * 60_000, refetchInterval: 30 * 60_000 }), b = own.data?.build;
  return about.store ? (play.data ? { build: 0, bytes: 0, again: play.refetch } : null) : b?.versionCode && b.versionCode > about.build ? { build: b.versionCode, bytes: b.bytes, again: own.refetch } : null;
}
/** Nobody is interrupted while they book, pay or finish a job. It comes right after. */
const working = () => go.isReady() && ['Book', 'Pay', 'Job', 'Dish', 'Shop'].includes(go.getCurrentRoute()?.name ?? '');

export function UpdateGate() {
  const t = useT(), i = useSafeAreaInsets(), u = useUpdate(), [open, setOpen] = useState(false), [percent, setPercent] = useState<number | null>(null), [failed, setFailed] = useState(false), any = !!u;
  useEffect(() => { if (!any) { setOpen(false); return; } const look = () => { if (!working()) setOpen(true); }, h = setInterval(look, 1000); return () => clearInterval(h); }, [any]);
  useEffect(() => { const s = DeviceEventEmitter.addListener('update', (p: number) => setPercent(p)); return () => s.remove(); }, []);
  if (!u) return null;
  const busy = percent !== null;
  const update = async () => {
    if (about.store) { setFailed(!(await phone.playUpdate(true).catch(() => false))); return; }
    setFailed(false); setPercent(0);
    const ok = await phone.update(u.build, u.bytes).catch(() => false);
    setPercent(null); setFailed(!ok);
  };
  return <Modal visible={open} statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => {}}><View style={{ flex: 1, backgroundColor: C.navy }}>
    <View style={{ flex: 1, overflow: 'hidden' }}><Image source={about.app === 'provider' ? pictures.repairs : welcome} resizeMode="cover" fadeDuration={0} style={{ width: '100%', height: '100%', position: 'absolute' }} /><Shade start={0.3} from={0.25} /><View style={{ position: 'absolute', left: 24, top: i.top + 20 }}><Brand /></View></View>
    <View style={{ paddingHorizontal: 24, paddingBottom: i.bottom + 24, gap: 14 }} accessibilityLiveRegion="polite">
      <T s="huge" w="bold" color={C.white} accessibilityRole="header">{t(isOwner ? 'A new StallResto is ready' : 'A new Homiwell is ready')}</T><T s="lead" color={C.onNavy}>{t('Please update to continue. It takes about a minute, and you stay signed in.')}</T>
      {!about.store && !busy && !failed && <T s="small" color={C.onNavy}>{t('Your phone asks before it installs. The first time, turn on “Allow from this source”. At the end, tap Open.')}</T>}
      {failed && <Notice tone="red">{t('The update could not be downloaded. Please check your internet and try again.')}</Notice>}
      {busy ? <View style={{ gap: 8, paddingVertical: 12 }}><View style={{ height: 8, borderRadius: 4, backgroundColor: C.glass, overflow: 'hidden' }}><View style={{ height: 8, borderRadius: 4, width: `${percent}%`, backgroundColor: C.goldBright }} /></View><T s="small" color={C.gold}>{`${t('Downloading')} ${percent}%`}</T></View>
        : <Button kind="gold" next onPress={() => void update()} style={{ borderRadius: R.m }}>{t(failed ? 'Try again' : 'Update now')}</Button>}
    </View></View></Modal>;
}
