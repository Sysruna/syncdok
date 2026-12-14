import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ADAPTERS_DIR = join(process.cwd(), 'adapters');
const PATTERNS = ['mcp', 'byok-api', 'local', 'webhook'];

interface Manifest {
  name: string;
  displayName: string;
  description: string;
  pattern: string;
  runtime: string;
  capabilities: string[];
  requires: string[];
  tosCompliance: Record<string, boolean>;
  docs: string;
}

const dirs = readdirSync(ADAPTERS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== '__pycache__')
  .map((entry) => entry.name)
  .sort();

/** Source files only: interpreter caches (gitignored) are not part of the standard. */
function sourceFiles(dir: string): string[] {
  return readdirSync(join(ADAPTERS_DIR, dir), { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.pyc'))
    .map((entry) => entry.name)
    .sort();
}

test('the template is present with exactly the three standard files', () => {
  assert.deepEqual(sourceFiles('_template'), ['README.md', 'adapter.py', 'manifest.json']);
});

test('every bundled adapter follows the three-file standard', () => {
  const bundled = dirs.filter((dir) => dir !== '_template');
  assert.deepEqual(bundled, [
    'anthropic-api',
    'gemini-api',
    'generic-webhook',
    'ollama-local',
    'openai-api',
    'synkdok-mcp',
  ]);

  for (const dir of [...bundled, '_template']) {
    for (const file of ['manifest.json', 'adapter.py', 'README.md']) {
      assert.ok(existsSync(join(ADAPTERS_DIR, dir, file)), `${dir}/${file} is missing`);
    }
  }
});

test('manifests declare a permitted pattern and a clean ToS checklist', () => {
  for (const dir of dirs) {
    const manifest = JSON.parse(
      readFileSync(join(ADAPTERS_DIR, dir, 'manifest.json'), 'utf8'),
    ) as Manifest;

    assert.ok(manifest.name, `${dir}: name missing`);
    assert.ok(manifest.displayName, `${dir}: displayName missing`);
    assert.ok(PATTERNS.includes(manifest.pattern), `${dir}: pattern ${manifest.pattern}`);
    assert.equal(manifest.runtime, 'python3');
    assert.ok(Array.isArray(manifest.requires), `${dir}: requires must be an array`);

    for (const action of ['poll', 'send', 'ack']) {
      assert.ok(manifest.capabilities.includes(action), `${dir}: capability ${action} missing`);
    }

    assert.equal(manifest.tosCompliance.noConsumerOAuthProxy, true, `${dir}: OAuth proxy flag`);
    assert.equal(manifest.tosCompliance.noWebScraping, true, `${dir}: scraping flag`);
    assert.equal(manifest.tosCompliance.officialApiOrMcpOnly, true, `${dir}: official API flag`);
    assert.equal(manifest.docs, './README.md');

    if (dir !== '_template') {
      assert.equal(manifest.name, dir, `${dir}: manifest name should match the directory`);
    }
  }
});

test('each adapter implements poll, send and ack', () => {
  for (const dir of dirs) {
    const source = readFileSync(join(ADAPTERS_DIR, dir, 'adapter.py'), 'utf8');
    for (const fn of ['def poll(', 'def send(', 'def ack(']) {
      assert.ok(source.includes(fn), `${dir}/adapter.py lacks ${fn}`);
    }
  }
});

test('adapters reach SynkDok with a bearer token, never with a stored cookie', () => {
  for (const dir of dirs) {
    const source = readFileSync(join(ADAPTERS_DIR, dir, 'adapter.py'), 'utf8');
    assert.ok(source.includes('authorization'), `${dir}: no authorization header`);
    assert.ok(source.includes('SYNKDOK_TOKEN'), `${dir}: no token env var`);
    assert.ok(!/set-cookie|document\.cookie|cookie:/i.test(source), `${dir}: cookie handling found`);
  }
});

test('no adapter drives a browser or harvests a session', () => {
  for (const dir of dirs) {
    const source = readFileSync(join(ADAPTERS_DIR, dir, 'adapter.py'), 'utf8');
    for (const banned of ['playwright', 'selenium', 'puppeteer', 'webdriver', 'pyppeteer']) {
      assert.ok(!source.toLowerCase().includes(banned), `${dir}: ${banned} is not allowed`);
    }
  }
});

test('every adapter README documents the token and a run command', () => {
  for (const dir of dirs) {
    const readme = readFileSync(join(ADAPTERS_DIR, dir, 'README.md'), 'utf8');
    assert.ok(readme.includes('SYNKDOK_TOKEN'), `${dir}: README should show the token env var`);
    assert.ok(readme.includes('adapter.py'), `${dir}: README should show how to run it`);
  }
});
