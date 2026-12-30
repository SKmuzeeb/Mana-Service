import { app } from './app.ts';
import { config } from './config.ts';
import { pool } from './db.ts';
import { migrate } from './lib/migrate.ts';
import { ringSoon } from './lib/offers.ts';
import { issueMissing, sendBills } from './lib/bills.ts';
import { sendInvites } from './lib/invites.ts';
import { fromLog, loadTeam } from './lib/problems.ts';
import { logger, onTrouble } from './logger.ts';
import { checkRefunds } from './lib/refunds.ts';
import { translateNew } from './lib/translate.ts';
import { watchVisits } from './lib/visits.ts';
import { clearUnpaid } from './modules/payments.ts';

onTrouble((args) => { void fromLog(args); });
// After one of these nothing can be trusted, so the host starts us again. The office is told first.
for (const kind of ['uncaughtException', 'unhandledRejection'] as const) process.on(kind, async (e: unknown) => {
  setTimeout(() => process.exit(1), 5000).unref();
  onTrouble(undefined); logger.fatal({ err: e }, 'The server stopped');
  await fromLog([{ err: e instanceof Error ? e : new Error(String(e)) }, 'The server stopped']);
  process.exit(1);
});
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
await pool.query(`DELETE FROM problems WHERE last_at < now() - interval '90 days'`);
await loadTeam();
await issueMissing();
const server = app.listen(config.PORT, () => logger.info(`Homiwell API on http://localhost:${config.PORT} (docs at /api/v1/docs)`));
// The host in front of us keeps its lines open for longer than the usual 5 seconds. A line that we closed first can lose an answer.
server.keepAliveTimeout = 120_000; server.headersTimeout = 125_000;
setInterval(ringSoon, 5000).unref();
setInterval(() => { clearUnpaid().catch((e) => logger.error({ err: e }, 'Clearing unpaid bookings failed')); }, 60_000).unref();
setInterval(() => { sendBills().catch((e) => logger.error({ err: e }, 'Emailing bills failed')); }, 20_000).unref();
setInterval(sendInvites, 20_000).unref();
setInterval(() => { translateNew().catch((e) => logger.warn({ err: e }, 'Translating failed')); }, 60_000).unref();
setInterval(() => { watchVisits().catch((e) => logger.error({ err: e }, 'Watching the visits failed')); }, 60_000).unref();
setInterval(() => { checkRefunds().catch((e) => logger.error({ err: e }, 'Checking the refunds failed')); }, 5 * 60_000).unref();
setInterval(() => { loadTeam().catch(() => {}); }, 10 * 60_000).unref();
if (!config.isProd) for (const port of [config.SITE_PORT, config.PROVIDER_PORT]) app.listen(port).on('error', (err) => logger.warn({ err, port }, 'This port is busy, so phones cannot open one of the websites'));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(() => pool.end().then(() => process.exit(0))); setTimeout(() => process.exit(1), 8000).unref(); });
