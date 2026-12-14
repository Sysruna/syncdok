/**
 * Database access. A single lazily-created pg pool per process; nothing
 * connects until a route actually asks for data, which keeps `next build`
 * free of database requirements.
 */
import { Pool, type PoolClient, type QueryResultRow } from 'pg';

import { config } from '@/lib/env';
import { unavailable } from '@/lib/http';

declare global {
  // eslint-disable-next-line no-var
  var __synkdokPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!config.databaseUrl) {
    throw unavailable('database_not_configured', 'DATABASE_URL is not set');
  }
  if (!global.__synkdokPool) {
    global.__synkdokPool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      ssl: config.dbSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return global.__synkdokPool;
}

export async function query<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await getPool().query<T>(sql, params as never[]);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/** Run `fn` inside a transaction, rolling back on any throw. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      // The connection is already broken; the pool will discard it.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Timestamp helper: `new Date().toISOString()` in one place for consistency. */
export function nowIso(): string {
  return new Date().toISOString();
}
