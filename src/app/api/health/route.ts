import { config } from '@/lib/env';
import { query } from '@/lib/db';
import { json } from '@/lib/http';
import { pushConfigured } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** Liveness probe: says whether the deployment can reach its database. */
export async function GET(): Promise<Response> {
  let database = 'not_configured';
  if (config.databaseUrl !== '') {
    try {
      await query('select 1');
      database = 'ok';
    } catch {
      database = 'error';
    }
  }

  return json(
    {
      ok: true,
      service: 'syncdok',
      version: config.version,
      database,
      push: pushConfigured() ? 'configured' : 'disabled',
      time: new Date().toISOString(),
    },
    { status: 200 },
  );
}
