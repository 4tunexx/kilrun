/**
 * Killrun Points (KP) — competitive Elo-style rating.
 * Ranks shown on profiles / leaderboards are derived from KP (Faceit / ESEA style).
 * Tier thresholds/images can be overridden via SiteSettings.rankConfigJson.
 */

import {
  DEFAULT_RANK_TIERS,
  getRankForKpWithTiers,
  type RankTierDef,
} from '@/lib/rank-config';

export const KP_DEFAULT = 1000;
export const KP_MIN = 0;
export const KP_MAX = 5000;

/** Rank tiers ordered low → high. Threshold = minimum KP for that rank. */
export const KP_RANK_TIERS: RankTierDef[] = DEFAULT_RANK_TIERS.map((t) => ({
  ...t,
}));

export function getRankForKp(kp: number, tiers: RankTierDef[] = KP_RANK_TIERS): string {
  return getRankForKpWithTiers(kp, tiers.length ? tiers : KP_RANK_TIERS);
}

/**
 * Peak rank to display. New accounts store peakRank "Unranked" (column default)
 * even though their peak KP already earns a tier, so treat that as "not set".
 */
export function resolvePeakRank(
  stored: string | null | undefined,
  peakKp: number,
  tiers: RankTierDef[] = KP_RANK_TIERS
): string {
  return stored && stored !== 'Unranked' ? stored : getRankForKp(peakKp, tiers);
}

/** Progress toward the next KP rank (for UI bars). */
export function getKpRankProgress(
  kp: number,
  tiers: RankTierDef[] = KP_RANK_TIERS
): {
  rank: string;
  nextRank: string | null;
  kpIntoRank: number;
  kpForNext: number;
  percent: number;
} {
  const list = tiers.length ? tiers : KP_RANK_TIERS;
  const safe = Math.max(KP_MIN, Math.floor(kp));
  let idx = 0;
  for (let i = 0; i < list.length; i++) {
    if (safe >= list[i].minKp) idx = i;
  }
  const current = list[idx];
  const next = list[idx + 1] ?? null;
  if (!next) {
    return {
      rank: current.name,
      nextRank: null,
      kpIntoRank: 0,
      kpForNext: 0,
      percent: 100,
    };
  }
  const span = next.minKp - current.minKp;
  const into = safe - current.minKp;
  return {
    rank: current.name,
    nextRank: next.name,
    kpIntoRank: into,
    kpForNext: span,
    percent: span <= 0 ? 100 : Math.min(100, Math.round((into / span) * 1000) / 10),
  };
}

/**
 * Classic Elo expected score for player A vs average opponent.
 * K-factor scales how fast ratings move (Faceit-like ~25–40).
 */
export function expectedScore(playerKp: number, opponentKp: number): number {
  return 1 / (1 + Math.pow(10, (opponentKp - playerKp) / 400));
}

export function clampKp(kp: number): number {
  return Math.max(KP_MIN, Math.min(KP_MAX, Math.round(kp)));
}

/**
 * Compute KP delta for one player after a competitive match.
 * `won` = player's team won the match (best of 6 rounds).
 * `opponentAvgKp` = average KP of the opposing team.
 */
export function computeCompetitiveKpDelta(input: {
  playerKp: number;
  opponentAvgKp: number;
  won: boolean;
  /** Optional: rounds won by player's team (0–6) for slight variance */
  roundsWon?: number;
  roundsLost?: number;
  kFactor?: number;
}): number {
  const k = input.kFactor ?? 32;
  const expected = expectedScore(input.playerKp, input.opponentAvgKp);
  const score = input.won ? 1 : 0;
  let delta = k * (score - expected);

  // Slight bonus/penalty from round differential (e.g. 4–2 vs 4–0)
  if (
    typeof input.roundsWon === 'number' &&
    typeof input.roundsLost === 'number' &&
    input.roundsWon + input.roundsLost > 0
  ) {
    const margin = (input.roundsWon - input.roundsLost) / 6;
    delta += margin * 4;
  }

  return Math.round(delta);
}

/**
 * KP delta for a 3-team Battle Royale finish. Elo-style, but a winner is only
 * expected to win 1 in 3, so the baseline is placement-based:
 *   1st = full gain, 2nd = small change, 3rd = loss. `opponentAvgKp` is the average KP of
 * everyone outside the player's team; beating a stronger lobby pays more.
 */
export function computeBattleRoyaleKpDelta(input: {
  playerKp: number;
  opponentAvgKp: number;
  /** 1 = last team standing. */
  placement: number;
  kFactor?: number;
}): number {
  const k = input.kFactor ?? 32;
  const expected = expectedScore(input.playerKp, input.opponentAvgKp);
  // Actual score by place: 1st=1, 2nd=0.5, 3rd=0. Expected is scaled so an even lobby averages 0.
  const actual = input.placement <= 1 ? 1 : input.placement === 2 ? 0.5 : 0;
  const delta = k * (actual - expected * (2 / 3) - 0.1667 * (1 - expected));
  return Math.round(delta);
}
