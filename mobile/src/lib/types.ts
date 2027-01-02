/** Where someone is, when we do not work there yet. */
export interface Soon { name: string | null; latitude?: number; longitude?: number; nearest: Near['nearest'] }
export interface Near { place: Ref | null; nearName: string | null; nearest: { id: string; name: string; km: number } | null }
export interface Ref { id: string; name: string; hint?: string }
export interface Slot { weekday: number; startTime: string; endTime: string }
export interface Pricing { model: string; amount: number | null; maxAmount: number | null; minimumHours: number | null; /** Sold by quantity: the price is for one unit. */ unit?: string | null; step?: number | null; minQuantity?: number | null; maxQuantity?: number | null }
/** What a customer pays, in parts. */
export interface Sums { price: number | null; discount: number; /** Coming to the door. */ doorstepFee?: number; gstPercent?: number; gst?: number; total: number | null }
/** A saved address, of the customer or of someone they book for. */
export interface Address { id: string; label: string; locationId: string; place: string; address: string; landmark: string; contactName: string | null; contactPhone: string | null; latitude: number | null; longitude: number | null }
/** What a group asks when someone books. */
export interface Ask { key: string; type: 'choice' | 'yesno' | 'number' | 'text'; required: boolean; label: string; options: { value: string; label: string }[] }
/** One thing in an order. */
export interface Item { serviceId: string; slug: string; groupId: string; stallId?: string | null; stallName?: string | null; name: string; thumbnailUrl: string | null; icon: string; published: boolean; quantity: number; unit: string; price: number; details: { label: string; value: string }[] }
/** Everything in a basket, with the rules and hours that all of it shares. */
export interface InBasket extends Pick<Service, 'serviceType' | 'confirmationType' | 'requiredCustomerInfo' | 'rules' | 'availability'> { stall?: { id: string; name: string; photoUrl: string | null; minOrder: number; isOpen: boolean } | null; items: (Card & Pick<Service, 'fields'>)[] }
/** Whether things from a shop can be brought right away. */
export interface Instant { open: boolean; why: 'closed' | 'nobody' | 'area' | null; opensOn: string | null; opensAt: string | null }
interface Amount { /** Brought to the door. False for work that someone comes to do. */ delivery?: boolean; items?: Item[]; quantity?: number | null; unit?: string | null; details?: { label: string; value: string }[] }
export interface Config { businessName: string; supportPhone: string; supportEmail: string; acceptNewProviders: boolean; googleClientId: string | null; /** Work that was not good is done again for free within these days. */ redoDays?: number; /** For inviting a friend. 0 when that is switched off. */ inviteReward?: number }
/** Of the work, by the provider. */
export interface WorkPhoto { id: string; stage: 'before' | 'after'; url: string }
export interface Message { id: string; senderType: string; senderName: string; body: string; createdAt: string }
export interface Notice { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
interface Step { event: string; from: string | null; to: string; at: string }

export interface Customer { id: string; fullName: string; phone: string | null; email: string | null; address: string | null; locationId: string | null; place: string | null }
export interface Category { id: string; parentId: string | null; icon: string; coverUrl: string | null; kind?: 'visit' | 'goods'; name: string; serviceCount: number }
export type Kind = 'visit' | 'goods';
export interface Card { id: string; /** The group service it belongs to. */ groupId: string; /** The shop that sells it. */ stallId?: string | null; stallName?: string | null; /** False while it is sold out or its shop is closed for now. */ inStock?: boolean; /** Has questions, such as how to cut it. */ asks?: boolean; /** Work at a home, or something that is brought. */ kind?: Kind; slug: string; name: string; shortDescription: string | null; categoryId: string; categoryName: string; categoryIcon: string; serviceType: string; durationMinutes: number | null; thumbnailUrl: string | null; onlineBooking: boolean; ratingAvg: number; ratingCount: number; pricing: Pricing }
/** A shop in one of the delivery groups. */
export interface Stall { id: string; name: string; description: string; photoUrl: string | null; categoryId: string; categoryName: string; categoryIcon: string; opensAt: string; closesAt: string; daysOff: number[]; /** Takes orders at all. */ isOpen: boolean; /** Open at this moment. */ openNow: boolean; /** Whether somebody can bring things to the chosen place at this moment. */ brings?: 'yes' | 'nobody' | 'area'; minOrder: number; itemCount: number; names: string[] }
export interface Rules { cancellationAllowed: boolean; cancellationWindowHours: number; cancellationFeePercent: number; rescheduleAllowed: boolean; rescheduleWindowHours: number; minAdvanceHours: number; maxAdvanceDays: number }
export interface Service extends Card {
  description: string | null; bookingRequirements: string | null; inclusions: string[] | null; requiredCustomerInfo: string[]; kind?: 'visit' | 'goods'; fields?: Ask[]; confirmationType: string; rules: Rules; gallery: string[]; availability: Slot[];
  reviews: { rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string }[];
}
export interface Promotion { id: string; name: string; description: string; type: string; bannerUrl: string | null; /** An advert that opens another website. */ linkUrl: string | null; discountType: string | null; discountValue: number | null; minOrder: number; endsAt: string; allServices: boolean; serviceIds: string[] }
export interface Booking extends Amount {
  id: string; code: string; status: string; paymentStatus: string; /** Ordered from a shop: brought right away. Its date and time say when it was placed. */ instant?: boolean; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; price: number | null; discount: number; doorstepFee?: number; gstPercent?: number; gst?: number; total: number | null; cancelReason: string | null; cancellationFee: number; providerName: string | null; rating: number | null; completedAt: string | null;
  advance: number; advanceWaiting: boolean; serviceName: string; place: string | null; service: { slug: string; thumbnailUrl: string | null; icon: string; published: boolean };
}
export interface BookingDetail extends Booking {
  photos?: WorkPhoto[]; /** Until then the work can be done again for free. */ redoUntil?: string | null; redoAsked?: boolean;
  payNow: number; /** The same, also when nothing can be paid online. */ due: number; /** What is in their wallet. */ wallet: number; /** This visit comes again by itself. */ repeats: 'week' | '2weeks' | 'month' | null; paid: number; calling: boolean; provider: { name: string; photoUrl: string | null; ratingAvg: number; ratingCount: number; phone: string | null } | null; /** Given to the professional at the door, so that the work can start. */ startCode: string | null; /** Comes once the work has started and everything is paid. */ finishCode: string | null; /** Once the job is finished and paid. */ /** The shop answers first. Then a delivery person is called. */ stallAnswer?: 'waiting' | 'accepted' | 'declined' | null; bill: { number: string; token: string } | null; contactName: string | null; contactPhone: string | null; /** False when the office sent the professional. */ needsCodes: boolean; /** When the professional said that they had left. */ onWayAt: string | null; canCancel: boolean; cancelFee: number; canReschedule: boolean;
  review: { rating: number; comment: string; adminResponse: string | null } | null; issues: { id: string; subject: string; status: string; resolution: string | null }[]; history: Step[]; messages: Message[];
}

export interface Provider {
  id: string; /** Service work or deliveries. Empty until they choose. */ kind: Kind | null; fullName: string; phone: string; email: string | null; bio: string; address: string; locationId: string | null; place: string | null; experienceYears: number; travelKm: number; status: string; statusReason: string | null; ratingAvg: number; ratingCount: number;
  services: { id: string; kind: Kind; name: string; status: string; /** False while its group is switched off. */ on?: boolean; group?: string | null }[]; areas: { id: string; name: string; type: string; place: string | null }[]; availability: Slot[]; /** Works on any day, at any hour. */ anyTime: boolean; stats: { total: number; completed: number; cancelled: number; upcoming: number };
}
export interface Job extends Amount {
  id: string; code: string; status: string; paymentStatus: string; /** Ordered from a shop: brought right away. Its date and time say when it was placed. */ instant?: boolean; scheduledDate: string; startTime: string; endTime: string; address: string; customerNotes: string; customerName: string; rating: number | null; completedAt: string | null; price: number | null; discount: number; doorstepFee?: number; gstPercent?: number; gst?: number; total: number | null; /** The provider's share of the total. */ providerEarning: number | null; cancelReason: string | null;
  /** The shop it comes from. */ stallName?: string | null; /** Brought by someone on a monthly salary, so it earns nothing by itself. */ salaried?: boolean;
  /** When they said that they had left. */ onWayAt?: string | null; serviceName: string; place: string | null; service: { icon: string; thumbnailUrl: string | null };
}
export interface Offer extends Amount { id: string; key: string; distanceKm: number | null; instant?: boolean; scheduledDate: string; startTime: string; endTime: string; total: number | null; providerEarning: number | null; serviceName: string; place: string | null; stallName?: string | null; /** They already have another job at that time. */ clash?: boolean }
/** The owner of a stall or restaurant, in StallResto. */
export interface Own { id: string; fullName: string; phone: string | null; email: string | null; stall: OwnStall | null }
export interface OwnStall { id: string; type: 'stall' | 'restaurant'; /** Customers see it only when it is live. */ state: 'pending' | 'live' | 'rejected'; stateReason: string; name: string; description: string; photoUrl: string | null; categoryId: string; categoryName: string; phone: string | null; address: string; locationId: string | null; place: string | null; opensAt: string; closesAt: string; daysOff: number[]; isOpen: boolean; minOrder: number; commissionPercent: number; itemCount: number }
export interface StallGroup { id: string; name: string; icon: string; photoUrl: string | null; units: string[]; parts: Ref[] }
export interface Dish { id: string; name: string; names: Record<string, string> | null; photoUrl: string | null; categoryId: string; categoryName: string; price: number; unit: string; step: number; minQuantity: number | null; maxQuantity: number | null; inStock: boolean; description: string | null; fields: unknown[] }
export interface StallOrder { id: string; code: string; status: string; /** Delivery people are called only after "accepted". */ stallAnswer: 'waiting' | 'accepted' | 'declined' | null; readyAt: string | null; createdAt: string; completedAt: string | null; price: number | null; /** What the stall gets. */ share: number | null; customerNotes: string; cancelReason: string | null; name: string; items: Item[]; place: string | null; customerName: string; rider: { name: string; phone: string | null } | null; ringing: boolean; /** For the lock screen. Only on ringing orders. */ key?: string }
export interface Takings { earned: number; owed: number; commissionPercent: number; todayOrders: number; todaySales: number; monthOrders: number; monthSales: number; payments: { id: string; amount: number; reference: string; createdAt: string }[] }
export interface Ticket { id: string; kind: string; subject: string; description: string; status: string; resolution: string | null; createdAt: string; bookingId: string | null; bookingCode: string | null; serviceName: string | null }
export interface MyReview { id: string; rating: number; comment: string; adminResponse: string | null; createdAt: string; customerName: string; serviceName: string }
export interface JobDetail extends Job { photos?: WorkPhoto[]; /** When the shop had packed it. */ readyAt?: string | null; /** Where to collect the order. */ stall?: { id: string; name: string; photoUrl: string | null; phone: string | null; address: string | null; place: string | null } | null; /** The customer has a code for the start. */ startNeedsCode: boolean; /** Paid in full. */ finishReady: boolean; /** The customer has a code for the end too. */ finishNeedsCode: boolean; /** It is close enough to the visit to set off. */ canLeave: boolean; onWayAt: string | null; /** The exact spot, if the customer shared it. */ latitude: number | null; longitude: number | null; review: { rating: number; comment: string } | null; /** What they reported about this job. */ issues?: { id: string; kind: string; status: string; resolution: string | null }[]; paid: number; customer: { name: string; phone: string | null; /** Someone else booked and pays. */ bookedBy?: string | null }; history: Step[]; messages: Message[] }
