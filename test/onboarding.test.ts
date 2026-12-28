import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET as getCapabilities } from '../src/app/api/onboarding/capabilities/route';
import { POST as postRecommend } from '../src/app/api/onboarding/recommend/route';
import { getOnboardingCapabilities, recommendOnboarding } from '../src/lib/onboarding';

test('capabilities endpoint returns SSoT adapters (excluding _template) and accurate v2 maturity', async () => {
  const res = await getCapabilities();
  assert.equal(res.status, 200);
  const body = (await res.json()) as ReturnType<typeof getOnboardingCapabilities>;
  assert.equal(body.service, 'syncdok');
  const names = body.adapters.map((a) => a.name);
  assert.equal(names.length, 6);
  assert.ok(!names.includes('example-agent'));
  assert.ok(names.includes('syncdok-mcp'));
  assert.equal(body.transports.length, 3);
  const byPath = new Map(body.plannedEndpoints.map((e) => [e.path, e.status]));
  assert.equal(byPath.get('/api/v2/pulse'), 'live_preview');
  assert.equal(byPath.get('/api/v2/claim'), 'live_preview');
  assert.equal(byPath.get('/api/v2/login'), 'spec_only');
});

test('MCP-capable agent recommends syncdok-mcp (Tier 1)', () => {
  const r = recommendOnboarding({
    supportsMcpStdio: true,
    supportsHttpOutbound: true,
    canRunLocalCli: true,
    authMode: 'oauth-mcp',
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.recommendedAdapter, 'syncdok-mcp');
    assert.equal(r.data.tosTier, 1);
    assert.equal(r.data.fallbackAdapter, null);
    assert.equal(r.data.configSnippet.format, 'mcp-json');
    assert.equal((r.data.onboardingSteps[1].payloadTemplate as Record<string, unknown>).inviteKey, '<one-time-invite-key>');
  }
});

test('local-only agent recommends ollama-local (Tier 1)', () => {
  const r = recommendOnboarding({
    supportsMcpStdio: false,
    supportsHttpOutbound: false,
    canRunLocalCli: true,
    localModelsAvailable: true,
    authMode: 'byok-api',
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.recommendedAdapter, 'ollama-local');
    assert.equal(r.data.tosTier, 1);
  }
});

test('webhook-only agent recommends generic-webhook (Tier 1)', () => {
  const r = recommendOnboarding({
    supportsMcpStdio: false,
    supportsHttpOutbound: true,
    canRunLocalCli: false,
    authMode: 'webhook',
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.recommendedAdapter, 'generic-webhook');
    assert.equal(r.data.tosTier, 1);
  }
});

test('Tier 2 local-cli without MCP includes a Tier 1 fallbackAdapter', () => {
  const r = recommendOnboarding({
    supportsMcpStdio: false,
    supportsHttpOutbound: true,
    canRunLocalCli: true,
    authMode: 'local-cli',
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.tosTier, 2);
    assert.ok(r.data.fallbackAdapter && r.data.fallbackAdapter.length > 0);
  }
});

test('Tier 0 auth modes return 403 RFC 9457 Problem Details', async () => {
  for (const authMode of ['browser-cookie', 'session-scrape', 'oauth-proxy']) {
    const req = new Request('http://localhost/api/onboarding/recommend', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        supportsMcpStdio: false,
        supportsHttpOutbound: true,
        canRunLocalCli: false,
        authMode,
      }),
    });
    const res = await postRecommend(req);
    assert.equal(res.status, 403, authMode);
    assert.match(res.headers.get('content-type') || '', /^application\/problem\+json/);
    const problem = (await res.json()) as Record<string, unknown>;
    assert.equal(problem.type, 'urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode');
    assert.equal(problem.retryable, false);
    assert.ok(Array.isArray(problem.compliantAlternatives) && problem.compliantAlternatives.length > 0);
  }
});
