type Spot = { latitude: number; longitude: number };
/** Metres between two spots. */
export function metres(a: Spot, b: Spot) {
  const k = Math.PI / 180, x = (b.longitude - a.longitude) * k * Math.cos(((a.latitude + b.latitude) / 2) * k), y = (b.latitude - a.latitude) * k;
  return Math.hypot(x, y) * 6_371_000;
}
/** This close to a saved address, they are at it. */
export const AT_IT = 300;
