import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { z } from 'zod';
import { AppError, forbidden } from './errors.ts';
import { authenticate, type AuthUser, type UserType } from './auth.ts';
import type { Permission } from './lib/permissions.ts';

type Schema = z.ZodType;
type Out<S> = S extends Schema ? z.output<S> : undefined;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface RouteDef<A extends UserType | undefined, B, Q> {
  summary: string;
  tag: string;
  /** Who may call this. Omit for public endpoints. */
  auth?: A;
  /** Permission required (admin only). An array means any one of them. */
  perm?: Permission | Permission[];
  body?: B;
  query?: Q;
  use?: RequestHandler[];
}
export interface Ctx<A, B, Q> {
  params: Record<string, string>;
  body: Out<B>;
  query: Out<Q>;
  user: A extends UserType ? AuthUser : undefined;
  req: Request;
  res: Response;
}
interface DocRoute { method: Method; path: string; def: RouteDef<any, any, any> }

export const router = Router();
export const docs: DocRoute[] = [];

/** A handler may return `page(...)` for lists; anything else is wrapped as `{ data }`. */
export class Page {
  data: unknown[];
  meta: { page: number; pageSize: number; total: number };
  constructor(data: unknown[], q: { page: number; pageSize: number }, total: number) {
    this.data = data;
    this.meta = { page: q.page, pageSize: q.pageSize, total };
  }
}

const camelKey = (k: string) => k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
export function camel(v: any): any {
  if (Array.isArray(v)) return v.map(camel);
  if (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [camelKey(k), camel(x)]));
  }
  return v;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parse(schema: Schema | undefined, value: unknown, where: string) {
  if (!schema) return undefined;
  const r = schema.safeParse(value ?? {});
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.') || where] ??= i.message;
  throw new AppError(422, 'validation_failed', 'Please check the highlighted fields', fields);
}

/** Registers a route once for Express, validation, authorisation and the OpenAPI document. */
// POST answers 201 unless the handler sets `res.locals.ok`, for actions that create nothing.
export function route<A extends UserType | undefined = undefined, B extends Schema | undefined = undefined, Q extends Schema | undefined = undefined>(
  method: Method, path: string, def: RouteDef<A, B, Q>, handler: (c: Ctx<A, B, Q>) => unknown,
) {
  docs.push({ method, path, def });
  router[method](path, ...(def.use ?? []), async (req: Request, res: Response, _next: NextFunction) => {
    let user: AuthUser | undefined;
    if (def.auth) {
      user = await authenticate(req, def.auth);
      const need = def.perm ? [def.perm].flat() : [];
      if (need.length && !need.some((p) => user!.permissions.has(p))) throw forbidden();
    }
    for (const [k, v] of Object.entries(req.params)) {
      if ((k === 'id' || k.endsWith('Id')) && !UUID.test(String(v))) throw new AppError(404, 'not_found', 'Not found');
    }
    const result = await handler({
      params: req.params as Record<string, string>, user: user as any, req, res,
      body: parse(def.body, req.body, 'body') as Out<B>, query: parse(def.query, req.query, 'query') as Out<Q>,
    });
    if (res.headersSent) return;
    if (result instanceof Page) return void res.json({ data: camel(result.data), meta: result.meta });
    if (result === undefined) return void res.status(204).end();
    res.status(method === 'post' && !res.locals.ok ? 201 : 200).json({ data: camel(result) });
  });
}

/* ---------- shared schemas ---------- */
export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional().transform((s) => s || undefined),
  sort: z.string().regex(/^-?[a-zA-Z]+$/).optional(),
});
/** Query flag: ?x=true / ?x=false */
export const flag = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
export const csvList = z.string().transform((s) => s.split(',').filter(Boolean)).optional();
export const isoDate = z.iso.date('Use a valid date');
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const text = (max: number, label = 'This field') => z.string().trim().min(1, `${label} is required`).max(max, `Keep this under ${max} characters`);
export const optText = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).default('');
export const phone = z.string().trim().transform((s) => s.replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '')).pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'));
export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));
export const optEmail = z.union([z.literal('').transform(() => null), email]).nullish();
export const password = z.string().min(10, 'Use at least 10 characters').max(128).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number');
export const uploadUrl = z.string().regex(/^\/uploads\/[a-f0-9-]+\.(webp|jpg|png)$/, 'Upload an image first');
export const optUpload = z.union([z.literal('').transform(() => null), uploadUrl]).nullish();
export const slug = z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens').max(120);
export const uuid = z.guid('Choose a valid option');

/** Whitelisted ORDER BY from ?sort=name or ?sort=-createdAt. */
export function orderBy(sort: string | undefined, allowed: Record<string, string>, fallback: string) {
  const col = sort && allowed[sort.replace(/^-/, '')];
  return `ORDER BY ${col ? `${col} ${sort!.startsWith('-') ? 'DESC' : 'ASC'} NULLS LAST, ` : ''}${fallback}`;
}
export const limit = (q: { page: number; pageSize: number }) => `LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`;

export function openapi() {
  const paths: Record<string, any> = {};
  const js = (s: Schema) => { const { $schema, ...rest } = z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as any; return rest; };
  for (const { method, path, def } of docs) {
    const p = path.replace(/:(\w+)/g, '{$1}');
    const query = def.query ? js(def.query) : undefined;
    (paths[p] ??= {})[method] = {
      summary: def.summary, tags: [def.tag],
      description: def.perm ? `Requires permission: \`${[def.perm].flat().join('` or `')}\`` : undefined,
      security: def.auth ? [{ bearer: [] }] : [],
      parameters: [
        ...[...path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })),
        ...Object.entries(query?.properties ?? {}).map(([name, schema]) => ({ name, in: 'query', required: false, schema })),
      ],
      requestBody: def.body ? { required: true, content: { 'application/json': { schema: js(def.body) } } } : undefined,
      responses: {
        200: { description: 'Success: `{ data }`, plus `meta` for lists' },
        ...(def.auth ? { 401: { description: 'Not signed in' }, 403: { description: 'Not allowed' } } : {}),
        ...(def.body || def.query ? { 422: { description: 'Validation failed: `{ error: { code, message, fields } }`' } } : {}),
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Homiwell API', version: '1.0.0', description: 'One API for the admin console and the customer and provider mobile apps. Add `?lang=te` or an `Accept-Language` header to public, customer and provider endpoints for translated content.' },
    servers: [{ url: '/api/v1' }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}
