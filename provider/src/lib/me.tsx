import { useGet } from '@/lib/hooks';
import { useSession } from '@/public/session';
import type { Me } from './types';

/** The provider's own record. Read again on a timer, because the office can approve or suspend someone who is signed in. */
export function useMe(): Me {
  const { user } = useSession<Me>();
  return useGet<Me>('/provider/me', { staleTime: 60_000 }).data ?? user!;
}
