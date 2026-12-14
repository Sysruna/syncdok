/**
 * Web Push (feature 4). Standard VAPID only — no third-party push service.
 * When VAPID keys are not configured, sending is a no-op that reports
 * `skipped`, so the handoff itself still works in development.
 */
import webpush from 'web-push';

import { config } from '@/lib/env';
import type { PushSubscriptionRecord } from '@/lib/auth';

export interface PushResult {
  configured: boolean;
  sent: number;
  removed: number;
  failed: number;
}

let initialised = false;

export function pushConfigured(): boolean {
  return config.vapid.publicKey !== '' && config.vapid.privateKey !== '';
}

function ensureInitialised(): void {
  if (initialised || !pushConfigured()) return;
  webpush.setVapidDetails(config.vapid.subject, config.vapid.publicKey, config.vapid.privateKey);
  initialised = true;
}

export interface HandoffPushPayload {
  handoffId: string;
  agentName: string;
  question: string;
  secret: boolean;
  expiresAt: string;
}

export function handoffPayload(payload: HandoffPushPayload): string {
  return JSON.stringify({
    type: 'handoff',
    title: `${payload.agentName} needs you`,
    body: payload.question.length > 120 ? `${payload.question.slice(0, 117)}…` : payload.question,
    url: `${config.baseUrl}/console#handoff-${payload.handoffId}`,
    handoffId: payload.handoffId,
    secret: payload.secret,
    expiresAt: payload.expiresAt,
  });
}

/**
 * Deliver to every subscription. Dead endpoints (404/410) are reported so the
 * caller can drop them from the owner's list.
 */
export async function sendHandoffPush(
  subscriptions: PushSubscriptionRecord[],
  payload: HandoffPushPayload,
): Promise<{ result: PushResult; deadEndpoints: string[] }> {
  const result: PushResult = { configured: pushConfigured(), sent: 0, removed: 0, failed: 0 };
  const deadEndpoints: string[] = [];
  if (!pushConfigured() || subscriptions.length === 0) return { result, deadEndpoints };

  ensureInitialised();
  const body = handoffPayload(payload);

  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(subscription as unknown as webpush.PushSubscription, body, {
        TTL: 300,
        urgency: 'high',
      });
      result.sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        deadEndpoints.push(subscription.endpoint);
        result.removed += 1;
      } else {
        result.failed += 1;
        console.warn('[syncdok] push failed:', statusCode ?? (error as Error).message);
      }
    }
  }
  return { result, deadEndpoints };
}
