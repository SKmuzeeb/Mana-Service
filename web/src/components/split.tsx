import { NumberInput, Select } from './ui/fields';
import { useT } from '@/lib/i18n';
import { inr } from '@/lib/utils';

export interface Split { type: string; value: number | null }
export const feeOf = (s: Split, price: number) => Math.min(price, s.type === 'percent' ? Math.round(price * (s.value ?? 0)) / 100 : s.value ?? 0);
/** The two sides of one price. Whichever side is typed, the other follows. */
export function SplitField({ value, onChange, price, error }: { value: Split; onChange: (v: Split) => void; price?: number | null; error?: string }) {
  const t = useT(), percent = value.type === 'percent', whole = percent ? 100 : price ?? null, theirs = value.value == null || whole == null ? null : Math.max(0, Math.round((whole - value.value) * 100) / 100), unit = percent ? { suffix: '%' } : { prefix: '₹' }, base = price ?? 500, fee = feeOf(value, base);
  return <div className="space-y-4"><div className="grid gap-5 sm:grid-cols-3">
    <label className="block text-sm"><span className="mb-1.5 block font-medium">{t('Share by')}</span><Select aria-label={t('Share by')} value={value.type} onChange={(type) => onChange({ type, value: null })} options={[{ value: 'percent', label: t('Percentage') }, { value: 'flat', label: t('Fixed amount') }]} /></label>
    <label className="block text-sm"><span className="mb-1.5 block font-medium">{t('Homiwell keeps')}</span><NumberInput value={value.value} onChange={(n) => onChange({ ...value, value: n })} aria-invalid={error ? true : undefined} {...unit} /></label>
    <label className="block text-sm"><span className="mb-1.5 block font-medium">{t('Provider receives')}</span>{whole == null ? <span className="flex h-control items-center text-muted">{t('The rest')}</span> : <NumberInput value={theirs} onChange={(n) => onChange({ ...value, value: n == null ? null : Math.max(0, Math.round((whole - n) * 100) / 100) })} {...unit} />}</label></div>
    {error && <p role="alert" className="text-xs text-danger">{t(error)}</p>}
    {value.value != null && <div className="overflow-hidden rounded-control border"><div className="flex h-2" aria-hidden><span className="bg-brand" style={{ width: `${base ? ((base - fee) / base) * 100 : 0}%` }} /><span className="flex-1 bg-gold-bright" /></div><p className="tnum flex flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm"><span className="text-muted">{t('On a job of {amount}', { amount: inr(base) })}</span><span>{t('Provider')} <b className="font-semibold">{inr(base - fee)}</b> · Homiwell <b className="font-semibold">{inr(fee)}</b></span></p></div>}</div>;
}
