import type { Response } from 'express';

const cell = (v: unknown) => {
  let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets running it as a formula
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
export function sendCsv(res: Response, name: string, columns: [header: string, key: string][], data: Record<string, unknown>[]) {
  const lines = [columns.map((c) => cell(c[0])), ...data.map((r) => columns.map((c) => cell(r[c[1]])))].map((l) => l.join(','));
  res.type('text/csv; charset=utf-8').attachment(`mana-${name}-${new Date().toISOString().slice(0, 10)}.csv`);
  res.send(`\uFEFF${lines.join('\r\n')}`); // BOM so Excel reads Telugu and Hindi correctly
}

/** RFC 4180 parser: quoted cells, escaped quotes, CRLF. First line is the header. */
export function parseCsv(input: string): Record<string, string>[] {
  const table: string[][] = [[]];
  let cur = '', quoted = false;
  const s = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { table.at(-1)!.push(cur); cur = ''; }
    else if (c === '\n') { table.at(-1)!.push(cur); cur = ''; table.push([]); }
    else if (c !== '\r') cur += c;
  }
  table.at(-1)!.push(cur);
  const [head, ...body] = table;
  const keys = head!.map((h) => h.trim().toLowerCase());
  return body.filter((r) => r.some((v) => v.trim())).map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}
