/** Where someone is, when we do not work there yet. */
export interface Soon { name: string | null; latitude?: number; longitude?: number; nearest: Near['nearest'] }
export interface Near { place: Ref | null; nearName: string | null; nearest: { id: string; name: string; km: number } | null }
export interface Ref { id: string; name: string; hint?: string }
export interface Slot { weekday: number; startTime: string; endTime: string }
export interface Pricing { model: string; amount: number | null; maxAmount: number | null; minimumHours: number | null }
export interface Config { businessName: string; supportPhone: string; supportEmail: string; acceptNewProviders: boolean; googleClientId: string | null }
export interface Message { id: string; senderType: string; senderName: string; body: string; createdAt: string }
export interface Notice { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
interface Step { event: string; from: string | null; to: string; at: string }

export interface Customer { id: string; fullName: string; phone: string | null; email: string | null; address: string | null; locationId: string | null; place: string | null }
export interface Category { id: string; parentId: string | null; icon: string; coverUrl: string | null; name: string; serviceCount: number }
export interface Card { id: string; slug: string; name: string; shortDescription: string | null; categoryId: string; categoryName: string; categoryIcon: string; serviceType: string; durationMinutes: number | null; thumbnailUrl: string | null; onlineBooking: boolean; ratingAvg: number; ratingCount: number; pricing: Pricing }
export interface Rules { cancellationAllowed: boolean; cancellationWindowHours: number; cancellationFeePercent: number; rescheduleAllowed: boolean; rescheduleWindowHours: number; minAdvanceHours: number; maxAdvanceDays: number }
export interface Service extends Card {
  description: string | null; bookingRequirements: string | null; inclusions: string[] | null; requiredCustomerInfo: string[]; confirmationType: string; rules: Rules; gallery: string[]; availability: Slot[];
  reviews: { rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string }[];
}
export interface Promotion { id: string; name: string; description: string; type: string; bannerUrl: string | null; /** An advert that opens another website. */ linkUrl: string | null; discountType: string | null; discountValue: number | null; minOrder: number; endsAt: string; allServices: boolean; serviceIds: string[] }
export interface Booking {
  id: string; code: string; status: string; paymentStatus: string; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; price: number | null; discount: number; total: number | null; cancelReason: string | null; cancellationFee: number; providerName: string | null; rating: number | null; completedAt: string | null;
  advance: number; advanceWaiting: boolean; serviceName: string; place: string | null; service: { slug: string; thumbnailUrl: string | null; icon: string; published: boolean };
}
export interface BookingDetail extends Booking {
  payNow: number; paid: number; calling: boolean; provider: { name: string; photoUrl: string | null; ratingAvg: number; ratingCount: number; phone: string | null } | null; /** Given to the professional at the door, so that the work can start. */ startCode: string | null; /** Comes once the work has started and everything is paid. */ finishCode: string | null; /** Once the job is finished and paid. */ bill: { number: string; token: string } | null; /** False when the office sent the professional. */ needsCodes: boolean; /** When the professional said that they had left. */ onWayAt: string | null; canCancel: boolean; cancelFee: number; canReschedule: boolean;
  review: { rating: number; comment: string; adminResponse: string | null } | null; issues: { id: string; subject: string; status: string; resolution: string | null }[]; history: Step[]; messages: Message[];
}

export interface Provider {
  id: string; fullName: string; phone: string; email: string | null; bio: string; address: string; locationId: string | null; place: string | null; experienceYears: number; travelKm: number; status: string; statusReason: string | null; ratingAvg: number; ratingCount: number;
  services: { id: string; name: string; status: string }[]; areas: { id: string; name: string; type: string; place: string | null }[]; availability: Slot[]; stats: { total: number; completed: number; cancelled: number; upcoming: number };
}
export interface Job {
  id: string; code: string; status: string; paymentStatus: string; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; customerName: string; rating: number | null; completedAt: string | null; price: number | null; discount: number; total: number | null; /** The provider's share of the total. */ providerEarning: number | null; cancelReason: string | null;
  serviceName: string; place: string | null; service: { icon: string; thumbnailUrl: string | null };
}
export interface Offer { id: string; key: string; distanceKm: number | null; scheduledDate: string; startTime: string; endTime: string; total: number | null; providerEarning: number | null; serviceName: string; place: string | null }
export interface Ticket { id: string; kind: string; subject: string; description: string; status: string; resolution: string | null; createdAt: string; bookingId: string | null; bookingCode: string | null; serviceName: string | null }
export interface MyReview { id: string; rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string; serviceName: string }
export interface JobDetail extends Job { /** The customer has a code for the start. */ startNeedsCode: boolean; /** Paid in full. */ finishReady: boolean; /** The customer has a code for the end too. */ finishNeedsCode: boolean; /** It is close enough to the visit to set off. */ canLeave: boolean; onWayAt: string | null; /** The exact spot, if the customer shared it. */ latitude: number | null; longitude: number | null; review: { rating: number; comment: string } | null; /** What they reported about this job. */ issues?: { id: string; kind: string; status: string; resolution: string | null }[]; paid: number; customer: { name: string; phone: string | null }; history: Step[]; messages: Message[] }
