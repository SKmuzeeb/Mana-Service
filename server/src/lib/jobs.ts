// Work that runs by itself every few seconds. The database sometimes does not answer for a moment, and then the work simply tries again. The office hears of it only if that goes on.
import { logger } from '../logger.ts';

/** Tries again this soon, and tells the office after this long. Failures further apart than a while are not the same trouble: the host may have put us to sleep in between. */
const AGAIN = 15_000, PATIENCE = 5 * 60_000, APART = 2.5 * 60_000;
const SAYS = /timeout exceeded when trying to connect|connection terminated|connection timeout|statement timeout|client has encountered a connection error/i;
const CODES = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', '57014', '57P01', '57P02', '57P03', '53300', '08000', '08001', '08003', '08006'];
/** The database could not be reached or was too slow. Anything else is a fault of ours. */
export const noAnswer = (e: unknown) => CODES.includes((e as { code?: string })?.code ?? '') || SAYS.test((e as Error)?.message ?? '');

/** When each kind of work began to fail. The office is told once for all of them. */
const since = new Map<string, { first: number; last: number }>();
let told = false;

/** Makes work that never throws and never runs twice at once: whoever asks in the meantime gets one more round afterwards. */
export function job(name: string, work: () => Promise<unknown>) {
  let busy = false, more = false, next: NodeJS.Timeout | undefined;
  const run = async (): Promise<void> => {
    if (busy) { more = true; return; }
    busy = true;
    try {
      do { more = false; await work(); } while (more);
      if (since.delete(name)) { logger.info(`${name} works again`); if (!since.size) told = false; }
    } catch (e) {
      if (!noAnswer(e)) { logger.error({ err: e }, `${name} failed`); return; }
      const now = Date.now(), was = since.get(name), first = was && now - was.last < APART ? was.first : now;
      since.set(name, { first, last: now });
      if (now - first >= PATIENCE && !told) { told = true; logger.error({ err: e }, `${name} keeps failing`); } else logger.warn({ reason: (e as Error).message }, `${name} will try again`);
      clearTimeout(next); next = setTimeout(run, AGAIN); next.unref(); // one at a time, or a long outage would pile them up
    } finally { busy = false; }
  };
  return run;
}
