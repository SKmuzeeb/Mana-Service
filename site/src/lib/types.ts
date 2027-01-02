import type { WorkPhoto } from '@/components/work-photos';
import type { Item } from '@/components/items';
import type { Pricing, Slot } from '@/lib/types';

export type { Item };
/** Everything in a basket, with the rules and hours that all of it shares. */
export interface InBasket extends Pick<Service, 'serviceType' | 'confirmationType' | 'requiredCustomerInfo' | 'rules' | 'availability'> { stall?: { id: string; name: string; photoUrl: string | null; minOrder: number; isOpen: boolean } | null; items: (Card & Pick<Service, 'fields'>)[] }

export interface Me { id: string; fullName: string; phone: string | null; email: string | null; address: string; locationId: string | null; place: string | null }
export interface Category { id: string; parentId: string | null; slug: string; icon: string; coverUrl: string | null; kind?: 'visit' | 'goods'; name: string; description: string | null; serviceCount: number }
/** Whether things from a shop can be brought right away. */
export interface Instant { open: boolean; why: 'closed' | 'nobody' | 'area' | null; opensOn: string | null; opensAt: string | null }
/** A shop in one of the delivery groups. */
export interface Stall { id: string; name: string; description: string; photoUrl: string | null; categoryId: string; categoryName: string; categoryIcon: string; opensAt: string; closesAt: string; daysOff: number[]; /** Takes orders at all. */ isOpen: boolean; /** Open at this moment. */ openNow: boolean; /** Whether somebody can bring things to the chosen place at this moment. */ brings?: 'yes' | 'nobody' | 'area'; minOrder: number; itemCount: number; names: string[] }
export interface Card {
  id: string; /** The group service it belongs to. */ groupId: string; /** The shop that sells it. */ stallId?: string | null; stallName?: string | null; /** False while it is sold out or its shop is closed for now. */ inStock?: boolean; slug: string; name: string; shortDescription: string | null; categoryId: string; categoryName: string; categoryIcon: string; serviceType: string; offeringType: string;
  durationMinutes: number | null; thumbnailUrl: string | null; onlineBooking: boolean; isFeatured: boolean; isPopular: boolean; ratingAvg: number; ratingCount: number; pricing: Pricing;
}
/** What a group asks when someone books. */
export interface Ask { key: string; type: 'choice' | 'yesno' | 'number' | 'text'; required: boolean; label: string; options: { value: string; label: string }[] }
/** A saved address, of the customer or of someone they book for. */
export interface Address { id: string; label: string; locationId: string; place: string; address: string; landmark: string; contactName: string | null; contactPhone: string | null; latitude: number | null; longitude: number | null }
export interface Rules { cancellationAllowed: boolean; cancellationWindowHours: number; cancellationFeePercent: number; rescheduleAllowed: boolean; rescheduleWindowHours: number; maxReschedules: number; minAdvanceHours: number; maxAdvanceDays: number }
export interface Service extends Card {
  description: string | null; bookingRequirements: string | null; inclusions: string[] | null; seoTitle: string | null; seoDescription: string | null; requiredCustomerInfo: string[]; kind?: 'visit' | 'goods'; fields?: Ask[]; confirmationType: string; allLocations: boolean;
  rules: Rules; gallery: string[]; availability: Slot[]; reviews: { rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string }[];
}
export interface Promotion { id: string; name: string; description: string; type: string; bannerUrl: string | null; /** An advert that opens another website. */ linkUrl: string | null; discountType: string | null; discountValue: number | null; maxDiscount: number | null; minOrder: number; endsAt: string; allServices: boolean; serviceIds: string[] }
export interface Booking {
  /** Brought to the door. False for work that someone comes to do. */ delivery?: boolean;  id: string; code: string; status: string; paymentStatus: string; /** Ordered from a shop: brought right away. Its date and time say when it was placed. */ instant?: boolean; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; price: number | null; discount: number; doorstepFee?: number; gstPercent?: number; gst?: number; total: number | null;
  cancelReason: string | null; cancellationFee: number; providerName: string | null; rating: number | null; completedAt: string | null; /** Asked online to book. Part of the total. */ advance: number; advanceWaiting: boolean; createdAt: string; serviceId: string; serviceName: string; place: string | null; service: { slug: string; thumbnailUrl: string | null; icon: string; published: boolean };
}
export interface Ticket { id: string; kind: string; subject: string; description: string; status: string; resolution: string | null; createdAt: string; bookingId: string | null; bookingCode: string | null; serviceName: string | null }
export interface BookingDetail extends Booking {
  photos?: WorkPhoto[]; /** Until then the work can be done again for free. */ redoUntil?: string | null; redoAsked?: boolean;
  items?: Item[]; quantity?: number | null; unit?: string | null; details?: { label: string; value: string }[]; contactName: string | null; contactPhone: string | null;
  /** Rupees that can be paid online now. 0 when nothing is due or online payment is off. */ payNow: number; /** The same, also when online payment is off. */ due: number; /** What is in their wallet. */ wallet: number; /** This visit comes again by itself. */ repeats: 'week' | '2weeks' | 'month' | null; /** Rupees paid so far. */ paid: number; /** The shop answers first. Then a delivery person is called. */ stallAnswer?: 'waiting' | 'accepted' | 'declined' | null; /** Phones of nearby providers are ringing. */ calling: boolean;
  provider: { name: string; photoUrl: string | null; ratingAvg: number; ratingCount: number; phone: string | null } | null; /** Given to the professional at the door, so that the work can start. */ startCode: string | null; /** Comes once the work has started and everything is paid. */ finishCode: string | null; /** Once the job is finished and paid. */ bill: { number: string; token: string } | null; /** False when the office sent the professional. */ needsCodes: boolean; onWayAt: string | null; reviewed: boolean; canCancel: boolean; cancelFee: number; canReschedule: boolean;
  review: { rating: number; comment: string; adminResponse: string | null } | null; issues: { id: string; subject: string; status: string; resolution: string | null }[];
  history: { event: string; from: string | null; to: string; at: string }[]; messages: { id: string; senderType: string; senderName: string; body: string; createdAt: string }[];
}
export type { Sums } from '@/components/breakdown';
