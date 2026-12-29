// The office writes in English. Telugu and Hindi are made from it here, once per text, and kept in `auto_texts`.
// Only text that every visitor of the website can read is sent: names, descriptions and offers. Nothing about people.
import { config } from '../config.ts';
import { pool, rows } from '../db.ts';
import { logger } from '../logger.ts';

/** English text that customers or providers see and nobody has translated, for one language ($1). */
const MISSING = `
  WITH texts AS (
    SELECT e.name src, t.name done, 1 first FROM service_translations e JOIN services s ON s.id = e.service_id AND s.deleted_at IS NULL LEFT JOIN service_translations t ON t.service_id = e.service_id AND t.language = $1 WHERE e.language = 'en'
    UNION ALL SELECT e.name, t.name, 1 FROM category_translations e LEFT JOIN category_translations t ON t.category_id = e.category_id AND t.language = $1 WHERE e.language = 'en'
    UNION ALL SELECT e.description, t.description, 2 FROM category_translations e LEFT JOIN category_translations t ON t.category_id = e.category_id AND t.language = $1 WHERE e.language = 'en'
    UNION ALL SELECT x.src, x.done, 2 FROM service_translations e JOIN services s ON s.id = e.service_id AND s.deleted_at IS NULL LEFT JOIN service_translations t ON t.service_id = e.service_id AND t.language = $1
      CROSS JOIN LATERAL (VALUES (e.short_description, t.short_description), (e.description, t.description), (e.booking_requirements, t.booking_requirements)) x(src, done) WHERE e.language = 'en'
    UNION ALL SELECT i, '', 2 FROM service_translations e JOIN services s ON s.id = e.service_id AND s.deleted_at IS NULL LEFT JOIN service_translations t ON t.service_id = e.service_id AND t.language = $1 CROSS JOIN unnest(e.inclusions) i WHERE e.language = 'en' AND coalesce(t.inclusions, '{}') = '{}'
    UNION ALL SELECT f->'label'->>'en', f->'label'->>$1, 1 FROM service_categories, jsonb_array_elements(fields) f
    UNION ALL SELECT o->>'en', o->>$1, 1 FROM service_categories, jsonb_array_elements(fields) f, jsonb_array_elements(f->'options') o
    UNION ALL SELECT x, (SELECT value FROM ui_translations WHERE key = x AND language = $1), 1 FROM service_categories, unnest(units) x
    UNION ALL SELECT f->'label'->>'en', f->'label'->>$1, 1 FROM services, jsonb_array_elements(own_fields) f WHERE deleted_at IS NULL
    UNION ALL SELECT o->>'en', o->>$1, 1 FROM services, jsonb_array_elements(own_fields) f, jsonb_array_elements(f->'options') o WHERE deleted_at IS NULL
    UNION ALL SELECT description, '', 2 FROM stalls WHERE deleted_at IS NULL
    UNION ALL SELECT x, '', 2 FROM promotions p CROSS JOIN LATERAL (VALUES (p.name), (p.description)) v(x) WHERE p.is_active AND p.ends_at >= current_date
  )
  INSERT INTO auto_texts (language, hash, source, next_at) SELECT DISTINCT ON (md5(src)) $1, md5(src), src, now() + first * interval '1 millisecond' FROM texts WHERE coalesce(src, '') <> '' AND coalesce(done, '') = '' AND src ~ '[A-Za-z]' ORDER BY md5(src), first
  ON CONFLICT DO NOTHING`;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
/** When the English changes, a Telugu or Hindi text that stayed as it was no longer fits. It is emptied, so that ours takes its place. */
export function follow<T extends Record<string, any>>(before: Record<string, Record<string, any>>, now: Record<string, T | undefined>, code: string, main: string): T {
  const v = { ...now[code]! } as Record<string, any>, old = before[code], en = before[main], next = now[main];
  if (code !== main && old && en && next) for (const k of Object.keys(v)) { const col = k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`); if (!k.startsWith('seo') && !same(en[col], next[k]) && same(old[col], v[k])) v[k] = Array.isArray(v[k]) ? [] : ''; }
  return v as T;
}

export type Ask = (text: string, to: string) => Promise<string>;
class Busy extends Error {}
const SCRIPT: Record<string, RegExp> = { te: /[\u0C00-\u0C7F]/, hi: /[\u0900-\u097F]/ };
/** MyMemory, a free public translation service. It takes up to 500 bytes at a time. */
const myMemory: Ask = async (text, to) => {
  const r = await fetch(`https://api.mymemory.translated.net/get?${new URLSearchParams({ q: text, langpair: `en|${to}` })}`, { signal: AbortSignal.timeout(15_000) });
  if (r.status === 429) throw new Busy('The free daily limit is used up');
  const j = (await r.json()) as { responseStatus: number | string; quotaFinished?: boolean; responseData?: { translatedText?: string } }, out = j.responseData?.translatedText?.trim() ?? '';
  if (j.quotaFinished || Number(j.responseStatus) === 429 || /MYMEMORY WARNING/i.test(out)) throw new Busy('The free daily limit is used up');
  if (Number(j.responseStatus) !== 200) throw new Error(`Translation answered ${j.responseStatus}`);
  return out;
};
/** Sentences together up to 450 letters, so that nothing is cut in the middle. */
export function pieces(text: string) {
  const out: string[] = [];
  for (const part of text.split(/(?<=[.!?])\s+|\n+/).flatMap((s) => s.match(/.{1,450}(?:\s|$)|.{1,450}/g) ?? [])) { const last = out.at(-1); if (last !== undefined && last.length + part.length < 450) out[out.length - 1] = `${last} ${part.trim()}`; else if (part.trim()) out.push(part.trim()); }
  return out;
}

let running = false, rest = 0;
/** Finds new English text and translates a few at a time. Names come first. */
export async function translateNew(ask: Ask = myMemory) {
  if (running || Date.now() < rest) return;
  running = true;
  try {
    for (const l of await rows(`SELECT code FROM languages WHERE is_active AND code <> 'en'`)) await pool.query(MISSING, [l.code]);
    for (let n = 0; n < 40; n++) {
      // Claimed first, so two copies of the program never ask for the same text.
      const [x] = await rows(`UPDATE auto_texts SET tries = tries + 1, next_at = now() + tries * interval '30 minutes' + interval '10 minutes' WHERE (language, hash) IN (SELECT language, hash FROM auto_texts WHERE value IS NULL AND tries < 8 AND next_at <= now() ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING language, hash, source`);
      if (!x) break;
      try {
        const known = (await rows('SELECT value FROM ui_translations WHERE key = $1 AND language = $2', [x.source, x.language]))[0]?.value, parts: string[] = [];
        if (!known) for (const p of pieces(x.source)) parts.push(await ask(p, x.language));
        const value = known || parts.join(' '), script = SCRIPT[x.language];
        if (!value || (script && !script.test(value))) throw new Error('No usable translation came back');
        await pool.query('UPDATE auto_texts SET value = $3 WHERE language = $1 AND hash = $2', [x.language, x.hash, value]);
      } catch (e) {
        if (!(e instanceof Busy)) { logger.warn({ err: e }, 'A text could not be translated'); continue; }
        await pool.query('UPDATE auto_texts SET tries = tries - 1 WHERE language = $1 AND hash = $2', [x.language, x.hash]);
        rest = Date.now() + 60 * 60_000; logger.warn('Translating waits an hour: the free daily limit is used up'); break;
      }
    }
  } finally { running = false; }
}
/** For after the office saved something, so the other languages follow within seconds. */
export const translateSoon = () => { if (!config.isTest) setTimeout(() => { translateNew().catch((e) => logger.warn({ err: e }, 'Translating failed')); }, 1500).unref(); };
