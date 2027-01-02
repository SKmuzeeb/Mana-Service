import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ago } from '../lib/format';
import { useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { origin } from '../lib/phone';
import { MapPin } from '../ui/icons';
import { Card, Dot, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';

export interface Live { live: boolean; name?: string; home?: { latitude: number; longitude: number } | null; here?: { latitude: number; longitude: number; at: string } | null; km?: number | null; minutes?: number | null }
/** The person who is coming, on a map inside the app. The map page only draws: this app asks for the place and hands it over. */
export function LiveMap({ id }: { id: string }) {
  const t = useT(), { data: d } = useGet<Live>(`/customer/bookings/${id}/live`, {}, { every: 7000 }), web = useRef<WebView>(null), [ready, setReady] = useState(false), [bad, setBad] = useState(false), here = d?.here, home = d?.home, show = JSON.stringify({ here, home, name: d?.name });
  useEffect(() => { if (ready) web.current?.injectJavaScript(`window.show&&window.show(${show});true;`); }, [ready, show]);
  if (!d?.live) return null;
  return <Card style={{ padding: 0, overflow: 'hidden', borderRadius: R.xl }}>{(here || home) && !bad && <View style={{ height: 250, backgroundColor: C.mid }}><WebView ref={web} source={{ uri: `${origin}/live-map.html` }} onLoadEnd={() => setReady(true)} onError={() => setBad(true)} nestedScrollEnabled setSupportMultipleWindows={false} style={{ flex: 1, backgroundColor: C.mid }} onShouldStartLoadWithRequest={(r) => r.url.startsWith(`${origin}/live-map.html`)} /></View>}
    <View accessibilityLiveRegion="polite" style={[row, { gap: 14, padding: 16 }]}><Dot icon={MapPin} tone="amber" size={48} /><View style={{ flex: 1 }}>{here ? <><T s="title">{d.minutes != null ? t('About {n} min away', { n: d.minutes }) : t('{name} is on the way', { name: d.name ?? '' })}</T><T s="small" color={C.soft}>{[d.km != null && t('{n} km from you', { n: d.km }), ago(here.at, t)].filter(Boolean).join(' • ')}</T></> : <><T s="lead">{t('{name} is on the way', { name: d.name ?? '' })}</T><T s="small" color={C.soft}>{t('The map shows them as soon as their phone shares its place.')}</T></>}</View></View></Card>;
}
