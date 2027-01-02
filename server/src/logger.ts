import { pino } from 'pino';
import { config } from './config.ts';

let tell: ((args: unknown[]) => void) | undefined;
/** Hears of every error in the log. */
export const onTrouble = (fn: typeof tell) => { tell = fn; };
export const logger = pino({
  level: config.isTest ? 'silent' : config.LOG_LEVEL,
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  hooks: { logMethod(args, method, level) { if (level >= 50) tell?.(args as unknown[]); method.apply(this, args); } },
});
