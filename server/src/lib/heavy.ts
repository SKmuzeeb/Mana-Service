/** Password checks and photos need a lot of memory for a moment. The server is small and is stopped if it runs out, so these take turns. */
let last: Promise<unknown> = Promise.resolve();
export function heavy<T>(job: () => Promise<T>): Promise<T> {
  const mine = last.then(job);
  last = mine.catch(() => {});
  return mine;
}
