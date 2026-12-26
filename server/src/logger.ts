import { pino } from 'pino';
import { config } from './config.ts';
export const logger = pino({
  level: config.isTest ? 'silent' : config.LOG_LEVEL,
  redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
});
