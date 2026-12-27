import { useEffect } from 'react';

/** Long enough to read the message, and only the first time the site is opened in a tab or the app is started. */
const FIRST = 1200, SEEN = 'seva-seen';
export function hideSplash() {
  const el = document.getElementById('splash'); if (!el) return;
  const wait = sessionStorage.getItem(SEEN) ? 0 : Math.max(0, FIRST - performance.now());
  sessionStorage.setItem(SEEN, '1');
  setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 260); }, wait);
}
export const useSplash = (ready: boolean) => useEffect(() => { if (ready) hideSplash(); }, [ready]);
