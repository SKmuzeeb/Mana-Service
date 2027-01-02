import { SearchX } from '@/components/pictures';
import { useEffect, useState } from 'react';
import { useDebounced } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { Button } from './ui/button';
import { Empty } from './ui/display';

/** Search box state that follows the address bar and writes to it after a short pause. */
export function useSearch(v: Record<string, string>, update: (n: Record<string, string | undefined>) => void) {
  const [term, setTerm] = useState(v.search ?? ''); const search = useDebounced(term);
  useEffect(() => { if ((v.search ?? '') !== search) update({ search }); }, [search]); // eslint-disable-line
  return [term, setTerm] as const;
}
export function NoMatches({ clear }: { clear: () => void }) {
  const t = useT();
  return <Empty icon={<SearchX />} title={t('Nothing matches')} action={<Button variant="outline" onClick={clear}>{t('Clear filters')}</Button>}>{t('Try another word, or remove a filter.')}</Empty>;
}
