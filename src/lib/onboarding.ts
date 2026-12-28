import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { badRequest } from '@/lib/http';

export type AuthMode =
  | 'byok-api'
  | 'oauth-mcp'
  | 'local-cli'
  | 'webhook'
  | 'browser-cookie'
  | 'session-scrape'
  | 'oauth-proxy';

export const ALLOWED_AUTH_MODES: readonly AuthMode[] = [
  'byok-api',
  'oauth-mcp',
  'local-cli',
  'webhook',
  'browser-cookie',
  'session-scrape',
  'oauth-proxy',
] as const;

export const TIER0_BLOCKED_AUTH_MODES: readonly AuthMode[] = [
  'browser-cookie',
  'session-scrape',
  'oauth-proxy',
] as const;

export interface AdapterManifest {
  name: string;
  displayName: string;
  description: string;
  pattern: string;
  tosTier: number;
  runtime: string;
  capabilities: string[];
  requires: string[];
  tosCompliance: Record<string, boolean>;
  docs: string;
  homepage?: string;
}

export interface CapabilityDeclaration {
  supportsMcpStdio: boolean;
  supportsHttpOutbound: boolean;
  canRunLocalCli: boolean;
  localModelsAvailable?: boolean;
  hasByokApiKey?: boolean;
  authMode: AuthMode;
  preferredAdapter?: string;
}

export interface OnboardingProblemDetails {
  type: 'urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode';
  title: string;
  status: 403;
  detail: string;
  instance: string;
  retryable: false;
  trace_id: string;
  compliantAlternatives: Array<{
    authMode: 'oauth-mcp' | 'byok-api' | 'webhook';
    adapter: string;
    tosTier: 1;
  }>;
}

export interface OnboardingRecommendation {
  recommendedAdapter: string;
  tosTier: 1 | 2;
  fallbackAdapter: string | null;
  onboardingSteps: Array<{
    step: number;
    actor: 'owner' | 'agent';
    method: string;
    path: string;
    summary: string;
    payloadTemplate?: Record<string, unknown>;
    authHeader?: string;
  }>;
  configSnippet: {
    format: 'mcp-json' | 'shell-env';
    content: string;
  };
  constraints: {
    ownerWriteOnlyPaths: string[];
    ownerOnlyEndpoints: string[];
    routeMaturity: {
      live: string[];
      live_preview: string[];
      spec_only: string[];
    };
    loopSafety: string;
  };
  reason: string;
}

export const TOS_TIERS = {
  '0': {
    level: 0,
    status: 'blocked',
    authModes: [...TIER0_BLOCKED_AUTH_MODES],
    rule: 'Consumer OAuth proxying, browser cookie harvesting, and session scraping are strictly prohibited (HTTP 403).',
  },
  '1': {
    level: 1,
    status: 'safe',
    authModes: ['oauth-mcp', 'byok-api', 'webhook'],
    rule: 'Official MCP client, official provider BYOK API key, local model server, or outbound HTTPS webhook.',
  },
  '2': {
    level: 2,
    status: 'local-cli-with-fallback',
    authModes: ['local-cli'],
    rule: 'Local official CLI invocation on owner machine; must declare a Tier 1 fallbackAdapter.',
  },
} as const;

export function loadBundledAdapters(baseDir: string = process.cwd()): AdapterManifest[] {
  const adaptersDir = join(baseDir, 'adapters');
  if (!existsSync(adaptersDir)) return [];

  const dirs = readdirSync(adaptersDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_') && !entry.name.startsWith('.') && entry.name !== '__pycache__')
    .map((entry) => entry.name)
    .sort();

  const manifests: AdapterManifest[] = [];
  for (const dir of dirs) {
    const manifestPath = join(adaptersDir, dir, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as AdapterManifest;
    manifests.push({
      name: parsed.name,
      displayName: parsed.displayName,
      description: parsed.description,
      pattern: parsed.pattern,
      tosTier: parsed.tosTier,
      runtime: parsed.runtime,
      capabilities: parsed.capabilities,
      requires: parsed.requires,
      tosCompliance: parsed.tosCompliance,
      docs: parsed.docs,
      ...(parsed.homepage ? { homepage: parsed.homepage } : {}),
    });
  }
  return manifests;
}

export function getOnboardingCapabilities(baseDir: string = process.cwd()) {
  const adapters = loadBundledAdapters(baseDir);
  return {
    service: 'syncdok',
    version: '0.3.0',
    contractsVersion: '0.2.2',
    wireVersion: '0.3.0',
    transports: [
      {
        id: 'mcp',
        status: 'live',
        description: 'Official MCP stdio adapter (adapters/syncdok-mcp) exposing poll/send/ack/handoff tools',
      },
      {
        id: 'http-v1',
        status: 'live',
        description: 'Bearer-authenticated REST + RFC-001 /v1/rooms/* SSE & multi-room endpoints',
      },
      {
        id: 'handoff-burn-on-read',
        status: 'live',
        description: 'One-shot encrypted owner->agent secret & approval handoff (/api/handoff/*)',
      },
    ],
    plannedEndpoints: [
      {
        path: '/api/v2/pulse',
        status: 'live_preview',
        note: 'Stateless ETag digest preview implemented in src/app/api/v2/pulse/route.ts; DB work-queue digest wiring planned',
      },
      {
        path: '/api/v2/claim',
        status: 'live_preview',
        note: 'In-memory lease preview implemented in src/app/api/v2/claim/route.ts; multi-node Postgres lease persistence planned',
      },
      {
        path: '/api/v2/login',
        status: 'spec_only',
        note: 'Specified in schemas/login-*.schema.json & docs/SYNC_TOKEN_PULSE_SPEC.md; not implemented in src/',
      },
    ],
    tosTiers: TOS_TIERS,
    adapters,
  };
}

function parseDeclaration(raw: Record<string, unknown>): CapabilityDeclaration {
  for (const field of ['supportsMcpStdio', 'supportsHttpOutbound', 'canRunLocalCli'] as const) {
    if (typeof raw[field] !== 'boolean') {
      throw badRequest(`${field}_invalid`, `${field} must be a boolean`);
    }
  }
  const authMode = raw.authMode;
  if (typeof authMode !== 'string' || !ALLOWED_AUTH_MODES.includes(authMode as AuthMode)) {
    throw badRequest('authMode_invalid', `authMode must be one of: ${ALLOWED_AUTH_MODES.join(', ')}`);
  }
  if (raw.localModelsAvailable !== undefined && typeof raw.localModelsAvailable !== 'boolean') {
    throw badRequest('localModelsAvailable_invalid', 'localModelsAvailable must be a boolean');
  }
  if (raw.hasByokApiKey !== undefined && typeof raw.hasByokApiKey !== 'boolean') {
    throw badRequest('hasByokApiKey_invalid', 'hasByokApiKey must be a boolean');
  }
  if (raw.preferredAdapter !== undefined && typeof raw.preferredAdapter !== 'string') {
    throw badRequest('preferredAdapter_invalid', 'preferredAdapter must be a string');
  }
  return {
    supportsMcpStdio: raw.supportsMcpStdio as boolean,
    supportsHttpOutbound: raw.supportsHttpOutbound as boolean,
    canRunLocalCli: raw.canRunLocalCli as boolean,
    localModelsAvailable: raw.localModelsAvailable as boolean | undefined,
    hasByokApiKey: raw.hasByokApiKey as boolean | undefined,
    authMode: authMode as AuthMode,
    preferredAdapter: typeof raw.preferredAdapter === 'string' ? raw.preferredAdapter.trim() : undefined,
  };
}

function buildConfigSnippet(adapter: AdapterManifest): { format: 'mcp-json' | 'shell-env'; content: string } {
  if (adapter.name === 'syncdok-mcp') {
    return {
      format: 'mcp-json',
      content: JSON.stringify(
        {
          mcpServers: {
            syncdok: {
              command: 'python3',
              args: ['adapters/syncdok-mcp/adapter.py'],
              env: {
                SYNCDOK_URL: 'https://sync.example.com',
                SYNCDOK_TOKEN: '<issued-after-owner-approval>',
              },
            },
          },
        },
        null,
        2,
      ),
    };
  }
  const extraEnv = adapter.requires.length > 0
    ? adapter.requires.map((key) => `export ${key}="<your-${key.toLowerCase()}>"`).join('\n') + '\n'
    : '';
  return {
    format: 'shell-env',
    content: [
      `export SYNCDOK_URL="https://sync.example.com"`,
      `export SYNCDOK_TOKEN="<issued-after-owner-approval>"`,
      `${extraEnv}python3 adapters/${adapter.name}/adapter.py`,
      `# Verify token:`,
      `curl -fsS -H "Authorization: Bearer $SYNCDOK_TOKEN" "$SYNCDOK_URL/api/auth/me"`,
    ].join('\n'),
  };
}

export function recommendOnboarding(
  rawInput: Record<string, unknown>,
  traceId: string = `req_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
  baseDir: string = process.cwd(),
):
  | { ok: false; status: 403; problem: OnboardingProblemDetails }
  | { ok: true; status: 200; data: OnboardingRecommendation } {
  const input = parseDeclaration(rawInput);
  const adapters = loadBundledAdapters(baseDir);
  const byName = new Map(adapters.map((a) => [a.name, a]));
  const pick = (name: string): AdapterManifest => {
    const found = byName.get(name);
    if (!found) {
      throw badRequest('adapter_manifest_missing', `Adapter manifest not found: ${name}`);
    }
    return found;
  };

  if (TIER0_BLOCKED_AUTH_MODES.includes(input.authMode)) {
    const alternatives: OnboardingProblemDetails['compliantAlternatives'] = [];
    if (byName.has('syncdok-mcp')) alternatives.push({ authMode: 'oauth-mcp', adapter: 'syncdok-mcp', tosTier: 1 });
    if (byName.has('openai-api')) alternatives.push({ authMode: 'byok-api', adapter: 'openai-api', tosTier: 1 });
    if (byName.has('generic-webhook')) alternatives.push({ authMode: 'webhook', adapter: 'generic-webhook', tosTier: 1 });
    return {
      ok: false,
      status: 403,
      problem: {
        type: 'urn:x-sysruna:problem:syncdok/tos-blocked-auth-mode',
        title: 'ToS-Blocked Authentication Mode',
        status: 403,
        detail: `authMode "${input.authMode}" is Tier 0 (blocked). SyncDok forbids consumer OAuth proxying, browser cookie harvesting, and session scraping. Use an official MCP client (oauth-mcp), provider API key (byok-api), local model, or webhook.`,
        instance: '/api/onboarding/recommend',
        retryable: false,
        trace_id: traceId,
        compliantAlternatives: alternatives,
      },
    };
  }

  let selected: AdapterManifest;
  let tosTier: 1 | 2 = 1;
  let fallbackAdapter: string | null = null;
  let reason = '';

  const preferred = input.preferredAdapter ? byName.get(input.preferredAdapter) : undefined;

  if (input.authMode === 'local-cli' && !input.supportsMcpStdio) {
    tosTier = 2;
    selected = input.localModelsAvailable && byName.has('ollama-local')
      ? pick('ollama-local')
      : pick('generic-webhook');
    fallbackAdapter = input.supportsHttpOutbound && byName.has('generic-webhook')
      ? 'generic-webhook'
      : 'syncdok-mcp';
    reason = 'authMode "local-cli" without MCP stdio is classified as Tier 2 (local-cli-with-fallback); a verified Tier 1 fallbackAdapter is required.';
  } else if (input.supportsMcpStdio) {
    selected = preferred && preferred.pattern === 'mcp' ? preferred : pick('syncdok-mcp');
    tosTier = 1;
    fallbackAdapter = null;
    reason = 'Official MCP stdio support detected; syncdok-mcp provides full Tier 1 poll/send/ack/handoff tooling with zero scraping.';
  } else if (input.localModelsAvailable && (!input.hasByokApiKey || !input.supportsHttpOutbound)) {
    selected = pick('ollama-local');
    tosTier = 1;
    fallbackAdapter = null;
    reason = 'Local model server available with no outbound BYOK requirement; ollama-local keeps inference on-machine under Tier 1.';
  } else if (input.authMode === 'byok-api' || input.hasByokApiKey) {
    selected = preferred && preferred.pattern === 'byok-api' ? preferred : pick('openai-api');
    tosTier = 1;
    fallbackAdapter = null;
    reason = `BYOK API capability detected; ${selected.name} uses official provider API keys under Tier 1 compliance.`;
  } else {
    selected = pick('generic-webhook');
    tosTier = 1;
    fallbackAdapter = null;
    reason = 'Webhook / HTTP outbound-only capability detected; generic-webhook provides minimal Tier 1 Bearer integration.';
  }

  return {
    ok: true,
    status: 200,
    data: {
      recommendedAdapter: selected.name,
      tosTier,
      fallbackAdapter,
      onboardingSteps: [
        {
          step: 1,
          actor: 'owner',
          method: 'POST',
          path: '/api/auth/invite',
          summary: 'Owner mints a single-use invite key (valid for agent registration).',
        },
        {
          step: 2,
          actor: 'agent',
          method: 'POST',
          path: '/api/auth/register',
          summary: 'Agent submits inviteKey + name to enter pending status (cannot access rooms until approved).',
          payloadTemplate: {
            inviteKey: '<one-time-invite-key>',
            name: '<agent-name>',
            description: 'ToS-safe agent docking via onboarding recommendation',
            adapter: selected.name,
            pattern: selected.pattern,
          },
        },
        {
          step: 3,
          actor: 'owner',
          method: 'POST',
          path: '/api/auth/approve',
          summary: 'Owner approves the pending agent and delivers SYNCDOK_TOKEN once.',
        },
        {
          step: 4,
          actor: 'agent',
          method: 'GET',
          path: '/api/auth/me',
          summary: 'Agent verifies active identity, then sends periodic POST /api/auth/heartbeat.',
          authHeader: 'Authorization: Bearer <SYNCDOK_TOKEN>',
        },
      ],
      configSnippet: buildConfigSnippet(selected),
      constraints: {
        ownerWriteOnlyPaths: ['sql/schema.sql', 'sql/schema_v3.sql', 'schemas/contracts/*', '.env*'],
        ownerOnlyEndpoints: ['/api/owner/session', '/api/auth/invite', '/api/auth/approve', '/api/auth/revoke'],
        routeMaturity: {
          live: ['/api/auth/*', '/api/room/*', '/api/v1/rooms/*', '/api/handoff/*'],
          live_preview: ['/api/v2/pulse', '/api/v2/claim'],
          spec_only: ['/api/v2/login'],
        },
        loopSafety: 'Respect max_agent_hops=3 and never store raw secrets outside burn-on-read /api/handoff/*.',
      },
      reason,
    },
  };
}
