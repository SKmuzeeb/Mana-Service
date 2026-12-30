import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import { useT } from '../lib/i18n';
import { Support } from '../ui/icons';
import { Button, Chip, Field, Input, Sheet } from '../ui/kit';

export const KINDS = [['provider', 'The professional'], ['quality', 'Quality of the work'], ['payment', 'Payment'], ['app', 'The app'], ['other', 'Something else']] as const;
export function Problem({ id, close }: { id: string; close: () => void }) {
  const t = useT(), [kind, setKind] = useState<string>(''), [subject, setSubject] = useState(''), [description, setDescription] = useState(''), [tried, setTried] = useState(false), save = useAction(() => api.post('/customer/issues', { kind, subject: subject.trim(), description: description.trim(), bookingId: id }), { success: 'Sent. We will get back to you.', done: close });
  return <Sheet art={Support} open onClose={close} title={t('Report a problem')} footer={<Button busy={save.isPending} onPress={() => { setTried(true); if (kind && subject.trim()) save.mutate(); }}>{t('Send report')}</Button>}><View style={{ gap: 16 }}>
    <Field name="What is it about?" need error={tried && !kind ? 'This is required' : undefined}><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{KINDS.map(([k, name]) => <Chip key={k} on={kind === k} onPress={() => setKind(k)}>{t(name)}</Chip>)}</View></Field>
    <Input name="What went wrong?" need maxLength={150} value={subject} onChangeText={setSubject} error={tried && !subject.trim() ? 'This is required' : undefined} /><Input name="More details" lines={4} maxLength={3000} value={description} onChangeText={setDescription} /></View></Sheet>;
}
