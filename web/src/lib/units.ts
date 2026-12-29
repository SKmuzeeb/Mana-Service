/** How a service can be sold by quantity. The saved value is the key; the apps show it in the customer's language. */
export const UNITS = ['kg', 'litre', 'piece', 'dozen', 'packet', 'bunch', 'bottle', 'tray', 'box', 'bag', 'plate', 'metre'];
/** What customers can add at a time. Kilos and litres can be cut into grams and millilitres. */
export const steps = (unit?: string | null) => (unit === 'kg' || unit === 'litre' ? [0.05, 0.1, 0.25, 0.5, 1, 5] : [1, 2, 5, 6, 10, 12]);
export const quantity = (n?: number | null, unit?: string | null, t: (k: string) => string = (k) => k) => { if (n == null || !unit) return ''; const small = n < 1 ? { kg: 'gram', litre: 'ml' }[unit] : undefined; return small ? `${Math.round(n * 1000)} ${t(small)}` : `${n} ${t(unit)}`; };
