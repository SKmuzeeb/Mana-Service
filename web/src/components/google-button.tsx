import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n';

declare global { interface Window { google?: any } }
let script: Promise<void> | null = null;
const load = () => (script ??= new Promise<void>((ok, fail) => {
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => ok(); s.onerror = () => { script = null; s.remove(); fail(new Error('blocked')); };
  document.head.append(s);
}));

/** Google draws this button itself. It opens Google's own window, and hands back a signed token. */
export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const { t, lang } = useI18n(), box = useRef<HTMLDivElement>(null), done = useRef(onCredential), [failed, setFailed] = useState(false);
  useEffect(() => { done.current = onCredential; });
  useEffect(() => {
    let gone = false;
    load().then(() => {
      if (gone || !box.current) return;
      const g = window.google.accounts.id;
      g.initialize({ client_id: clientId, callback: (r: { credential: string }) => done.current(r.credential), ux_mode: 'popup', auto_select: false });
      box.current.replaceChildren();
      g.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center', width: Math.min(400, box.current.clientWidth), locale: lang });
    }).catch(() => !gone && setFailed(true));
    return () => { gone = true; };
  }, [clientId, lang]);
  return failed ? <p className="text-center text-sm text-muted">{t('Google sign-in could not load. Check your connection and reload the page.')}</p> : <div ref={box} className="flex min-h-11 w-full justify-center [color-scheme:light]" />;
}
export function Or() { const { t } = useI18n(); return <p className="flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{t('or')}</p>; }
