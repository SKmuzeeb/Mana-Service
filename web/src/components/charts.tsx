import { useState, type ReactNode } from 'react';
import { Table2 } from '@/components/pictures';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useT } from '@/lib/i18n';
import { cn, num } from '@/lib/utils';
import { Button } from './ui/button';
import { Tip } from './ui/overlays';

export const NAVY = '#0A7790', GOLD = '#B9771F'; // checked together for colour-blind readers
export interface Series { key: string; label: string; color: string }
type Row = Record<string, any>;
const axis = { tick: { fill: '#5f5d58', fontSize: 11.5 }, axisLine: false, tickLine: false } as const;

function Bubble({ active, payload, label, series, x, y }: any) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-pop"><div className="mb-1 text-muted">{x(label)}</div>{series.map((s: Series) => <div key={s.key} className="flex items-center gap-2"><span className="size-2 rounded-[2px]" style={{ background: s.color }} /><span>{s.label}</span><span className="tnum ml-auto pl-4 font-semibold">{y(payload[0].payload[s.key])}</span></div>)}</div>;
}
/** Chart with a table view of the same numbers, so nothing depends on seeing colour or hovering. */
export function Chart({ data, series, x, y = num, axisY = y, kind = 'area', height = 240, action }: { data: Row[]; series: Series[]; x: (v: string) => string; y?: (n: number) => string; axisY?: (n: number) => string; kind?: 'area' | 'bar'; height?: number; action?: ReactNode }) {
  const t = useT(); const [table, setTable] = useState(false);
  const shared = { data, margin: { top: 8, right: 8, bottom: 0, left: 0 } };
  const parts = <><CartesianGrid vertical={false} stroke="#ece7de" /><XAxis dataKey="period" tickFormatter={x} minTickGap={36} tickMargin={10} {...axis} /><YAxis tickFormatter={axisY} allowDecimals={false} width={48} {...axis} /><Tooltip cursor={kind === 'bar' ? { fill: '#f6f3ef' } : { stroke: '#c9d3cb' }} content={<Bubble series={series} x={x} y={y} />} isAnimationActive={false} /></>;
  return <div>
    <div className="mb-3 flex min-h-8 items-center gap-4 text-xs text-muted">{series.length > 1 && series.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</span>)}<span className="ml-auto flex items-center gap-2">{action}<Tip label={t(table ? 'Show chart' : 'Show as table')}><Button variant="ghost" size="iconSm" aria-pressed={table} aria-label={t(table ? 'Show chart' : 'Show as table')} onClick={() => setTable(!table)} className={cn(table && 'bg-brand-soft text-brand')}><Table2 /></Button></Tip></span></div>
    {table ? <div className="overflow-y-auto rounded-lg border" style={{ height }}><table className="w-full text-xs"><thead className="sticky top-0 bg-canvas text-muted"><tr><th className="px-3 py-2 text-left font-medium">{t('Period')}</th>{series.map((s) => <th key={s.key} className="px-3 py-2 text-right font-medium">{s.label}</th>)}</tr></thead><tbody>{data.map((r) => <tr key={r.period} className="border-t"><td className="px-3 py-1.5">{x(r.period)}</td>{series.map((s) => <td key={s.key} className="tnum px-3 py-1.5 text-right">{y(r[s.key])}</td>)}</tr>)}</tbody></table></div>
      : <div style={{ height }} role="img" aria-label={series.map((s) => s.label).join(', ')}><ResponsiveContainer width="100%" height="100%">{kind === 'area'
        ? <AreaChart {...shared}>{parts}{series.map((s) => <Area key={s.key} dataKey={s.key} type="monotone" stroke={s.color} strokeWidth={2} fill={s.color} fillOpacity={0.08} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />)}</AreaChart>
        : <BarChart {...shared} barGap={2} barCategoryGap="28%">{parts}{series.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />)}</BarChart>}</ResponsiveContainer></div>}
  </div>;
}
/** Ranked bars drawn in HTML: names stay readable and every value is written out. */
export function RankBars({ items, format = num }: { items: { id: string; label: ReactNode; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return <ul className="space-y-3">{items.map((i) => <li key={i.id}><div className="mb-1.5 flex justify-between gap-4"><span className="min-w-0 truncate">{i.label}</span><span className="tnum font-medium">{format(i.value)}</span></div><div className="h-1.5 rounded-full bg-hover"><div className="h-full rounded-full bg-brand" style={{ width: `${(i.value / max) * 100}%` }} /></div></li>)}</ul>;
}
