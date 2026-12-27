import { app } from './app.ts';
import { config } from './config.ts';
import { pool } from './db.ts';
import { migrate } from './lib/migrate.ts';
import { ringSoon } from './lib/offers.ts';
import { logger } from './logger.ts';
import { clearUnpaid } from './modules/payments.ts';

pool.on('error', (err) => logger.error({ err }, 'Database connection lost'));
// `npm run dev` starts the database and the API together, so give it time to come up.
for (let i = 0; ; i++) {
  try { await pool.query('SELECT 1'); break; } catch (e) {
    if (i >= 30) { logger.fatal({ err: e }, 'Cannot reach PostgreSQL'); process.exit(1); }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const applied = await migrate();
if (applied.length) logger.info({ applied }, 'Migrations applied');
await pool.query(`DELETE FROM sessions WHERE expires_at < now() - interval '7 days'`);
const server = app.listen(config.PORT, () => logger.info(`Seva Connect API on http://localhost:${config.PORT} (docs at /api/v1/docs)`));
setInterval(ringSoon, 5000).unref();
setInterval(() => { clearUnpaid().catch((e) => logger.error({ err: e }, 'Clearing unpaid bookings failed')); }, 60_000).unref();
if (!config.isProd) for (const port of [config.SITE_PORT, config.PROVIDER_PORT]) app.listen(port).on('error', (err) => logger.warn({ err, port }, 'This port is busy, so phones cannot open one of the websites'));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(() => pool.end().then(() => process.exit(0))); setTimeout(() => process.exit(1), 8000).unref(); });
