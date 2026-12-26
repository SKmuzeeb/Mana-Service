import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swagger from 'swagger-ui-express';
import { config } from './config.ts';
import { pool } from './db.ts';
import { AppError } from './errors.ts';
import { openapi, router } from './http.ts';
import { logger } from './logger.ts';
import './modules/auth.ts';
import './modules/categories.ts';
import './modules/services.ts';
import './modules/locations.ts';
import './modules/providers.ts';
import './modules/customers.ts';
import './modules/bookings.ts';
import './modules/reviews.ts';
import './modules/promotions.ts';
import './modules/translations.ts';
import './modules/reports.ts';
import './modules/admin.ts';
import './modules/public.ts';
import './modules/apps.ts';
import './modules/mobile.ts';

mkdirSync(config.uploadDir, { recursive: true });
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.TRUST_PROXY);
if (!config.isTest) app.use(pinoHttp({ logger, serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) }, customLogLevel: (_q, r, e) => (e || r.statusCode >= 500 ? 'error' : r.statusCode >= 400 ? 'warn' : 'debug') }));
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'style-src': ["'self'", "'unsafe-inline'"], 'upgrade-insecure-requests': config.isProd ? [] : null } },
}));
app.use(cors({ origin: config.webOrigins, credentials: true, exposedHeaders: ['Content-Disposition'] }));
app.use('/uploads', express.static(config.uploadDir, { maxAge: '365d', immutable: true, index: false, dotfiles: 'deny' }), (_q, r) => { r.status(404).end(); });

app.get('/health', async (_q, r) => { await pool.query('SELECT 1'); r.json({ status: 'ok' }); });
const api = express.Router();
api.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } }));
api.use(express.json({ limit: '2mb' }), cookieParser());
api.get('/openapi.json', (_q, r) => { r.json(openapi()); });
api.use('/docs', swagger.serve, swagger.setup(null as any, { swaggerOptions: { url: '/api/v1/openapi.json' }, customSiteTitle: 'Mana Services API', customCss: '.topbar{display:none}' }));
api.use(router);
api.use((_q, _r, next) => next(new AppError(404, 'not_found', 'This endpoint does not exist')));
app.use('/api/v1', api);

// The API also serves the three built web apps, chosen by host name. Any other host gets the admin console.
// Phones on the same Wi-Fi reach this computer by number, so outside production each website also has its own port.
const appFor = (q: Request) => {
  if (config.SITE_HOST && q.hostname === config.SITE_HOST) return 'site';
  if (config.PROVIDER_HOST && q.hostname === config.PROVIDER_HOST) return 'provider';
  const port = config.isProd ? 0 : q.socket.localPort;
  return port === config.SITE_PORT ? 'site' : port === config.PROVIDER_PORT ? 'provider' : 'web';
};
for (const name of ['site', 'provider', 'web']) {
  const dist = join(import.meta.dirname, `../../${name}/dist`);
  if (!existsSync(dist)) continue;
  const files = express.static(dist, { index: false, maxAge: '1h' });
  app.use((q, r, next) => (appFor(q) === name ? files(q, r, next) : next()));
  app.get(/^\/(?!api\/)/, (q, r, next) => (appFor(q) === name ? r.sendFile(join(dist, 'index.html')) : next()));
}

const CONSTRAINTS: Record<string, string> = {
  service_categories_slug_key: 'That URL slug is already used by another category', services_slug_key: 'That URL slug is already used by another service',
  customers_phone_key: 'A customer with this phone number already exists', providers_phone_key: 'A provider with this phone number already exists',
  users_email_uq: 'An account with this email already exists', users_phone_uq: 'An account with this phone number already exists',
  coupons_code_key: 'That coupon code is already in use', locations_name_uq: 'A location with this name already exists here',
  reviews_booking_id_key: 'This booking has already been reviewed',
};
const onError: ErrorRequestHandler = (err, req, res, _next) => {
  let e = err;
  if (err?.code === '23505') e = new AppError(409, 'conflict', CONSTRAINTS[err.constraint] ?? 'That already exists');
  else if (err?.code === '23503') e = new AppError(409, 'conflict', 'This is linked to other records, or a selected record no longer exists');
  else if (err?.code === '23514') e = new AppError(422, 'validation_failed', err.constraint ? 'Some values are not allowed' : err.message);
  else if (err?.code === 'LIMIT_FILE_SIZE') e = new AppError(413, 'too_large', 'That file is too large');
  else if (err?.name === 'MulterError') e = new AppError(400, 'bad_request', 'That upload could not be read');
  else if (err?.type === 'entity.parse.failed') e = new AppError(400, 'bad_request', 'The request body is not valid JSON');
  else if (err?.type === 'entity.too.large') e = new AppError(413, 'too_large', 'The request is too large');
  if (e instanceof AppError) return void res.status(e.status).json({ error: { code: e.code, message: e.message, fields: e.fields } });
  logger.error({ err, method: req.method, url: req.url }, 'Unhandled error');
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } });
};
app.use(onError);
