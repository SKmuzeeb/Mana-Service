import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { job, noAnswer } from '../src/lib/jobs.ts';
import { logger } from '../src/logger.ts';

const lost = () => new Error('timeout exceeded when trying to connect');
describe('Work that runs by itself', () => {
  const told = vi.spyOn(logger, 'error').mockImplementation(() => {});
  beforeEach(() => { vi.useFakeTimers(); told.mockClear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('tries again quietly when the database does not answer for a moment', async () => {
    let n = 0; const run = job('A', async () => { if (++n < 4) throw lost(); });
    await run(); expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(n).toBe(4); expect(told).not.toHaveBeenCalled();
  });
  it('tells the office once when it goes on, and again the next time', async () => {
    let down = true; const work = async () => { if (down) throw lost(); }, a = job('B', work), b = job('C', work);
    await a(); await b();
    await vi.advanceTimersByTimeAsync(4 * 60_000); expect(told).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20 * 60_000); expect(told).toHaveBeenCalledTimes(1);
    down = false; await vi.advanceTimersByTimeAsync(20_000);
    down = true; await a(); await vi.advanceTimersByTimeAsync(6 * 60_000); expect(told).toHaveBeenCalledTimes(2);
    down = false; await vi.advanceTimersByTimeAsync(20_000);
  });
  it('does not join two short gaps that lie far apart', async () => {
    let down = true; const run = job('D', async () => { if (down) throw lost(); });
    await run(); vi.setSystemTime(Date.now() + 3 * 3600_000); // the host let us sleep
    await vi.advanceTimersByTimeAsync(60_000); expect(told).not.toHaveBeenCalled();
    down = false; await vi.advanceTimersByTimeAsync(20_000);
  });
  it('keeps one try waiting, however often it is asked', async () => {
    let n = 0, down = true; const run = job('E', async () => { n++; if (down) throw lost(); });
    for (let i = 0; i < 10; i++) await run();
    n = 0; await vi.advanceTimersByTimeAsync(15_000); expect(n).toBe(1);
    down = false; await vi.advanceTimersByTimeAsync(20_000);
  });
  it('tells the office at once about a fault of ours', async () => {
    await job('F', async () => { throw new Error('column "x" does not exist'); })();
    expect(told).toHaveBeenCalledTimes(1);
  });
  it('never runs twice at once, and goes round once more for whoever asked meanwhile', async () => {
    let n = 0, at = 0, most = 0; const run = job('G', async () => { n++; most = Math.max(most, ++at); await new Promise((r) => setTimeout(r, 100)); at--; });
    void run(); void run(); void run();
    await vi.advanceTimersByTimeAsync(1000); expect([n, most]).toEqual([2, 1]);
  });
  it('knows which errors mean no answer', () => {
    expect([lost(), new Error('Connection terminated due to connection timeout'), Object.assign(new Error('x'), { code: '57014' }), Object.assign(new Error('x'), { code: 'ECONNRESET' })].every(noAnswer)).toBe(true);
    expect([new Error('duplicate key'), undefined, null].some(noAnswer)).toBe(false);
  });
});
