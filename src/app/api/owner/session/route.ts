import { config } from '@/lib/env';
import { badRequest, handle, json, readJson, requireString } from '@/lib/http';
import {
  isOwnerRequest,
  ownerCookieHeader,
  readCookie,
  signOwnerSession,
  safeEqual,
  OWNER_COOKIE,
} from '@/lib/auth';
import { pushConfigured } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** Is this browser signed in, and what does the console need to start? */
export async function GET(request: Request): Promise<Response> {
  return handle(async () => {
    return json({
      ok: true,
      authenticated: isOwnerRequest(request),
      pushConfigured: pushConfigured(),
      vapidPublicKey: config.vapid.publicKey || null,
      consoleUrl: `${config.baseUrl}/console`,
      version: config.version,
    });
  });
}

/** Sign in with the owner key; the response sets an HMAC-signed cookie. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    if (config.ownerKey === '') {
      throw badRequest('owner_key_not_configured', 'Set SYNCDOK_OWNER_KEY on the server');
    }
    const body = await readJson(request);
    const key = requireString(body, 'key', { min: 8, max: 500 });
    if (!safeEqual(key, config.ownerKey)) {
      return json({ ok: false, error: 'invalid_key' }, { status: 401 });
    }
    const maxAge = config.consoleSessionHours * 3600;
    const cookie = signOwnerSession(Date.now() + maxAge * 1000);
    return json(
      { ok: true, authenticated: true, expiresInSeconds: maxAge },
      { headers: { 'set-cookie': ownerCookieHeader(cookie, maxAge) } },
    );
  });
}

/** Sign out. */
export async function DELETE(request: Request): Promise<Response> {
  return handle(async () => {
    const had = readCookie(request, OWNER_COOKIE) !== null;
    return json(
      { ok: true, signedOut: had },
      { headers: { 'set-cookie': `${OWNER_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` } },
    );
  });
}
