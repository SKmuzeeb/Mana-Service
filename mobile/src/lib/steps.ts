// Counts how far people come, so that our office sees where they leave. A random number stands for this phone. No name, number or place is sent.
import { api } from './api';
import { isOwner, isProvider, kept, phone } from './phone';

const done = new Set<string>();
export function step(name: 'open' | 'service' | 'book' | 'time' | 'booked', serviceId?: string) {
  if (isProvider || isOwner || done.has(name + (serviceId ?? ''))) return;
  done.add(name + (serviceId ?? ''));
  if (!kept.visitor) { kept.visitor = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join(''); phone.keep('visitor', kept.visitor); }
  void api.post('/public/steps', { visitor: kept.visitor, step: name, serviceId, source: 'app' }).catch(() => {});
}
