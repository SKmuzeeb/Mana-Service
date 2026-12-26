import { useSession } from '@/public/session';
import type { Me } from './types';

export const useAuth = () => useSession<Me>();
