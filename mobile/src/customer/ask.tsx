import { View } from 'react-native';
import { qty } from '../lib/format';
import { useT } from '../lib/i18n';
import type { Ask, Pricing } from '../lib/types';
import { Minus, Plus } from '../ui/icons';
import { Chip, Field, IconButton, Input, Slot, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';

const near = (n: number) => Math.round(n * 1000) / 1000;
/** More or less, in the steps our office chose: 250 gram, 500 gram, 1 kg. */
export function Amount({ p, value, onChange }: { p: Pricing; value: number; onChange: (n: number) => void }) {
  const t = useT(), step = p.step ?? 1, min = p.minQuantity ?? step, max = p.maxQuantity ?? 100, quick = [...new Set([min, near(min + step), near(min + 3 * step), near(min + 7 * step)])].filter((n) => n <= max);
  return <View style={{ gap: 12 }}><View style={[row, { justifyContent: 'space-between', backgroundColor: C.sandLight, borderWidth: 1, borderColor: '#EADBCA', borderRadius: R.l, padding: 10 }]}><IconButton icon={Minus} label={t('Less')} bg={C.white} color={C.navy} disabled={value <= min} onPress={() => onChange(near(Math.max(min, value - step)))} /><T s="big" w="bold" color={C.navy} center fit accessibilityLiveRegion="polite" style={{ flex: 1, marginHorizontal: 8 }}>{qty(value, p.unit, t)}</T><IconButton icon={Plus} label={t('More')} bg={C.navy} color={C.white} disabled={value + step > max + 1e-9} onPress={() => onChange(near(value + step))} /></View>
    {quick.length > 2 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{quick.map((n) => <Chip key={n} on={n === value} onPress={() => onChange(n)}>{qty(n, p.unit, t)}</Chip>)}</View>}</View>;
}
/** The questions our office wrote for this group. */
export const Questions = ({ list, value, onChange, tried }: { list: Ask[]; value: Record<string, string>; onChange: (v: Record<string, string>) => void; tried: boolean }) => {
  const t = useT();
  return <>{list.map((q) => { const v = value[q.key] ?? '', put = (x: string) => onChange({ ...value, [q.key]: x }), error = tried && q.required && !v.trim() ? 'Please answer this' : undefined;
    if (q.type === 'text' || q.type === 'number') return <Input key={q.key} name={q.label} need={q.required} error={error} maxLength={q.type === 'number' ? 10 : 200} keyboardType={q.type === 'number' ? 'decimal-pad' : 'default'} value={v} onChangeText={put} />;
    return <Field key={q.key} name={q.label} need={q.required} error={error}>{q.type === 'yesno' ? <View style={{ flexDirection: 'row', gap: 8 }}>{[['yes', 'Yes'], ['no', 'No']].map(([k, l]) => <Slot key={k} on={v === k} onPress={() => put(k!)}>{t(l!)}</Slot>)}</View> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{q.options.map((o) => <Chip key={o.value} on={v === o.value} onPress={() => put(v === o.value && !q.required ? '' : o.value)}>{o.label}</Chip>)}</View>}</Field>; })}</>;
};
