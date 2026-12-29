import type { Item } from '@/components/items';
import type { Slot } from '@/lib/types';
import type { Message } from '@/public/messages';

export interface Me {
  id: string; fullName: string; phone: string; email: string | null; bio: string; address: string; locationId: string | null; place: string | null; experienceYears: number; travelKm: number; status: string; statusReason: string | null; ratingAvg: number; ratingCount: number;
  services: { id: string; kind: 'visit' | 'goods'; name: string; status: string; /** False while its group is switched off. */ on?: boolean; group?: string | null }[]; areas: { id: string; name: string; type: string; place: string | null }[]; availability: Slot[]; anyTime: boolean; stats: { total: number; completed: number; cancelled: number; upcoming: number };
}
export interface Job { delivery?: boolean;
  id: string; code: string; status: string; paymentStatus: string; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; customerName: string; rating: number | null; completedAt: string | null; price: number | null; discount: number; total: number | null; /** The provider's share of the total. */ providerEarning: number | null;
  quantity?: number | null; unit?: string | null; details?: { label: string; value: string }[]; cancelReason: string | null; serviceName: string; place: string | null; service: { icon: string; thumbnailUrl: string | null };
}
/** A job that is ringing. Who the customer is comes only after accepting. */
export interface Offer { delivery?: boolean; items?: Item[]; quantity?: number | null; unit?: string | null; id: string; key: string; distanceKm: number | null; scheduledDate: string; startTime: string; endTime: string; total: number | null; providerEarning: number | null; serviceName: string; place: string | null }
export interface MyReview { id: string; rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string; serviceName: string }
export interface JobIssue { id: string; kind: string; status: string; resolution: string | null }
export interface Ticket extends JobIssue { description: string; createdAt: string; bookingCode: string | null; serviceName: string | null }
export interface JobDetail extends Job { items?: Item[]; /** The customer has a code for the start. */ startNeedsCode: boolean; /** Paid in full. */ finishReady: boolean; /** The customer has a code for the end too. */ finishNeedsCode: boolean; canLeave: boolean; onWayAt: string | null; latitude: number | null; longitude: number | null; review: { rating: number; comment: string } | null; /** Rupees the customer has already paid online. */ paid: number; customer: { name: string; phone: string | null; bookedBy?: string | null }; history: { event: string; from: string | null; to: string; at: string }[]; messages: Message[]; /** What they reported about this job. */ issues?: JobIssue[] }
