import { useState } from 'react';
import { View } from 'react-native';
import { api, audience } from '../lib/api';
import { dateTime } from '../lib/format';
import { useAction } from '../lib/hooks';
import { useT } from '../lib/i18n';
import type { Message } from '../lib/types';
import { Button, Card, H, Input, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';

/** The conversation on one booking. Customer, provider and office all read the same one. */
export function Messages({ id, list, who, closed }: { id: string; list: Message[]; /** The work is over: read only. */ closed?: boolean; /** The first name of whoever is on the other side. */ who?: string }) {
  const t = useT(), [body, setBody] = useState('');
  const send = useAction(() => api.post(`/${audience}/bookings/${id}/messages`, { body: body.trim() }), { done: () => setBody('') });
  return <Card style={{ gap: 8 }}><H>{t('Messages')}</H>
    {list.length ? list.map((m) => { const me = m.senderType === audience; return <View key={m.id} style={{ backgroundColor: me ? C.tint : C.low, borderRadius: R.s, padding: 10, marginLeft: me ? 32 : 0, marginRight: me ? 0 : 32 }}><View style={[row, { justifyContent: 'space-between', gap: 8 }]}><T s="tiny" w="semi" color={C.navy}>{me ? t('You') : m.senderName}</T><T s="tiny" color={C.faint}>{dateTime(m.createdAt)}</T></View><T style={{ marginTop: 2 }}>{m.body}</T></View>; }) : <T s="small" color={C.soft}>{t(audience === 'customer' ? 'Questions? Write to us here.' : 'The customer and our office can both read what you write here.')}</T>}
    {closed ? <T s="small" color={C.soft}>{t('This booking is over, so messages are closed. For help, open a ticket.')}</T> : <View style={{ flexDirection: 'row', gap: 6 }}><View style={{ flex: 1 }}><Input placeholder={who ? t('Message {name} or our office…', { name: who }) : t('Message our office…')} value={body} onChangeText={setBody} maxLength={2000} multiline /></View><Button small busy={send.isPending} disabled={!body.trim()} onPress={() => send.mutate()} style={{ minHeight: 48 }}>{t('Send')}</Button></View>}</Card>;
}
