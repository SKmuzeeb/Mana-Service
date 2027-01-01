// Photos of the work, before and after. The provider adds them while the job is open, and the customer and our office see them.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, pic, sendFile, type ApiError } from '../lib/api';
import { useT } from '../lib/i18n';
import { phone } from '../lib/phone';
import type { WorkPhoto } from '../lib/types';
import { Camera, ImageIcon, X } from '../ui/icons';
import { Button, Card, H, IconButton, Sheet, T } from '../ui/kit';
import { Appear, Tap } from '../ui/motion';
import { C, R, row } from '../ui/theme';
import { toast } from '../ui/toast';

type Stage = WorkPhoto['stage'];
const NAME: Record<Stage, string> = { before: 'Before', after: 'After' }, EACH = 3, SIZE = 96;
/** One photo over the whole screen. */
function Big({ photo, onClose, onRemove }: { photo: WorkPhoto; onClose: () => void; onRemove?: () => void }) {
  const t = useT(), i = useSafeAreaInsets();
  return <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}><Pressable accessibilityLabel={t('Close')} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(4, 20, 26, 0.96)', justifyContent: 'center' }}>
    <Appear rise={24}><Image source={{ uri: pic(photo.url)! }} resizeMode="contain" style={{ width: '100%', height: '100%' }} /></Appear></Pressable>
    <View style={[row, { position: 'absolute', top: i.top + 10, left: 16, right: 16, justifyContent: 'space-between' }]}><T s="title" w="bold" color={C.white}>{t(NAME[photo.stage])}</T><IconButton icon={X} label={t('Close')} bg="rgba(255,255,255,0.16)" color={C.white} onPress={onClose} /></View>
    {onRemove && <View style={{ position: 'absolute', bottom: i.bottom + 20, left: 16, right: 16 }}><Button kind="bad" onPress={onRemove}>{t('Remove photo')}</Button></View>}
  </Modal>;
}
/** `job` with the stages that can still be added to, for the provider. */
export function WorkPhotos({ list, job, add = [] }: { list: WorkPhoto[] | undefined; job?: string; add?: Stage[] }) {
  const t = useT(), cache = useQueryClient(), [big, setBig] = useState<WorkPhoto | null>(null), [asking, setAsking] = useState<Stage | null>(null), [busy, setBusy] = useState<Stage | null>(null), all = list ?? [];
  if (!all.length && !add.length) return null;
  const again = () => cache.invalidateQueries({ queryKey: [`/provider/bookings/${job}`] });
  const send = async (stage: Stage, from: 'camera' | 'gallery') => {
    setAsking(null);
    const file = await (from === 'camera' ? phone.takePhoto() : phone.pickSmall()).catch(() => 'bad');
    if (!file) return;
    if (file === 'bad') { toast('This photo cannot be used. Please choose another one.', 'bad'); return; }
    setBusy(stage);
    try { await sendFile(`/provider/bookings/${job}/photos?stage=${stage}`, file); await again(); } catch (e) { toast((e as ApiError).message, 'bad'); } finally { setBusy(null); }
  };
  const remove = async (p: WorkPhoto) => { setBig(null); try { await api.del(`/provider/bookings/${job}/photos/${p.id}`); await again(); } catch (e) { toast((e as ApiError).message, 'bad'); } };
  return <Card style={{ gap: 12 }}><H>{t('Photos of the work')}</H>{add.length > 0 && <T s="small" color={C.soft} style={{ marginTop: -8 }}>{t('Show the place before and after. It protects you if there is a complaint. Ask the customer first.')}</T>}
    {(['before', 'after'] as const).map((stage) => { const mine = all.filter((p) => p.stage === stage), more = add.includes(stage) && mine.length < EACH; return (mine.length > 0 || more) && <View key={stage} style={{ gap: 6 }}><T s="small" w="semi" color={C.soft}>{t(NAME[stage])}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {mine.map((p) => <Appear key={p.id}><Tap accessibilityRole="imagebutton" accessibilityLabel={`${t('Photos of the work')}: ${t(NAME[stage])}`} onPress={() => setBig(p)} style={{ width: SIZE, height: SIZE, borderRadius: R.s, overflow: 'hidden', backgroundColor: C.mid }}><Image source={{ uri: pic(p.url)! }} fadeDuration={200} resizeMode="cover" style={{ width: '100%', height: '100%' }} /></Tap></Appear>)}
      {more && <Tap accessibilityRole="button" accessibilityLabel={`${t('Add photo')}: ${t(NAME[stage])}`} disabled={!!busy} onPress={() => setAsking(stage)} style={{ width: SIZE, height: SIZE, borderRadius: R.s, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.strong, backgroundColor: C.field, alignItems: 'center', justifyContent: 'center', gap: 4 }}>{busy === stage ? <ActivityIndicator color={C.sage} /> : <><Camera size={26} color={C.sage} /><T s="tiny" w="semi" color={C.sage}>{t('Add photo')}</T></>}</Tap>}</View></View>; })}
    <Sheet open={!!asking} onClose={() => setAsking(null)} title={t('Add photo')}><View style={{ gap: 10, paddingTop: 4 }}><Button icon={Camera} onPress={() => void send(asking!, 'camera')}>{t('Take a photo')}</Button><Button kind="line" icon={ImageIcon} onPress={() => void send(asking!, 'gallery')}>{t('Choose from the gallery')}</Button></View></Sheet>
    {big && <Big photo={big} onClose={() => setBig(null)} onRemove={add.includes(big.stage) ? () => void remove(big) : undefined} />}
  </Card>;
}
