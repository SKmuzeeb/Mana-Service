import { View } from 'react-native';
import { date } from '../lib/format';
import { useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Ticket } from '../lib/types';
import { useGo } from '../shared/nav';
import { Ticket as TicketIcon } from '../ui/icons';
import { Card, Empty, Failed, Head, Line, Loading, Screen, Status, T } from '../ui/kit';
import { C } from '../ui/theme';
import { KINDS } from './tickets';

/** What they reported, and what we answered. */
export function Tickets() {
  const t = useT(), nav = useGo(), q = useGet<Ticket[]>('/customer/issues');
  return <Screen gap={12} head={<Head title={t('Your tickets')} sub={t('Problems you reported, and our answers')} />} refresh={q.refetch}>{q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading height={110} /> : !q.data.length ? <Empty icon={TicketIcon} title={t('No tickets')}>{t('If something goes wrong, open the booking and tap “Report a problem”.')}</Empty>
    : q.data.map((x) => <Card key={x.id} onPress={x.bookingId ? () => nav.navigate('Booking', { id: x.bookingId! }) : undefined} style={{ gap: 8 }}><View style={{ gap: 6 }}><T s="small" w="semi" color={C.bronze}>{t(KINDS.find(([k]) => k === x.kind)?.[1] ?? 'Something else')}</T><Status value={x.status === 'in_progress' ? 'looking' : x.status} /></View><T s="lead" w="semi">{x.subject}</T><T s="small" color={C.soft}>{[x.serviceName, x.bookingCode && `#${x.bookingCode}`, date(x.createdAt)].filter(Boolean).join(' • ')}</T>{!!x.resolution && <><Line style={{ marginVertical: 2 }} /><T s="small" w="semi" color={C.sage}>{t('Our answer')}</T><T>{x.resolution}</T></>}</Card>)}</Screen>;
}
