/**
 * What gets announced for kills — pure data, no rendering.
 *
 * Two separate things:
 *  - a COMBO is kills in quick succession (combo-tracker.ts): Double Kill, Triple Kill…
 *  - a STREAK is kills without dying, however far apart: On Fire, Unstoppable, Rampage.
 */

interface Tier {
  label: string;
  sound: string;
  /** Banner, burst and marker colour. */
  color: string;
}

const COMBO_TIERS: readonly Tier[] = [
  { label: 'Double Kill', sound: 'streak_double_kill', color: '#7ef0ff' },
  { label: 'Triple Kill', sound: 'streak_triple_kill', color: '#7dffa8' },
  { label: 'Multi Kill', sound: 'streak_multi_kill', color: '#ffe066' },
  { label: 'Mega Kill', sound: 'streak_mega_kill', color: '#ff9a3d' },
  { label: 'Monster Kill', sound: 'streak_monster_kill', color: '#ff4d5e' },
];

/** The announcement for the `combo`-th fast kill, or null for a single kill. Stays on the top one after 6. */
export function comboTier(combo: number): Tier | null {
  if (!(combo >= 2)) return null;
  return COMBO_TIERS[Math.min(COMBO_TIERS.length - 1, Math.floor(combo) - 2)]!;
}

export const FIRST_BLOOD: Tier = { label: 'First Blood', sound: 'streak_first_blood', color: '#ff5a5a' };

/** The announcement for exactly this many kills without dying, or null between milestones. */
export function streakTier(streak: number): Tier | null {
  if (streak === 5) return { label: 'On Fire', sound: 'streak_on_fire', color: '#ff9a3d' };
  if (streak === 10) return { label: 'Unstoppable', sound: 'streak_unstoppable', color: '#ffcc33' };
  if (streak >= 15 && streak % 5 === 0) return { label: 'Rampage', sound: 'streak_rampage', color: '#ff4d5e' };
  return null;
}
