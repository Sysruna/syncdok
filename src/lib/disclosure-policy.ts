export type DisclosureTier = 'owner_only' | 'trusted_circle' | 'friends' | 'verified_agents' | 'public_summary';

const TIER_RANK: Record<DisclosureTier, number> = {
  owner_only: 0,
  trusted_circle: 1,
  friends: 2,
  verified_agents: 3,
  public_summary: 4,
};

export interface DisclosureRule {
  field: string;
  maxTier: DisclosureTier;
  neverShare?: boolean;
}

export interface GoalContext {
  company?: string;
  goal?: string;
  project?: string;
  role?: string;
  task?: string;
}

export function canDisclose(
  field: string,
  targetTier: DisclosureTier,
  rules: DisclosureRule[],
  neverShareList: readonly string[],
): { allowed: boolean; reason: string } {
  if (neverShareList.includes(field)) {
    return { allowed: false, reason: 'blocked_by_never_share_list' };
  }
  const rule = rules.find((r) => r.field === field);
  if (!rule) return { allowed: false, reason: 'undeclared_field_fail_closed' };
  if (rule.neverShare) return { allowed: false, reason: 'rule_marked_never_share' };
  const ok = TIER_RANK[targetTier] <= TIER_RANK[rule.maxTier];
  return { allowed: ok, reason: ok ? 'allowed' : 'exceeds_max_disclosure_tier' };
}

export function formatGoalHierarchy(ctx: GoalContext): string {
  return [ctx.company, ctx.goal, ctx.project, ctx.role, ctx.task].filter(Boolean).join(' -> ');
}
