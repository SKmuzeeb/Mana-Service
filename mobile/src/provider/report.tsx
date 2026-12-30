import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { api } from '../lib/api';
import { date } from '../lib/format';
import { useAction, useGet } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { JobDetail, Ticket } from '../lib/types';
import { useGo } from '../shared/nav';
import { Support, CircleAlert, IndianRupee, MapPin, Phone, ShieldCheck, Smartphone, Tag, Ticket as TicketIcon, type Icon } from '../ui/icons';
import { Button, Card, Dot, Empty, Failed, Field, H, Head, Input, Line, Loading, Notice, Screen, Sheet, Status, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';

const KINDS: [string, string, Icon][] = [['no_answer', 'Customer is not responding', Phone], ['low_price', 'Customer wants to pay less', Tag], ['behaviour', 'Customer misbehaved', ShieldCheck], ['address', 'Wrong address or work', MapPin], ['payment', 'Problem with payment', IndianRupee], ['app', 'Problem with the app', Smartphone], ['other', 'Something else', CircleAlert]];
const nameOf = (kind: string) => KINDS.find(([k]) => k === kind)?.[1] ?? 'Something else', shown = (s: string) => (s === 'in_progress' ? 'looking' : s);

/** On every job: tell the office that something is wrong, and read its answer. */
export function Report({ j }: { j: JobDetail }) {
  const t = useT(), [open, setOpen] = useState(false);
  return <Card style={{ gap: 10 }}><View style={{ gap: 2 }}><H>{t('Any problem with this job?')}</H><T s="small" color={C.soft}>{t('Only our office sees this. The customer does not.')}</T></View>
    {(j.issues ?? []).map((i) => <View key={i.id} style={{ gap: 4, backgroundColor: C.low, borderRadius: R.m, padding: 12 }}><View style={[row, { gap: 10 }]}><T w="semi" style={{ flex: 1 }}>{t(nameOf(i.kind))}</T><Status value={shown(i.status)} /></View>{!!i.resolution && <T s="small">{i.resolution}</T>}</View>)}
    <Button kind="line" icon={CircleAlert} onPress={() => setOpen(true)}>{t('Report a problem')}</Button>{open && <Form id={j.id} close={() => setOpen(false)} />}</Card>;
}
function Form({ id, close }: { id: string; close: () => void }) {
  const t = useT(), [kind, setKind] = useState(''), [description, setDescription] = useState(''), [tried, setTried] = useState(false), must = kind === 'other';
  const save = useAction(() => api.post('/provider/issues', { kind, description: description.trim(), bookingId: id }), { success: 'Sent. Our office will help you.', done: close });
  return <Sheet art={Support} open onClose={close} title={t('Report a problem')} footer={<Button busy={save.isPending} onPress={() => { setTried(true); if (kind && (!must || description.trim())) save.mutate(); }}>{t('Send report')}</Button>}><View style={{ gap: 16 }}>
    <Field name="What happened?" need error={tried && !kind ? 'This is required' : undefined}><View style={{ gap: 8 }}>{KINDS.map(([k, name, I]) => { const on = kind === k; return <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setKind(k)} style={[row, { gap: 12, minHeight: 52, paddingHorizontal: 12, borderRadius: R.m, borderWidth: 1, borderColor: on ? C.navy : C.line, backgroundColor: on ? C.navy : C.white }]}><View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.glass : k === 'behaviour' ? C.badSoft : C.tint }}><I size={18} color={on ? C.goldBright : k === 'behaviour' ? C.bad : C.navy} /></View><T w="semi" color={on ? C.white : C.ink} style={{ flex: 1 }}>{t(name)}</T></Pressable>; })}</View></Field>
    {kind === 'behaviour' && <Notice tone="red" icon={CircleAlert} title={t('Your safety comes first.')}><T color={C.badInk}>{t('If you do not feel safe, leave now. You will not be blamed.')}</T><Button small kind="bad" icon={Phone} style={{ marginTop: 10 }} onPress={() => void Linking.openURL('tel:112')}>{t('Call the police (112)')}</Button></Notice>}
    <Input name="Tell us more" need={must} lines={4} maxLength={3000} value={description} onChangeText={setDescription} error={tried && must && !description.trim() ? 'This is required' : undefined} /></View></Sheet>;
}
export function Reports() {
  const t = useT(), nav = useGo(), q = useGet<Ticket[]>('/provider/issues');
  return <Screen gap={12} head={<Head over={t('Help')} title={t('Your reports')} sub={t('Problems you reported, and our answers')} />} refresh={q.refetch}>{q.error && !q.data ? <Failed error={q.error} retry={q.refetch} /> : !q.data ? <Loading height={110} /> : !q.data.length ? <Empty icon={TicketIcon} title={t('No reports')}>{t('If something goes wrong, open the job and tap “Report a problem”.')}</Empty>
    : q.data.map((x) => <Card key={x.id} onPress={x.bookingId ? () => nav.navigate('Job', { id: x.bookingId! }) : undefined} style={{ gap: 8 }}><View style={[row, { gap: 10 }]}><Dot icon={KINDS.find(([k]) => k === x.kind)?.[2] ?? CircleAlert} tone={x.kind === 'behaviour' ? 'red' : 'blue'} /><View style={{ flex: 1, gap: 6 }}><T s="lead" w="semi">{t(nameOf(x.kind))}</T><Status value={shown(x.status)} /></View></View><T s="small" color={C.soft}>{[x.serviceName, x.bookingCode && `#${x.bookingCode}`, date(x.createdAt)].filter(Boolean).join(' • ')}</T>{!!x.description && <T>{x.description}</T>}{!!x.resolution && <><Line style={{ marginVertical: 2 }} /><T s="small" w="semi" color={C.navy}>{t('Our answer')}</T><T>{x.resolution}</T></>}</Card>)}</Screen>;
}
