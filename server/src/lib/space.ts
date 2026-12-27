// One small free database holds three environments, and it cannot limit each of them. So each one watches its own size.
import type { RequestHandler } from 'express';
import { config } from '../config.ts';
import { one } from '../db.ts';
import { AppError } from '../errors.ts';
import { logger } from '../logger.ts';

const MB = 1024 * 1024;
let full = false, checkedAt = 0;
export async function checkSpace() {
  checkedAt = Date.now();
  const used = Math.round((await one('SELECT pg_database_size(current_database()) AS n'))!.n / MB), limit = config.DB_LIMIT_MB;
  full = limit > 0 && used >= limit;
  if (full) logger.error({ used, limit }, 'The database is full, so new records are refused');
  else if (limit && used >= limit * 0.8) logger.error({ used, limit }, 'The database is over 80% full');
  return { used, limit, full };
}
/** Stops new records once the limit is reached. Reading, deleting and signing in keep working, so somebody can clear space. */
export const guardSpace: RequestHandler = async (q, _r, next) => {
  if (!config.DB_LIMIT_MB || !['POST', 'PUT', 'PATCH'].includes(q.method) || /^\/auth\/.*(login|refresh|logout)$/.test(q.path)) return next();
  if (Date.now() - checkedAt > 5 * 60_000) await checkSpace();
  next(full ? new AppError(507, 'storage_full', 'Storage is full, so nothing new can be saved. Please contact support.') : undefined);
};
