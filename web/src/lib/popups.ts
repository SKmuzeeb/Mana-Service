import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useT } from './i18n';

export interface News { id: string; type?: string; title: string; body?: string; link: string | null; readAt: string | null; createdAt: string }
/** News that arrives while the page is open also pops up. An unread alert stays until it is closed, and shows after a reload too. */
export function usePopups(list: News[] | undefined, open: (n: News) => void) {
  const t = useT(), seen = useRef<Set<string> | null>(null), go = useRef(open); go.current = open;
  useEffect(() => {
    if (!list) return;
    const first = !seen.current, old = seen.current ?? new Set<string>();
    const fresh = list.filter((n) => !n.readAt && !old.has(n.id) && (n.type === 'alert' || !first));
    seen.current = new Set([...old, ...list.map((n) => n.id)]);
    for (const n of fresh.slice(0, 3).reverse()) (n.type === 'alert' ? toast.error : toast)(n.title, { id: n.id, description: n.body || undefined, duration: n.type === 'alert' ? Infinity : 9000, closeButton: n.type === 'alert', action: n.link ? { label: t('Open'), onClick: () => go.current(n) } : undefined });
  }, [list]); // eslint-disable-line
}
