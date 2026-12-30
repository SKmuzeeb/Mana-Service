import { Copy, Download, ExternalLink, Printer, Wifi } from '@/components/pictures';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge, ErrorState, Info, PageHead, Panel, Skeleton } from '@/components/ui/display';
import { FormField } from '@/components/form-field';
import { Input } from '@/components/ui/fields';
import { FormProvider } from 'react-hook-form';
import { api } from '@/lib/api';
import { useApiForm, useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { dateTime } from '@/lib/utils';

interface AppInfo { app: 'customer' | 'provider' | 'stall'; page: string; site: string; local: boolean; storeUrl: string; build: { version: string; versionCode: number; bytes: number; builtAt: string; opens: string } | null }
const TEXT = {
  customer: { name: 'Homiwell', title: 'Customer app', about: 'For people who book services.', poster: 'Book home services from your phone' },
  provider: { name: 'Homiwell Provider', title: 'Provider app', about: 'For professionals who do the jobs.', poster: 'Get jobs on your phone' },
  stall: { name: 'StallResto', title: 'StallResto app', about: 'For owners of stalls and restaurants.', poster: 'Sell from your stall or restaurant' },
};
export default function Apps() {
  const t = useT(), { data, error, refetch } = useGet<AppInfo[]>('/admin/apps');
  return <><PageHead title={t('Mobile apps')} description={t('Scan or print these codes so people can install the Android apps.')} />
    {error ? <ErrorState error={error} retry={refetch} /> : !data ? <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-120 rounded-panel" /><Skeleton className="h-120 rounded-panel" /></div> : <>
      {data.some((a) => a.local) && <div className="mb-5 flex items-start gap-3 rounded-panel bg-warn-soft p-4 text-sm text-warn"><Wifi className="mt-0.5 size-5 shrink-0" /><p><span className="font-semibold">{t('Test addresses.')}</span> {t('These codes work only for phones on the same Wi-Fi as this computer. Print them after the websites are online.')}</p></div>}
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">{data.map((a) => <AppCard key={a.app} a={a} />)}</div><StoreLinks /></>}</>;
}
function AppCard({ a }: { a: AppInfo }) {
  const t = useT(), x = TEXT[a.app], big = useRef<HTMLCanvasElement>(null);
  const save = () => Object.assign(document.createElement('a'), { href: big.current!.toDataURL('image/png'), download: `${a.app}-app-qr.png` }).click();
  const copy = () => (navigator.clipboard?.writeText(a.page) ?? Promise.reject()).then(() => toast.success(t('Link copied')), () => toast.error(t('Could not copy. Select the link and copy it.')));
  const stale = a.build && !a.storeUrl && a.build.opens !== a.site;
  return <Panel className="p-6"><div className="flex items-start justify-between gap-4"><div><h2 className="text-base font-semibold">{t(x.title)}</h2><p className="text-muted">{t(x.about)}</p></div>{a.storeUrl ? <Badge tone="green">{t('On Google Play')}</Badge> : a.build ? <Badge tone="green">{t('Ready')}</Badge> : <Badge tone="amber">{t('Not built yet')}</Badge>}</div>
    <div className="mt-5 flex justify-center rounded-[10px] bg-brand-soft p-6"><div className="rounded-[10px] bg-white p-4"><QRCodeSVG value={a.page} size={208} level="M" fgColor="#0f1e3a" title={`${t(x.title)}: ${a.page}`} /></div></div>
    <a href={a.page} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-1.5 text-brand hover:underline [overflow-wrap:anywhere]">{a.page}<ExternalLink className="size-3.5 shrink-0" /></a>
    <div className="mt-4 flex flex-wrap gap-2 *:grow"><Button variant="outline" onClick={copy}><Copy />{t('Copy link')}</Button><Button variant="outline" onClick={save}><Download />{t('Save image')}</Button><Button variant="outline" onClick={() => print_(a, t(x.poster), t('Scan with your phone camera'), big.current!.toDataURL('image/png'))}><Printer />{t('Print')}</Button></div>
    <dl className="mt-5 border-t pt-2">{a.build ? <><Info label={t('Version')}><span className="tnum">{a.build.version} ({a.build.versionCode})</span></Info><Info label={t('Size')}><span className="tnum">{(a.build.bytes / 1048576).toFixed(1)} MB</span></Info><Info label={t('Built')}>{dateTime(a.build.builtAt)}</Info></> : <p className="py-2.5 text-muted">{t('Run “npm run apps” on this computer to build it.')}</p>}</dl>
    {stale && <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">{t('This app was built for {old}, but the website is now at {now}. Run “npm run apps” to rebuild it.', { old: a.build!.opens, now: a.site })}</p>}
    <div className="hidden"><QRCodeCanvas ref={big} value={a.page} size={1200} level="M" marginSize={4} /></div></Panel>;
}
/** One A4 poster in its own hidden frame, so the rest of the console is not printed. */
function print_(a: AppInfo, headline: string, how: string, qr: string) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.setAttribute('aria-hidden', 'true'); document.body.append(f);
  const d = f.contentDocument!, el = (tag: string, css: string, text = '') => { const e = d.createElement(tag); e.style.cssText = css; e.textContent = text; d.body.append(e); return e; };
  const page = d.createElement('style'); page.textContent = '@page{size:A4;margin:20mm}'; d.head.append(page);
  d.body.style.cssText = 'margin:0;text-align:center;font-family:"Plus Jakarta Sans Variable","Anek Telugu Variable","Anek Devanagari Variable",system-ui,sans-serif;color:#0f1e3a';
  const logo = el('img', 'display:block;margin:10mm auto 0;height:26mm') as HTMLImageElement; el('h1', 'margin:6mm 0 10mm;font-size:32pt;line-height:1.2', headline);
  const img = el('img', 'width:110mm;height:110mm') as HTMLImageElement; el('p', 'margin:8mm 0 2mm;font-size:18pt', how); el('p', 'margin:0;font-size:12pt;color:#5f5d58', a.page);
  logo.src = `${import.meta.env.BASE_URL}logo.svg`; img.src = qr;
  void Promise.allSettled([logo.decode(), img.decode()]).then(() => { f.contentWindow!.onafterprint = () => f.remove(); f.contentWindow!.focus(); f.contentWindow!.print(); });
}
function StoreLinks() { const { data } = useGet<any>('/admin/settings'); return data ? <StoreForm data={data} /> : null; }
function StoreForm({ data }: { data: any }) {
  const t = useT(), { form, onSubmit, pending } = useApiForm<any>(null, { customerStoreUrl: data.customerStoreUrl, providerStoreUrl: data.providerStoreUrl }, (v) => api.put('/admin/settings', { ...data, ...v }), { success: 'Google Play links saved', onSuccess: () => form.reset(form.getValues()) });
  return <FormProvider {...form}><form onSubmit={onSubmit} className="mt-5"><Panel className="p-6"><h2 className="text-base font-semibold">{t('Google Play links')}</h2><p className="mt-0.5 text-muted">{t('Add these once the apps are on Google Play. The same QR codes will then open the store, so nothing needs reprinting.')}</p>
    <div className="mt-5 grid gap-5 sm:grid-cols-2"><FormField name="customerStoreUrl" label={t('Customer app')}>{(f, a) => <Input {...a} {...f} type="url" placeholder="https://play.google.com/store/apps/details?id=…" />}</FormField><FormField name="providerStoreUrl" label={t('Provider app')}>{(f, a) => <Input {...a} {...f} type="url" placeholder="https://play.google.com/store/apps/details?id=…" />}</FormField></div>
    <Button type="submit" className="mt-5" loading={pending} disabled={!form.formState.isDirty}>{t('Save links')}</Button></Panel></form></FormProvider>;
}
