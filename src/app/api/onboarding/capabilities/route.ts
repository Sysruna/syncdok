import { json } from '@/lib/http';
import { getOnboardingCapabilities } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

/** Unauthenticated, stateless, zero-DB capability & ToS tier discovery. */
export async function GET(): Promise<Response> {
  return json(getOnboardingCapabilities());
}
