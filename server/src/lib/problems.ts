// When something breaks on the server, a website or an app, the office hears about it: a popup in Admin and an email. Nothing private is kept.
import { createHash } from 'node:crypto';
import { config } from '../config.ts';
import { pool } from '../db.ts';
import { logger } from '../logger.ts';
import { notifyTeam } from './activity.ts';
import { esc, layout, mailReady, sendMail } from './mail.ts';

export const SOURCES = { server: 'Server', admin: 'Admin', customer_site: 'Customer website', provider_site: 'Provider website', customer_app: 'Customer app', provider_app: 'Provider app' } as const;
export type Source = keyof typeof SOURCES;
export interface Problem { source: Source; message: string; detail?: string; place?: string; version?: string }
const DAY_LIMIT = 12, NEW_A_DAY = 100;

/** Takes out what could belong to a person: addresses, numbers, ids, codes and what follows a question mark. */
export const clean = (s: string, max: number) => s.replace(/\?[^\s)"']*/g, '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '(email)').replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b|\b[0-9a-f]{24,}\b|\beyJ[\w.-]+/gi, '(id)').replace(/\+?\d[\d -]{8,}\d/g, '(number)').trim().slice(0, max);
/** The same fault always gives the same mark, whichever line numbers or amounts it mentions. */
const mark = (p: Problem) => createHash('sha256').update(`${p.source}|${p.message.replace(/\d+/g, '#')}`).digest('hex');

let team: string[] = [], alone = 0;
/** Kept in memory, so that an email can still go out when the database is the thing that broke. */
export async function loadTeam() { team = (await pool.query(`SELECT DISTINCT u.email FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_key = 'problems.view' WHERE u.user_type = 'admin' AND u.is_active AND u.email IS NOT NULL`)).rows.map((r) => r.email); }
/** What tests would have emailed. */
export const warned: string[] = [];
async function mailTeam(p: Problem, note: string) {
  if (config.isTest) { warned.push(p.message); return; }
  if (config.APP_ENV !== 'prod' || !mailReady() || !team.length) return;
  const admin = config.SITE_URL ? `${config.SITE_URL}/admin/settings?tab=problems` : '', where = [SOURCES[p.source], p.version, p.place].filter(Boolean).join(' · ');
  await sendMail({ to: team.join(', '), subject: `Homiwell alert: something broke (${SOURCES[p.source]})`, text: `${where}\n\n${p.message}\n\n${note}\n${admin}`,
    html: layout(`<p style="margin:0 0 6px;font-size:13px;color:#494845">${esc(where)}</p><p style="margin:0 0 16px;font-size:16px;font-weight:bold;color:#0F1E3A">${esc(p.message)}</p><p style="margin:0 0 16px;font-size:14px;line-height:21px;color:#494845">${esc(note)}</p>${admin && `<a href="${esc(admin)}" style="display:inline-block;background:#E6BD76;color:#0F1E3A;text-decoration:none;font-weight:bold;border-radius:10px;padding:12px 20px">Open in Admin</a>`}`, 'Homiwell') });
}

/** Counts the fault. The office is told when it is new, when it comes back after being fixed, and at most once a day while it goes on. Never throws. */
export async function reportProblem(raw: Problem) {
  const p: Problem = { source: raw.source, message: clean(raw.message, 300) || 'Unknown error', detail: clean(raw.detail ?? '', 2000), place: clean(raw.place ?? '', 200), version: (raw.version ?? '').slice(0, 40) };
  try {
    const id = mark(p);
    if (p.source !== 'server' && !(await pool.query('SELECT 1 FROM problems WHERE fingerprint = $1', [id])).rowCount && (await pool.query(`SELECT count(*) n FROM problems WHERE source <> 'server' AND first_at > now() - interval '1 day'`)).rows[0].n >= NEW_A_DAY) return; // anyone can send these, so they cannot fill the database
    // Of two that arrive together, only one finds told_at old enough.
    const x = (await pool.query(`INSERT INTO problems (fingerprint, source, message, detail, place, version) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (fingerprint) DO UPDATE SET times = problems.times + 1, last_at = now(), detail = excluded.detail, place = excluded.place, version = excluded.version, told_at = CASE WHEN problems.fixed_at IS NOT NULL THEN NULL ELSE problems.told_at END, fixed_at = NULL, fixed_by = NULL RETURNING id, times`, [id, p.source, p.message, p.detail, p.place, p.version])).rows[0];
    if (!(await pool.query(`UPDATE problems SET told_at = now() WHERE id = $1 AND (told_at IS NULL OR told_at < now() - interval '1 day')`, [x.id])).rowCount) return;
    await notifyTeam('problems.view', { type: 'alert', title: `Something broke: ${SOURCES[p.source]}`, body: p.message.slice(0, 200), link: '/settings?tab=problems' });
    const today = (await pool.query(`SELECT count(*) n FROM problems WHERE told_at > now() - interval '1 day'`)).rows[0].n;
    if (today <= DAY_LIMIT) await mailTeam(p, x.times > 1 ? `It has happened ${x.times} times.` : 'It happened for the first time.');
  } catch (e) {
    logger.warn({ reason: (e as Error).message }, 'A problem could not be saved');
    if (Date.now() - alone < 60 * 60_000) return;
    alone = Date.now();
    await mailTeam(p, 'The database could not be reached either, so this may stop the whole service. At most one such email is sent in an hour.').catch(() => {});
  }
}
/** Every error that the server writes in its log is also reported. */
export function fromLog(args: unknown[]) {
  const [a, b] = args, o = (a && typeof a === 'object' ? a : {}) as Record<string, any>, text = String(typeof a === 'string' ? a : b ?? '');
  if (o.res) return; // the request log repeats what was already written
  const err = o.err as Error | undefined, why = err?.message ?? o.reason;
  return reportProblem({ source: 'server', message: text === 'Unhandled error' ? String(why ?? text) : [text, why].filter(Boolean).join(': '), detail: err?.stack, place: o.url ? `${o.method} ${o.url}` : '', version: '' });
}
