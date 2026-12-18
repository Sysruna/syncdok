import { NextRequest, NextResponse } from 'next/server';

const activeLeases = new Map<string, { holder: string; expiresAt: number }>();

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const workspace = String(body.workspace_id || 'default');
  const workDigest = String(body.work_digest || '').trim();
  const holder = String(body.agent_id || req.headers.get('x-agent-id') || '').trim();
  const ttlSec = Math.min(3600, Math.max(30, Number(body.lease_ttl_sec || 300)));
  if (!workDigest || !holder) {
    return NextResponse.json({ type: 'urn:x-sysruna:problem:invalid-request', status: 400, detail: 'work_digest and agent_id required', retryable: false }, { status: 400 });
  }
  const key = `${workspace}:${workDigest}`;
  const now = Date.now();
  const cur = activeLeases.get(key);
  if (cur && cur.expiresAt > now && cur.holder !== holder) {
    return NextResponse.json({ status: 'already_claimed', work_digest: workDigest }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  }
  const expiresAt = now + ttlSec * 1000;
  activeLeases.set(key, { holder, expiresAt });
  return NextResponse.json(
    { status: 'acquired', work_digest: workDigest, holder_agent: holder, expires_at: new Date(expiresAt).toISOString() },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}
