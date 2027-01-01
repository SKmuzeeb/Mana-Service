import { useState } from 'react';
import { View } from 'react-native';
import { LANGUAGES, useI18n } from '../lib/i18n';
import { Check, Globe } from '../ui/icons';
import { Sheet, T } from '../ui/kit';
import { C, R, row } from '../ui/theme';
import { Tap } from '../ui/motion';

export function LanguageSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang, setLang } = useI18n();
  return <Sheet art={Globe} open={open} onClose={onClose} title={t('Language')}><View style={{ gap: 10 }}>{LANGUAGES.map((l) => <Tap key={l.code} accessibilityRole="radio" accessibilityState={{ checked: l.code === lang }} onPress={() => { setLang(l.code); onClose(); }} style={[row, { minHeight: 54, borderRadius: R.m, borderWidth: 1, borderColor: l.code === lang ? C.sage : C.line, paddingHorizontal: 18 }]}><T s="lead" w="semi" style={{ flex: 1 }}>{l.native}</T>{l.code === lang && <Check size={22} color={C.sage} />}</Tap>)}</View></Sheet>;
}
export function LanguageButton() {
  const { lang } = useI18n(), [open, setOpen] = useState(false);
  return <><Tap accessibilityRole="button" accessibilityLabel="Language" hitSlop={8} onPress={() => setOpen(true)} style={[row, { gap: 5, backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 15, minHeight: 36 }]}><Globe size={16} color={C.sage} /><T s="small" w="semi" color={C.sage}>{LANGUAGES.find((l) => l.code === lang)?.native}</T></Tap><LanguageSheet open={open} onClose={() => setOpen(false)} /></>;
}
