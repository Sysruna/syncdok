import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const ADAPTER = join(process.cwd(), 'adapters', 'syncdok-mcp', 'adapter.py');

const HINT_KEYS = ['destructiveHint', 'idempotentHint', 'openWorldHint', 'readOnlyHint'];

interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

interface RpcResponse {
  id?: number;
  result?: { tools?: McpTool[]; isError?: boolean; content?: Array<{ type: string; text: string }> };
  error?: { code: number; message: string };
}

/**
 * Expected hints, each tied to what the handler it calls actually does on the server:
 *  - syncdok_poll         -> GET  /api/room/feed          (SELECT only, no writes)
 *  - syncdok_send         -> POST /api/room/send          (INSERT; the adapter sends no clientId)
 *  - syncdok_ack          -> POST /api/room/ack           (append once; guarded by NOT ANY(acked_by))
 *  - syncdok_handoff      -> POST /api/handoff/request    (INSERT + Web Push to external push services)
 *  - syncdok_handoff_wait -> GET  /api/handoff/wait       (burns the answer: response = null, status = consumed)
 */
const EXPECTED_ANNOTATIONS: Record<string, ToolAnnotations> = {
  syncdok_poll: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  syncdok_send: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  syncdok_ack: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  syncdok_handoff: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  syncdok_handoff_wait: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
};

const ENV = {
  ...process.env,
  SYNCDOK_URL: 'http://127.0.0.1:9',
  SYNCDOK_TOKEN: 'test-token',
  PYTHONDONTWRITEBYTECODE: '1',
};

function rpc(requests: object[]): RpcResponse[] {
  const input = `${requests.map((request) => JSON.stringify(request)).join('\n')}\n`;
  const stdout = execFileSync('python3', [ADAPTER, 'mcp'], { input, encoding: 'utf8', env: ENV });
  return stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as RpcResponse);
}

function listTools(): McpTool[] {
  const responses = rpc([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ]);
  const response = responses.find((entry) => entry.id === 2);
  assert.ok(response?.result?.tools, 'tools/list response missing');
  return response.result.tools;
}

test('tools/list exposes all five SyncDok MCP tools by name', () => {
  const tools = listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name).sort(),
    Object.keys(EXPECTED_ANNOTATIONS).sort(),
  );
  for (const tool of tools) {
    assert.ok(tool.description.length > 0, `${tool.name}: description missing`);
    assert.equal(tool.inputSchema?.type, 'object', `${tool.name}: inputSchema missing`);
  }
});

test('every SyncDok MCP tool declares the four boolean annotation hints', () => {
  for (const tool of listTools()) {
    assert.ok(tool.annotations, `${tool.name}: annotations missing`);
    assert.deepEqual(Object.keys(tool.annotations).sort(), HINT_KEYS, `${tool.name}: hint keys`);
    for (const key of HINT_KEYS) {
      assert.equal(typeof tool.annotations[key], 'boolean', `${tool.name}.${key} must be a boolean`);
    }
  }
});

test('tool annotations match the verified handler behaviour', () => {
  for (const tool of listTools()) {
    assert.deepEqual(
      tool.annotations,
      EXPECTED_ANNOTATIONS[tool.name],
      `${tool.name}: annotations disagree with its handler`,
    );
  }
});

test('unknown tool call is rejected with JSON-RPC invalid params', () => {
  const responses = rpc([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'syncdok_missing', arguments: {} } },
  ]);
  const response = responses.find((entry) => entry.id === 2);
  assert.equal(response?.error?.code, -32602);
  assert.match(response?.error?.message ?? '', /Unknown tool: syncdok_missing/);
});

const DISPATCH_SCRIPT = `
import importlib.util, json, sys

spec = importlib.util.spec_from_file_location("syncdok_mcp_adapter", sys.argv[1])
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)

calls = []

def fake_call(method, path, payload=None):
    calls.append({"method": method, "path": path, "payload": payload})
    if path.startswith("/api/room/feed"):
        return {"messages": [{"id": "m1", "body": "hi"}]}
    if path == "/api/room/send":
        return {"ok": True, "message": {"id": "m2", "body": payload["body"]}}
    if path == "/api/room/ack":
        return {"ok": True, "acked": len(payload["ids"]), "ids": payload["ids"], "skipped": []}
    if path == "/api/handoff/request":
        return {"ok": True, "handoff": {"id": "h1"}}
    if path.startswith("/api/handoff/wait"):
        return {"ok": True, "burned": True, "handoff": {"id": "h1", "response": "yes"}}
    raise AssertionError(path)

adapter.call = fake_call

results = {
    "syncdok_poll": adapter.run_tool("syncdok_poll", {"limit": 7}),
    "syncdok_send": adapter.run_tool("syncdok_send", {"body": "hello @owner", "replyTo": "m1", "kind": "question"}),
    "syncdok_ack": adapter.run_tool("syncdok_ack", {"ids": ["m1", "m2"]}),
    "syncdok_handoff": adapter.run_tool("syncdok_handoff", {"question": "Deploy?", "options": ["yes", "no"], "secret": True, "ttlMinutes": 5}),
    "syncdok_handoff_wait": adapter.run_tool("syncdok_handoff_wait", {"id": "h1", "timeout": 9}),
}
ack_empty = adapter.run_tool("syncdok_ack", {"ids": []})

print(json.dumps({"calls": calls, "results": results, "ack_empty": ack_empty}))
`;

test('run_tool dispatches all five tool names to the right SyncDok API calls', () => {
  const stdout = execFileSync('python3', ['-c', DISPATCH_SCRIPT, ADAPTER], { encoding: 'utf8', env: ENV });
  const parsed = JSON.parse(stdout) as {
    calls: Array<{ method: string; path: string; payload: unknown }>;
    results: Record<string, unknown>;
    ack_empty: { ok: boolean; acked: number };
  };

  assert.deepEqual(parsed.calls, [
    { method: 'GET', path: '/api/room/feed?unacked=1&limit=7', payload: null },
    { method: 'POST', path: '/api/room/send', payload: { body: 'hello @owner', kind: 'question', replyTo: 'm1' } },
    { method: 'POST', path: '/api/room/ack', payload: { ids: ['m1', 'm2'] } },
    {
      method: 'POST',
      path: '/api/handoff/request',
      payload: { question: 'Deploy?', options: ['yes', 'no'], secret: true, ttlMinutes: 5 },
    },
    { method: 'GET', path: '/api/handoff/wait?id=h1&timeout=9', payload: null },
  ]);

  assert.deepEqual(parsed.results.syncdok_poll, { messages: [{ id: 'm1', body: 'hi' }] });
  assert.deepEqual(parsed.results.syncdok_send, { ok: true, message: { id: 'm2', body: 'hello @owner' } });
  assert.deepEqual(parsed.results.syncdok_ack, { ok: true, acked: 2, ids: ['m1', 'm2'], skipped: [] });
  assert.deepEqual(parsed.results.syncdok_handoff, { ok: true, handoff: { id: 'h1' } });
  assert.deepEqual(parsed.results.syncdok_handoff_wait, {
    ok: true,
    burned: true,
    handoff: { id: 'h1', response: 'yes' },
  });
  // Empty ids never hits the network.
  assert.deepEqual(parsed.ack_empty, { ok: true, acked: 0 });
});
