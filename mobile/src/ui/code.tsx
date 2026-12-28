import { View } from 'react-native';
import { ShieldCheck } from './icons';
import { T } from './kit';
import { C, lift, R, row } from './theme';

/** A code that the customer reads out: one to start the work, one to finish it. */
export function CodeCard({ title, code, children }: { title: string; code: string; children: string }) {
  return <View accessible accessibilityLabel={`${title}: ${code.split('').join(' ')}. ${children}`} style={[{ backgroundColor: C.navy, borderRadius: R.xl, padding: 20, gap: 14, borderWidth: 1, borderColor: 'rgba(230,189,118,0.6)', overflow: 'hidden' }, lift]}><View style={{ position: 'absolute', right: -60, top: -80, width: 200, height: 200, borderRadius: 100, borderWidth: 1, borderColor: 'rgba(230,189,118,0.3)' }} />
    <View style={[row, { gap: 8 }]}><ShieldCheck size={22} color={C.goldBright} /><T s="lead" w="semi" color={C.gold}>{title}</T></View>
    <View style={{ flexDirection: 'row', gap: 10 }}>{code.split('').map((x, n) => <View key={n} style={{ flex: 1, height: 64, borderRadius: R.m, backgroundColor: C.glass, borderWidth: 1, borderColor: 'rgba(230,189,118,0.5)', alignItems: 'center', justifyContent: 'center' }}><T mono color={C.white} style={{ fontSize: 30, lineHeight: 38 }}>{x}</T></View>)}</View>
    <T color={C.onNavy}>{children}</T></View>;
}
