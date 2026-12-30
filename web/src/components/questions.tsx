import { Plus, X } from '@/components/pictures';
import { useT } from '@/lib/i18n';
import type { Category, GroupField } from '@/lib/types';
import { Button } from './ui/button';
import { Input, Select, Switch } from './ui/fields';

const TYPES: Record<GroupField['type'], string> = { choice: 'Choose one', yesno: 'Yes or no', number: 'Number', text: 'Short text' };
const said = (en: string) => ({ en, te: '', hi: '' });
/** What the customer is asked for a group, or for one item of a stall. */
export function Questions({ value, onChange, errors, parts = [], hint }: { value: GroupField[]; onChange: (v: GroupField[]) => void; errors?: any; parts?: Category[]; hint: string }) {
  const t = useT(), change = (i: number, x: Partial<GroupField>) => onChange(value.map((f, n) => (n === i ? { ...f, ...x } : f)));
  return <div><h3 className="text-sm font-medium">{t('Questions for the customer')}</h3><p className="mb-3 mt-0.5 text-xs text-muted">{hint}</p>
      <div className="space-y-3">{value.map((f, i) => { const bad = errors?.[i]; return <div key={i} className="space-y-3 rounded-[10px] border p-3">
        <div className="flex gap-2"><Input value={f.label.en} maxLength={60} onChange={(e) => change(i, { label: said(e.target.value) })} placeholder={t('Question')} aria-label={t('Question')} /><Button variant="ghost" size="icon" aria-label={t('Remove question')} onClick={() => onChange(value.filter((_, n) => n !== i))}><X /></Button></div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2"><Select className="w-44" value={f.type} onChange={(x) => change(i, { type: x as GroupField['type'] })} options={Object.entries(TYPES).map(([value, l]) => ({ value, label: t(l) }))} aria-label={t('Kind of answer')} /><label className="flex items-center gap-2 text-sm"><Switch checked={f.required} onChange={(x) => change(i, { required: x })} />{t('Must be answered')}</label>{parts.length > 0 && <Select className="w-52" value={parts.some((p) => p.id === f.only) ? f.only! : 'all'} onChange={(x) => change(i, { only: x === 'all' ? null : x })} options={[{ value: 'all', label: t('For everything in it') }, ...parts.map((p) => ({ value: p.id, label: t('Only for {name}', { name: p.name }) }))]} aria-label={t('What is it asked for?')} />}</div>
        {f.type === 'choice' && <div className="space-y-2">{f.options.map((o, n) => <div key={n} className="flex gap-2"><Input value={o.en} maxLength={40} onChange={(e) => change(i, { options: f.options.map((x, m) => (m === n ? said(e.target.value) : x)) })} placeholder={t('Choice {n}', { n: n + 1 })} aria-label={t('Choice {n}', { n: n + 1 })} /><Button variant="ghost" size="icon" aria-label={t('Remove choice')} onClick={() => change(i, { options: f.options.filter((_, m) => m !== n) })}><X /></Button></div>)}{f.options.length < 12 && <Button variant="outline" size="sm" onClick={() => change(i, { options: [...f.options, said('')] })}><Plus />{t('Add choice')}</Button>}</div>}
        {bad && <p className="text-xs text-danger">{t(bad.label?.en?.message ?? bad.options?.message ?? 'Fill in every choice, or remove the empty ones')}</p>}</div>; })}
        {value.length < 8 && <Button variant="outline" size="sm" onClick={() => onChange([...value, { type: 'choice', required: true, label: said(''), options: [said(''), said('')] }])}><Plus />{t('Add question')}</Button>}</div></div>;
}
