#!/usr/bin/env node
/**
 * A small pre-commit guard: fails if a credential-shaped string is found in
 * tracked files. It is not a substitute for reading your own diff — it catches
 * the obvious leaks (pasted keys, .env files, private keys).
 *
 *   npm run scan:secrets
 *
 * Exit code 1 means "do not commit".
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'out', 'dist', 'coverage', '.turbo']);
const SKIP_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.woff', '.woff2', '.zip']);

const PATTERNS = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'OpenAI-style key', re: /\bsk-(proj-)?[A-Za-z0-9_-]{24,}/ },
  { name: 'Anthropic key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { name: 'GitHub token', re: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { name: 'Slack token', re: /\bxox[abpsr]-[A-Za-z0-9-]{10,}/ },
  { name: 'AWS access key id', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'generic bearer literal', re: /Bearer\s+[A-Za-z0-9._-]{30,}/ },
];

const ALLOWLIST = [/X{4,}/, /replace-with/, /example\.com/, /your-key-here/i];

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) {
      walk(full, files);
    } else if (info.isFile()) {
      const ext = entry.slice(entry.lastIndexOf('.'));
      if (SKIP_EXT.has(ext)) continue;
      if (info.size > 2_000_000) continue;
      if (entry === '.env' || entry.startsWith('.env.')) {
        if (entry !== '.env.example') {
          files.push({ path: full, forced: true });
          continue;
        }
      }
      files.push({ path: full, forced: false });
    }
  }
  return files;
}

const hits = [];
for (const file of walk(ROOT)) {
  const rel = relative(ROOT, file.path);
  if (file.forced) {
    hits.push(`${rel}: a real .env file is present (gitignored, but do not commit it)`);
    continue;
  }
  const text = readFileSync(file.path, 'utf8');
  for (const pattern of PATTERNS) {
    const match = pattern.re.exec(text);
    if (match && !ALLOWLIST.some((allow) => allow.test(match[0]))) {
      hits.push(`${rel}: ${pattern.name}`);
    }
  }
}

if (hits.length > 0) {
  console.error('Potential secrets found:\n' + hits.map((hit) => `  - ${hit}`).join('\n'));
  process.exit(1);
}

console.log('scan:secrets — no credential-shaped strings found.');
