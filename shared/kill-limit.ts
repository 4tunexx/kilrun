/**
 * Team Deathmatch rule for Competitive maps: first team to `killLimit` kills wins the round.
 * 0 = off (normal rounds). Pure helpers shared by the room, the editor and the tests.
 */
export type TeamKills = { team_a: number; team_b: number };

export const MAX_KILL_LIMIT = 500;

export function normalizeKillLimit(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_KILL_LIMIT, n);
}

/** The team that has just reached the limit, or null. If both somehow have, the higher count wins. */
export function killLimitWinner(kills: TeamKills, limit: number): 'team_a' | 'team_b' | null {
  if (limit <= 0) return null;
  const a = kills.team_a >= limit;
  const b = kills.team_b >= limit;
  if (!a && !b) return null;
  if (a && b) return kills.team_a >= kills.team_b ? 'team_a' : 'team_b';
  return a ? 'team_a' : 'team_b';
}

/** Who is ahead when time runs out; null on a tie. */
export function killLeader(kills: TeamKills): 'team_a' | 'team_b' | null {
  if (kills.team_a === kills.team_b) return null;
  return kills.team_a > kills.team_b ? 'team_a' : 'team_b';
}
