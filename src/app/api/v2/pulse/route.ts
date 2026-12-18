import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';

export async function GET(req: NextRequest) {
  const workspace = req.nextUrl.searchParams.get('workspace') || 'default';
  const workDigest = createHash('sha256').update(`[]`).digest('hex');
  const etag = `"${workspace}:${workDigest.slice(0, 16)}"`;
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(
    {
      schema_version: '0.2.2',
      workspace_id: workspace,
      work_digest: workDigest,
      has_work: false,
      pending_count: 0,
      next_min_poll_sec: 60,
    },
    { status: 200, headers: { ETag: etag, 'Cache-Control': 'no-store' } }
  );
}
