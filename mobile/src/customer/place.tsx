import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import { kept, phone } from '../lib/phone';
import type { Ref } from '../lib/types';

const Ctx = createContext<{ place: Ref | null; setPlace: (p: Ref | null) => void }>(null!);
const first = (): Ref | null => { try { return JSON.parse(kept.place ?? 'null'); } catch { return null; } };
/** The place they want help in. Kept on this phone. */
export function PlaceProvider({ children }: { children: ReactNode }) {
  const [place, set] = useState(first);
  return <Ctx value={useMemo(() => ({ place, setPlace: (p) => { phone.keep('place', p && JSON.stringify(p)); set(p); } }), [place])}>{children}</Ctx>;
}
export const usePlace = () => use(Ctx);
