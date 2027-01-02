import type { Request } from 'express';
import { rows } from '../db.ts';

let cache: { at: number; codes: string[]; fallback: string } | undefined;
export async function languages() {
  if (!cache || Date.now() - cache.at > 30_000) {
    const l = await rows('SELECT code, is_default FROM languages WHERE is_active ORDER BY sort_order');
    cache = { at: Date.now(), codes: l.map((x) => x.code), fallback: l.find((x) => x.is_default)?.code ?? 'en' };
  }
  return cache;
}
export const clearLanguageCache = () => { cache = undefined; };

/** ?lang= wins, then Accept-Language, then the default language. */
export async function requestLanguage(req: Request) {
  const l = await languages();
  const wanted = String(req.query.lang ?? req.headers['x-language'] ?? '');
  return l.codes.includes(wanted) ? wanted : (l.codes.length && req.acceptsLanguages(l.codes)) || l.fallback;
}

/** SQL for one translated column. What the office typed comes first, then our own translation of the English, then the default language. Empty strings also fall back. `lang` is a bound placeholder. */
/** What a booking is called: its service, and how many more things are in the basket. */
export const jobName = (lang: string) => `(${tr('service', 'name', 'b.service_id', lang)} || CASE WHEN b.more > 0 THEN ' +' || b.more ELSE '' END)`;
export const jobNameOf = () => `(${nameOf('service', 'b.service_id')} || CASE WHEN b.more > 0 THEN ' +' || b.more ELSE '' END)`;
export const tr = (kind: 'service' | 'category', col: string, idSql: string, lang: string) =>
  `(SELECT CASE WHEN xt.language = ${lang} THEN xt.${col} ELSE coalesce(auto_text(xt.${col}, ${lang}), xt.${col}) END FROM ${kind}_translations xt JOIN languages xl ON xl.code = xt.language
    WHERE xt.${kind}_id = ${idSql} AND xt.${col}::text NOT IN ('', '{}') AND (xt.language = ${lang} OR xl.is_default)
    ORDER BY (xt.language = ${lang}) DESC LIMIT 1)`;
/** Default-language name, for admin tables. */
export const nameOf = (kind: 'service' | 'category', idSql: string) =>
  `(SELECT xt.name FROM ${kind}_translations xt JOIN languages xl ON xl.code = xt.language WHERE xt.${kind}_id = ${idSql} ORDER BY xl.is_default DESC, xl.sort_order LIMIT 1)`;
export const placeOf = (idSql: string) =>
  `(SELECT string_agg(anc.name, ', ' ORDER BY array_position(plc.path, anc.id) DESC) FROM locations plc JOIN locations anc ON anc.id = ANY(plc.path) AND anc.type NOT IN ('country','state') WHERE plc.id = ${idSql})`;
