/**
 * Minimal error type shared by every route. `handle()` turns it into a JSON
 * response, so route bodies can `throw` instead of branching on status codes.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export function badRequest(code: string, message?: string): HttpError {
  return new HttpError(400, code, message);
}

export function unauthorized(message = 'Missing or invalid credentials'): HttpError {
  return new HttpError(401, 'unauthorized', message);
}

export function forbidden(message = 'Not allowed'): HttpError {
  return new HttpError(403, 'forbidden', message);
}

export function notFound(code = 'not_found'): HttpError {
  return new HttpError(404, code);
}

export function conflict(code: string, message?: string): HttpError {
  return new HttpError(409, code, message);
}

export function unavailable(code: string, message?: string): HttpError {
  return new HttpError(503, code, message);
}

interface JsonInit {
  status?: number;
  headers?: Record<string, string>;
}

export function json(data: unknown, init: JsonInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(init.headers ?? {}),
    },
  });
}

/** Wrap a route body: HTTP errors become JSON, anything else becomes a 500. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ ok: false, error: error.code, message: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Unexpected error';
    // Never leak connection strings or stack traces to callers.
    console.error('[syncdok] unhandled route error:', message);
    return json({ ok: false, error: 'internal_error' }, { status: 500 });
  }
}

const MAX_BODY_BYTES = 256 * 1024;

/** Read a JSON object body, rejecting oversized or non-object payloads. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw badRequest('body_too_large');
  if (raw.trim() === '') return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw badRequest('invalid_json');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw badRequest('invalid_json', 'Body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

export function requireString(
  body: Record<string, unknown>,
  field: string,
  opts: { min?: number; max?: number } = {},
): string {
  const value = body[field];
  if (typeof value !== 'string') throw badRequest(`${field}_required`);
  const trimmed = value.trim();
  const min = opts.min ?? 1;
  const max = opts.max ?? 8000;
  if (trimmed.length < min) throw badRequest(`${field}_required`);
  if (trimmed.length > max) throw badRequest(`${field}_too_long`);
  return value.trim();
}

export function optionalString(
  body: Record<string, unknown>,
  field: string,
  max = 4000,
): string | undefined {
  const value = body[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw badRequest(`${field}_invalid`);
  if (value.length > max) throw badRequest(`${field}_too_long`);
  return value.trim();
}

export function optionalBoolean(
  body: Record<string, unknown>,
  field: string,
  fallback = false,
): boolean {
  const value = body[field];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') throw badRequest(`${field}_invalid`);
  return value;
}

export function optionalInt(
  body: Record<string, unknown>,
  field: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = body[field];
  if (value === undefined || value === null) return fallback;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) throw badRequest(`${field}_invalid`);
  return Math.min(Math.max(Math.trunc(parsed), min), max);
}

export function stringArray(body: Record<string, unknown>, field: string, max = 50): string[] {
  const value = body[field];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest(`${field}_invalid`);
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw badRequest(`${field}_invalid`);
    const trimmed = item.trim();
    if (trimmed !== '' && !out.includes(trimmed)) out.push(trimmed);
    if (out.length > max) throw badRequest(`${field}_too_many`);
  }
  return out;
}
