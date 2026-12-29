import { View } from 'react-native';
import { inr, qty } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Item } from '../lib/types';
import { Card, H, Photo, T } from '../ui/kit';
import { C, row } from '../ui/theme';

/** Everything in one order, with how much of it and what they chose. */
export function Items({ list, title, prices }: { list?: Item[]; title: string; prices?: boolean }) {
  const t = useT();
  if (!list?.length) return null;
  return <Card style={{ gap: 12 }}><H>{t(title)}</H>{list.map((x, n) => <View key={x.serviceId} style={[row, { gap: 12, borderTopWidth: n ? 1 : 0, borderColor: C.line, paddingTop: n ? 12 : 0 }]}><Photo src={x.thumbnailUrl} icon={x.icon} style={{ width: 52, height: 52 }} />
    <View style={{ flex: 1, gap: 2 }}><T w="semi">{x.name}</T>{x.details.map((d) => <T key={d.label} s="small" color={C.soft}>{`${d.label.replace(/[?:]$/, '')}: ${d.value}`}</T>)}</View>
    <View style={{ alignItems: 'flex-end', gap: 2 }}><T w="bold" color={C.navy}>{qty(x.quantity, x.unit, t)}</T>{prices && list.length > 1 && <T s="small" color={C.soft}>{inr(x.price)}</T>}</View></View>)}</Card>;
}
