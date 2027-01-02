import { existsSync } from 'node:fs';
import { join } from 'node:path';
import compression from 'compression';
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
import { guardSpace } from './lib/space.ts';
import { images } from './lib/storage.ts';
import { logger } from './logger.ts';
import { seoFiles, seoPage } from './lib/seo.ts';
import './modules/auth.ts';
import './modules/categories.ts';
import './modules/services.ts';
import './modules/locations.ts';
import './modules/stalls.ts';
import './modules/owner.ts';
import './modules/delivery.ts';
import './modules/providers.ts';
import './modules/customers.ts';
import './modules/bookings.ts';
import './modules/payments.ts';
import './modules/wallet.ts';
import './modules/customer-wallet.ts';
import './modules/reviews.ts';
import './modules/promotions.ts';
import './modules/translations.ts';
import './modules/reports.ts';
import './modules/admin.ts';
import { again } from './lib/again.ts';
import './modules/public.ts';
import './modules/apps.ts';
import './modules/mobile.ts';
import './modules/bills.ts';
import { claude } from './modules/claude.ts';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.TRUST_PROXY);
if (!config.isTest) app.use(pinoHttp({ logger, serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) }, customLogLevel: (_q, r, e) => (e || r.statusCode >= 500 ? 'error' : r.statusCode >= 400 ? 'warn' : 'debug') }));
app.use(compression());
app.use(helmet({
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Google's window reports back to the page
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://*.cashfree.com'], 'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
    // Google's sign-in button and Cashfree's payment window
    'script-src': ["'self'", 'https://accounts.google.com/gsi/client', 'https://sdk.cashfree.com'], 'connect-src': ["'self'", 'https://accounts.google.com/gsi/', 'https://*.cashfree.com'],
    'frame-src': ["'self'", 'https://accounts.google.com/gsi/', 'https://*.cashfree.com'], 'form-action': ["'self'", 'https://*.cashfree.com'], 'upgrade-insecure-requests': config.isProd ? [] : null } },
}));
app.use(cors({ origin: config.webOrigins, credentials: true, exposedHeaders: ['Content-Disposition'] }));
if (config.APP_ENV !== 'prod') app.use((_q, r, next) => { r.set('X-Robots-Tag', 'noindex'); next(); }); // test copies stay out of search results
app.use('/uploads', images, (_q, r) => { r.status(404).end(); });

app.get('/health', async (_q, r) => { await pool.query('SELECT 1'); r.json({ status: 'ok', build: process.env.BUILD }); }); // the build tells the pipeline when production has the new version
const api = express.Router();
api.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => config.isTest, message: { error: { code: 'rate_limited', message: 'Too many requests. Please slow down.' } } }));
api.use(guardSpace, express.json({ limit: '2mb', verify: (q, _r, buf) => { if (q.url?.startsWith('/payments/')) (q as Request & { raw?: string }).raw = buf.toString('utf8'); } }), cookieParser());
api.get('/openapi.json', (_q, r) => { r.json(openapi()); });
api.use('/docs', swagger.serve, swagger.setup(null as any, { swaggerOptions: { url: '/api/v1/openapi.json' }, customSiteTitle: 'Shaan API', customCss: '.topbar{display:none}' }));
api.use(again);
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
app.use(claude);
seoFiles(app);
const PATHS = { web: '/admin', provider: '/work', site: '/' };
for (const name of ['provider', 'web', 'site'] as const) {
  const dist = join(import.meta.dirname, `../../${name}/dist`);
  if (!existsSync(dist)) continue;
  const files = express.static(dist, { index: false, maxAge: '1h', setHeaders: (r, file) => { if (/[\\/]assets[\\/]/.test(file)) r.set('Cache-Control', 'public, max-age=31536000, immutable'); } }); // names in /assets change with their content
  if (config.ONE_ADDRESS) {
    app.use(PATHS[name], files);
    if (name === 'web') { app.get(/^\/admin(\/|$)/, (_q, r) => { r.set('X-Robots-Tag', 'noindex').sendFile(join(dist, 'index.html')); }); continue; }
    const page = seoPage(join(dist, 'index.html'));
    app.get(name === 'site' ? /^\/(?!api\/)/ : /^\/work(\/|$)/, async (q, r) => { r.set('Cache-Control', 'no-cache').type('html').send((await page(q.path)).html); });
    continue;
  }
  app.use((q, r, next) => (appFor(q) === name ? files(q, r, next) : next()));
  app.get(/^\/(?!api\/)/, (q, r, next) => (appFor(q) === name ? r.sendFile(join(dist, 'index.html')) : next()));
}

const CONSTRAINTS: Record<string, string> = {
  service_categories_slug_key: 'That URL slug is already used by another category', services_slug_key: 'That URL slug is already used by another service',
  customers_office_phone_uq: 'A customer with this phone number already exists', providers_phone_key: 'A provider with this phone number already exists',
  users_email_uq: 'An account with this email already exists', users_phone_uq: 'An account with this phone number already exists',
  coupons_code_key: 'That coupon code is already in use', locations_name_uq: 'A location with this name already exists here',
  withdrawals_one_open_uq: 'You already have a withdrawal waiting', reviews_booking_id_key: 'This booking has already been reviewed',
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
