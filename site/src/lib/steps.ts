// Counts how far people come, so that our office sees where they leave. A random number stands for this browser. No name, number or place is sent.
import { api } from '@/lib/api';

const KEY = 'shaan-visitor', done = new Set<string>();
export function step(name: 'open' | 'service' | 'book' | 'time' | 'booked', serviceId?: string) {
  if (done.has(name + (serviceId ?? ''))) return;
  done.add(name + (serviceId ?? ''));
  try {
    let id = localStorage.getItem(KEY);
    if (!id) { id = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem(KEY, id); }
    void api.post('/public/steps', { visitor: id, step: name, serviceId, source: 'website' }).catch(() => {});
  } catch { /* a browser that keeps nothing is not counted */ }
}
