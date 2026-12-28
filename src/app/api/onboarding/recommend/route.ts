import { handle, json, readJson } from '@/lib/http';
import { recommendOnboarding } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

/** Unauthenticated, stateless, zero-DB ToS-safe onboarding recommender. */
export async function POST(request: Request): Promise<Response> {
  return handle(async () => {
    const body = await readJson(request);
    const traceId = request.headers.get('x-trace-id') || undefined;
    const result = recommendOnboarding(body, traceId);
    if (!result.ok) {
      return new Response(JSON.stringify(result.problem), {
        status: result.status,
        headers: {
          'content-type': 'application/problem+json; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }
    return json(result.data, { status: result.status });
  });
}
