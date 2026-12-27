import type { Slot } from '@/lib/types';
import type { Message } from '@/public/messages';

export interface Me {
  id: string; fullName: string; phone: string; email: string | null; bio: string; address: string; locationId: string | null; place: string | null; experienceYears: number; status: string; statusReason: string | null; ratingAvg: number; ratingCount: number;
  services: { id: string; name: string; status: string }[]; areas: { id: string; name: string; type: string; place: string | null }[]; availability: Slot[]; stats: { total: number; completed: number; cancelled: number; upcoming: number };
}
export interface Job {
  id: string; code: string; status: string; paymentStatus: string; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; customerName: string; price: number | null; discount: number; total: number | null;
  cancelReason: string | null; serviceName: string; place: string | null; service: { icon: string; thumbnailUrl: string | null };
}
/** A job that is ringing. Who the customer is comes only after accepting. */
export interface Offer { id: string; key: string; distanceKm: number | null; scheduledDate: string; startTime: string; endTime: string; total: number | null; serviceName: string; place: string | null }
export interface JobDetail extends Job { /** Rupees the customer has already paid online. */ paid: number; customer: { name: string; phone: string | null }; history: { event: string; from: string | null; to: string; at: string }[]; messages: Message[] }
