/**
 * Mention routing for the unified room.
 *
 * Three forms are recognised inside a message body:
 *   @name        → that agent
 *   @group:name  → every agent listed in the group table (SYNKDOK_GROUPS)
 *   @all         → every active agent
 *
 * Parsing is pure and case-insensitive; resolution against the agent list is
 * also pure, so both can be unit-tested without a database.
 */

export type MentionKind = 'agent' | 'group' | 'all';

export interface MentionToken {
  kind: MentionKind;
  /** Agent name, group name, or 'all'. Lower-cased for matching. */
  value: string;
  /** The raw text as typed, e.g. `@group:ops`. */
  raw: string;
}

export interface AgentRef {
  id: string;
  name: string;
  status?: string;
}

export interface ResolvedTargets {
  agentIds: string[];
  agentNames: string[];
  groups: string[];
  /** Tokens that matched nothing: reported back so authors can fix typos. */
  unresolved: string[];
}

// Letters of any script, digits, then `_ . -`. No spaces. The lookbehind keeps
// e-mail addresses (teammate@example.com) from being read as a mention.
const MENTION_PATTERN = /(?<![\p{L}\p{N}_.-])@(group:)?([\p{L}\p{N}][\p{L}\p{N}_.-]{0,47})/gu;

export function parseMentions(body: string): MentionToken[] {
  const tokens: MentionToken[] = [];
  const seen = new Set<string>();
  for (const match of body.matchAll(MENTION_PATTERN)) {
    const isGroup = match[1] !== undefined;
    const word = match[2];
    const kind: MentionKind = isGroup ? 'group' : word.toLowerCase() === 'all' ? 'all' : 'agent';
    const value = word.toLowerCase();
    const key = `${kind}:${value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push({ kind, value, raw: match[0] });
  }
  return tokens;
}

/** Accept `name` or `@name` from a JSON body and normalise it to a token. */
export function tokenFromExplicit(raw: string): MentionToken | null {
  const trimmed = raw.trim().replace(/^@+/, '');
  if (trimmed === '') return null;
  if (trimmed.toLowerCase().startsWith('group:')) {
    const value = trimmed.slice('group:'.length).toLowerCase();
    return value ? { kind: 'group', value, raw: `@group:${value}` } : null;
  }
  if (trimmed.toLowerCase() === 'all') return { kind: 'all', value: 'all', raw: '@all' };
  return { kind: 'agent', value: trimmed.toLowerCase(), raw: `@${trimmed}` };
}

export function mergeTokens(...lists: MentionToken[][]): MentionToken[] {
  const out: MentionToken[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    for (const token of list) {
      const key = `${token.kind}:${token.value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(token);
    }
  }
  return out;
}

export function resolveTargets(
  tokens: MentionToken[],
  agents: AgentRef[],
  groups: Record<string, string[]> = {},
): ResolvedTargets {
  const byName = new Map<string, AgentRef>();
  for (const agent of agents) {
    if (agent.status && agent.status !== 'active') continue;
    byName.set(agent.name.toLowerCase(), agent);
  }

  const ids: string[] = [];
  const names: string[] = [];
  const usedGroups: string[] = [];
  const unresolved: string[] = [];
  const add = (agent: AgentRef) => {
    if (ids.includes(agent.id)) return;
    ids.push(agent.id);
    names.push(agent.name);
  };

  for (const token of tokens) {
    if (token.kind === 'all') {
      for (const agent of byName.values()) add(agent);
      continue;
    }
    if (token.kind === 'group') {
      const members = groups[token.value];
      if (!members || members.length === 0) {
        unresolved.push(token.raw);
        continue;
      }
      let matched = false;
      for (const member of members) {
        const agent = byName.get(member.toLowerCase());
        if (agent) {
          add(agent);
          matched = true;
        }
      }
      if (!matched) unresolved.push(token.raw);
      else if (!usedGroups.includes(token.value)) usedGroups.push(token.value);
      continue;
    }
    const agent = byName.get(token.value);
    if (agent) add(agent);
    else unresolved.push(token.raw);
  }

  return { agentIds: ids, agentNames: names, groups: usedGroups, unresolved };
}

/** Human-readable labels stored on the message for display and search. */
export function mentionLabels(tokens: MentionToken[]): string[] {
  return tokens.map((token) => (token.kind === 'all' ? '@all' : token.raw));
}
