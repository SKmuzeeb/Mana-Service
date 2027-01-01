import { Linking, View } from 'react-native';
import { phoneText } from '../lib/format';
import { useConfig } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Kind } from '../lib/types';
import { CircleCheck, CircleEmpty, Mail, Phone, Support, Truck, Wrench, type Icon } from '../ui/icons';
import { Button, Card, Dot, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { Tap } from '../ui/motion';

const KINDS: [Kind, Icon, string, string][] = [['visit', Wrench, 'Service work', 'Repairs, cleaning and other work at homes. You earn from every job.'], ['goods', Truck, 'Deliveries', 'Bring orders from shops to homes. You get a monthly salary.']];
/** Service work or deliveries: one person does one of them. */
export function KindPick({ value, onChange, error }: { value: Kind | null; onChange: (k: Kind) => void; error?: string }) {
  const t = useT();
  return <View accessibilityRole="radiogroup" style={{ gap: 10 }}><T w="semi">{t('What work will you do?')}</T>{KINDS.map(([k, I, name, text]) => { const on = value === k; return <Tap key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t(name)} onPress={() => onChange(k)} style={[row, { gap: 12, padding: 14, borderRadius: R.m, borderWidth: 1.5, borderColor: on ? C.sage : error ? C.bad : C.line, backgroundColor: on ? C.tint : C.white }]}><Dot icon={I} tone="amber" /><View style={{ flex: 1, gap: 1 }}><T s="lead" w="semi" color={C.sage}>{t(name)}</T><T s="small" color={C.soft}>{t(text)}</T></View>{on ? <CircleCheck size={24} color={C.sage} /> : <CircleEmpty size={24} color={C.strong} />}</Tap>; })}
    <T s="small" color={error ? C.bad : C.soft}>{t(error ?? 'After you are approved, only our Admin can change this.')}</T></View>;
}
/** Shown behind the other tab once the work is fixed. */
export function AskAdmin({ kind }: { kind: Kind }) {
  const t = useT(), c = useConfig(), goods = kind === 'goods';
  return <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 28, paddingHorizontal: 20 }}><Dot icon={Support} size={68} tone="amber" />
    <T s="title" w="bold" center>{t(goods ? 'You do deliveries' : 'You do service work')}</T><T color={C.soft} center>{t(goods ? 'To change to service work, please contact our Admin.' : 'To change to deliveries, please contact our Admin.')}</T>
    {!!c?.supportPhone && <Button icon={Phone} style={{ alignSelf: 'stretch' }} onPress={() => void Linking.openURL(`tel:${c.supportPhone}`)}>{`${t('Call')} ${phoneText(c.supportPhone)}`}</Button>}
    {!!c?.supportEmail && <Button kind="line" icon={Mail} style={{ alignSelf: 'stretch' }} onPress={() => void Linking.openURL(`mailto:${c.supportEmail}`)}>{c.supportEmail}</Button>}</Card>;
}
