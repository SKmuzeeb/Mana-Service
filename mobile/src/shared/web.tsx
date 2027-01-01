import type { RouteProp } from '@react-navigation/native';
import { useRoute } from '@react-navigation/native';
import { useState } from 'react';
import { ActivityIndicator, Linking, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useI18n } from '../lib/i18n';
import { origin, phone } from '../lib/phone';
import { WifiOff } from '../ui/icons';
import { Button, Empty, Foot, Head } from '../ui/kit';
import { C } from '../ui/theme';
import { useGo, type Pages } from './nav';

/** Opens one of our own pages, such as a bill, inside the app. Nobody is sent to the browser. */
export const useWeb = () => { const nav = useGo(); return (title: string, url: string, paper?: boolean) => nav.navigate('Web', { title, url, paper }); };
/** The page brings its own top and bottom, which the app already has. */
const TIDY = `(function(){var s=document.createElement('style');s.textContent='header.sticky,body footer:not(main footer),nav.fixed,a[href="#main"],.print\\\\:hidden{display:none!important}';document.documentElement.appendChild(s)})();true;`;
export function WebPage() {
  const { title, url, paper } = useRoute<RouteProp<Pages, 'Web'>>().params, { t, lang } = useI18n(), i = useSafeAreaInsets(), [busy, setBusy] = useState(true), [bad, setBad] = useState(false), ours = url.startsWith(`${origin}/`);
  return <View style={{ flex: 1, backgroundColor: C.bg }}><Head title={title} />
    {bad ? <Empty icon={WifiOff} title={t('Could not load this')} action={t('Try again')} onPress={() => { setBusy(true); setBad(false); }} /> : <View style={{ flex: 1 }}><WebView source={{ uri: url }} domStorageEnabled setSupportMultipleWindows={false} style={{ flex: 1, backgroundColor: C.bg, marginBottom: paper ? 0 : i.bottom, opacity: busy ? 0 : 1 }}
      injectedJavaScriptBeforeContentLoaded={ours ? `try{localStorage.setItem('mana-lang',${JSON.stringify(lang)})}catch(e){};true;` : undefined} injectedJavaScript={ours ? TIDY : undefined} onLoadEnd={() => setTimeout(() => setBusy(false), 250)} onError={() => setBad(true)}
      onShouldStartLoadWithRequest={(r) => { if (/^(https?|about):/.test(r.url)) return true; void Linking.openURL(r.url).catch(() => {}); return false; }} />{busy && <ActivityIndicator size="large" color={C.sage} style={{ position: 'absolute', top: 60, alignSelf: 'center' }} />}</View>}
    {paper && !bad && <Foot style={{ flexDirection: 'row', gap: 10 }}><Button kind="line" style={{ flex: 1 }} onPress={() => void Share.share({ message: `${title}: ${url}` })}>{t('Share')}</Button><Button kind="book" disabled={busy} style={{ flex: 1 }} onPress={() => phone.print(title)}>{t('Save as PDF')}</Button></Foot>}
  </View>;
}
