import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const raw = readFileSync(join(process.cwd(), 'manifest', 'sysruna-service.json'), 'utf8');
  return json(JSON.parse(raw));
}
