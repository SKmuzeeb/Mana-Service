import { Printer, ReceiptText } from '@/components/pictures';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, Empty, ErrorState } from '@/components/ui/display';
import { Logo } from '@/components/logo';
import { ApiError } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import { cn, date, inr, phoneText } from '@/lib/utils';
import { LanguageMenu } from '@/public/shell';
import { useTitle } from '~/lib/site';

interface Bill {
  number: string; code: string; issuedAt: string; date: string; provider: string | null; service: string; items?: { name: string; price: number | null }[]; price: number; discount: number; doorstepFee?: number; gstPercent?: number; gst?: number; offer: string | null; total: number; paid: number; refunded: number;
  business: { name: string; address: string; phone: string; email: string; gstin: string }; customer: { name: string; address: string }; payments: { kind: 'payment' | 'refund'; amount: number; method: string; reference: string; at: string }[];
}
const METHODS: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', bank_transfer: 'Bank transfer', gateway: 'Online payment' };
const Row = ({ name, children, strong }: { name: string; children: string; strong?: boolean }) => <div className={cn('flex justify-between gap-6 py-1.5 text-sm', strong && 'mt-1.5 border-t-2 border-brand pt-3 text-lg font-semibold')}><dt className={strong ? '' : 'text-muted'}>{name}</dt><dd className="tnum">{children}</dd></div>;

/** A bill on one sheet, ready to print or to save as a PDF. It opens for whoever has the link, so it works from the email too. */
export default function BillPage() {
  const { token } = useParams(), { t, lang } = useI18n(), { data: b, error, refetch } = useGet<Bill>(`/public/bills/${token}?lang=${lang}`);
  useTitle(b ? `${t('Bill')} ${b.number}` : t('Bill'));
  return <div className="min-h-dvh bg-canvas px-4 py-6 print:bg-white print:p-0">
    <div className="mx-auto mb-4 flex max-w-[720px] flex-wrap items-center justify-between gap-3 print:hidden"><Link to="/" aria-label="Homiwell"><Logo height={34} /></Link><div className="flex items-center gap-1"><LanguageMenu />{b && <Button onClick={() => print()}><Printer />{t('Print or save as PDF')}</Button>}</div></div>
    <main className="mx-auto max-w-[720px] overflow-hidden rounded-panel border bg-white print:max-w-none print:rounded-none print:border-0">
      {error && !b ? error instanceof ApiError && error.status === 404 ? <Empty icon={<ReceiptText />} title={t('We could not find this bill')}>{t('The link may be old or mistyped.')}</Empty> : <ErrorState error={error} retry={() => refetch()} /> : !b ? <div className="p-6"><DetailSkeleton /></div> : <>
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-gold bg-brand p-6 text-white [print-color-adjust:exact] sm:p-8">
          <div className="min-w-0"><p className="text-2xl font-semibold tracking-tight">{b.business.name}</p><div className="mt-2 space-y-0.5 text-sm text-white/80">{b.business.address && <p className="max-w-xs">{b.business.address}</p>}{b.business.phone && <p>{phoneText(b.business.phone)}</p>}{b.business.email && <p>{b.business.email}</p>}{b.business.gstin && <p>GSTIN: {b.business.gstin}</p>}</div></div>
          <div className="sm:text-right"><p className="text-sm uppercase tracking-[0.14em] text-gold">{t('Bill')}</p><p className="tnum mt-1 text-xl font-semibold">{b.number}</p><p className="mt-1 text-sm text-white/80">{date(b.issuedAt)}</p></div></header>
        <div className="p-6 sm:p-8">
          <div className="grid gap-6 sm:grid-cols-2"><div><p className="text-xs text-muted">{t('Bill to')}</p><p className="mt-1 font-semibold">{b.customer.name}</p>{b.customer.address && <p className="mt-0.5 text-sm text-ink-soft">{b.customer.address}</p>}</div>
            <div className="text-sm"><Row name={t('Booking')}>{b.code}</Row><Row name={t('Date of the work')}>{date(b.date)}</Row>{b.provider && <Row name={t('Work done by')}>{b.provider}</Row>}</div></div>
          <table className="mt-8 w-full text-sm"><thead><tr className="border-b-2 border-brand text-left"><th className="pb-2 font-semibold">{t('Service')}</th><th className="pb-2 text-right font-semibold">{t('Amount')}</th></tr></thead><tbody>{(b.items?.length ? b.items : [{ name: b.service, price: b.price }]).map((x) => <tr key={x.name} className="border-b"><td className="py-3.5 pr-4 text-base">{x.name}</td><td className="tnum py-3.5 text-right text-base">{x.price == null ? '' : inr(x.price)}</td></tr>)}</tbody></table>
          <dl className="ml-auto mt-3 max-w-xs">{!!b.items?.length && b.discount > 0 && <Row name={t('Price')}>{inr(b.price)}</Row>}{b.discount > 0 && <Row name={`${t('Discount')}${b.offer ? ` (${b.offer})` : ''}`}>{`−${inr(b.discount)}`}</Row>}{!!b.doorstepFee && <Row name={t('Doorstep cost')}>{inr(b.doorstepFee)}</Row>}{!!b.gst && <Row name={t('GST ({n}%)', { n: b.gstPercent ?? 0 })}>{inr(b.gst)}</Row>}<Row name={t('Total')} strong>{inr(b.total)}</Row></dl>
          <section className="mt-8 rounded-panel bg-canvas p-5 [print-color-adjust:exact]"><h2 className="text-sm font-semibold">{t('Payments')}</h2><ul className="mt-2 divide-y text-sm">{b.payments.map((p, i) => <li key={i} className="flex justify-between gap-4 py-2"><span>{t(p.kind === 'refund' ? 'Refund' : METHODS[p.method] ?? p.method)}<span className="block text-xs text-muted">{date(p.at)}{p.reference && ` · ${p.reference}`}</span></span><span className="tnum">{p.kind === 'refund' && '−'}{inr(p.amount)}</span></li>)}</ul>
            <p className="mt-2 border-t pt-3 text-sm font-semibold">{b.refunded > 0 ? t('Paid {paid}, refunded {refunded}', { paid: inr(b.paid), refunded: inr(b.refunded) }) : t('Paid in full. Thank you!')}</p></section>
          <p className="mt-6 text-xs text-muted">{t('This bill was made by computer and needs no signature.')}</p>
        </div></>}
    </main></div>;
}
