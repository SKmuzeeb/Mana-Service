import { useEffect, useRef } from 'react';
import { MapPin } from '@/components/pictures';
import { useGet } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ago } from '@/lib/utils';

interface Live { live: boolean; name?: string; home?: { latitude: number; longitude: number } | null; here?: { latitude: number; longitude: number; at: string } | null; km?: number | null; minutes?: number | null }
/** The person who is coming, on a map. The map page only draws: this page asks for the place and hands it over. */
export function LiveMap({ id }: { id: string }) {
  const t = useT(), { data: d } = useGet<Live>(`/customer/bookings/${id}/live`, { refetchInterval: 7000, staleTime: 0 }), frame = useRef<HTMLIFrameElement>(null), last = useRef<unknown>(null);
  const tell = () => frame.current?.contentWindow?.postMessage({ map: last.current }, location.origin);
  useEffect(() => { last.current = { here: d?.here, home: d?.home }; tell(); }, [d]);
  useEffect(() => { const ready = (e: MessageEvent) => { if (e.origin === location.origin && (e.data as { mapReady?: boolean } | null)?.mapReady) tell(); }; window.addEventListener('message', ready); return () => window.removeEventListener('message', ready); }, []);
  if (!d?.live) return null;
  return <section className="overflow-hidden rounded-panel border">{(d.here || d.home) && <iframe ref={frame} src={`${import.meta.env.BASE_URL}live-map.html`} title={t('Map')} onLoad={tell} className="block h-[300px] w-full border-0 bg-canvas" />}
    <div role="status" className="flex items-center gap-4 p-5"><span className="grid size-12 shrink-0 place-items-center rounded-full bg-sand text-bronze"><MapPin className="size-6" /></span><div><p className="text-xl font-semibold">{d.here && d.minutes != null ? t('About {n} min away', { n: d.minutes }) : t('{name} is on the way', { name: d.name ?? '' })}</p><p className="text-sm text-muted">{d.here ? [d.km != null && t('{n} km from you', { n: d.km }), ago(d.here.at)].filter(Boolean).join(' · ') : t('The map shows them as soon as their phone shares its place.')}</p></div></div></section>;
}
