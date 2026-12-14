import { query } from '@/lib/db';
import { badRequest, handle, json, readJson } from '@/lib/http';
import { ownerRow, requireOwner } from '@/lib/auth';
import type { PushSubscriptionRecord } from '@/lib/auth';
import { pushConfigured } from '@/lib/push';

export const dynamic = 'force-dynamic';

const MAX_SUBSCRIPTIONS = 10;

function parseSubscription(raw: unknown): PushSubscriptionRecord {
  if (raw === null || typeof raw !== 'object') throw badRequest('subscription_invalid');
  const candidate = raw as Record<string, unknown>;
  const endpoint = candidate.endpoint;
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 2000) {
    throw badRequest('subscription_invalid', 'A Web Push subscription needs an https endpoint');
  }
  const keys = candidate.keys as Record<string, unknown> | undefined;
  return {
    endpoint,
    keys: {
      p256dh: typeof keys?.p256dh === 'string' ? keys.p256dh : undefined,
      auth: typeof keys?.auth === 'string' ? keys.auth : undefined,
    },
    expirationTime: typeof candidate.expirationTime === 'number' ? candidate.expirationTime : null,
  };
}

/** Register this browser as one of the owner's push targets. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const body = await readJson(request);
    const subscription = parseSubscription(body.subscription);
    const owner = await ownerRow();

    const existing = owner.push_subscriptions ?? [];
    const next = [subscription, ...existing.filter((item) => item.endpoint !== subscription.endpoint)].slice(
      0,
      MAX_SUBSCRIPTIONS,
    );

    await query(`update agents set push_subscriptions = $2::jsonb where id = $1`, [
      owner.id,
      JSON.stringify(next),
    ]);

    return json({
      ok: true,
      subscriptions: next.length,
      pushConfigured: pushConfigured(),
    });
  });
}

/** Remove a subscription (when the browser permission is revoked). */
export async function DELETE(request: Request): Promise<Response> {
  return handle(async () => {
    await requireOwner(request);
    const url = new URL(request.url);
    const endpoint = url.searchParams.get('endpoint');
    if (!endpoint) throw badRequest('endpoint_required');
    const owner = await ownerRow();
    const next = (owner.push_subscriptions ?? []).filter((item) => item.endpoint !== endpoint);
    await query(`update agents set push_subscriptions = $2::jsonb where id = $1`, [
      owner.id,
      JSON.stringify(next),
    ]);
    return json({ ok: true, subscriptions: next.length });
  });
}
