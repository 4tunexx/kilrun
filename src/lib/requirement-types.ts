/**
 * Catalog of "requirement types" (a.k.a. progression metrics) that admins can
 * pick from when creating/editing missions, achievements, and badges. Backed
 * by `metricCount()` in `progression-actions.ts` — adding a new type here
 * must be paired with a case there.
 */

import { BOSSES } from '@shared/horde-bosses';
import { HORDE_PLACES } from '@shared/horde-levels';
import { SKIN_ATTACH_SLOTS } from '@/lib/player-skins';

export type RequirementCategory =
  | 'game'
  | 'deathrun'
  | 'horde'
  | 'bosses'
  | 'boss_each'
  | 'competitive'
  | 'battleroyale'
  | 'progression'
  | 'website'
  | 'social'
  | 'cosmetics'
  | 'skins'
  | 'daily';

export interface RequirementType {
  value: string;
  label: string;
  description: string;
  category: RequirementCategory;
}

export const REQUIREMENT_CATEGORY_LABELS: Record<RequirementCategory, string> = {
  game: 'All modes',
  deathrun: 'Deathrun',
  horde: 'Horde',
  bosses: 'Horde bosses (totals)',
  boss_each: 'Horde bosses (one by one)',
  competitive: 'Competitive',
  battleroyale: 'Battle Royale',
  progression: 'Progression / Leveling',
  website: 'Website',
  social: 'Community',
  cosmetics: 'Profile Cosmetics',
  skins: 'Skins',
  daily: 'Daily Missions',
};

export const REQUIREMENT_TYPES: RequirementType[] = [
  // In-game
  {
    value: 'runs',
    label: 'Matches played',
    description: 'Total Deathrun matches completed.',
    category: 'deathrun',
  },
  {
    value: 'wins',
    label: 'Matches won',
    description: 'Deathrun matches won or survived.',
    category: 'deathrun',
  },
  {
    value: 'distance',
    label: 'Distance covered',
    description: 'Total meters covered across all runs.',
    category: 'deathrun',
  },
  {
    value: 'score',
    label: 'Best score',
    description: 'Highest single-run score reached.',
    category: 'deathrun',
  },
  {
    value: 'trapper_wins',
    label: 'Trapper round wins',
    description: 'Deathrun rounds won while playing as the Trapper.',
    category: 'deathrun',
  },
  {
    value: 'runner_survives',
    label: 'Runner survivals',
    description: 'Deathrun rounds survived while playing as a Runner.',
    category: 'deathrun',
  },
  {
    value: 'losses',
    label: 'Matches lost',
    description: 'Deathrun matches lost (for "keep trying" style unlocks).',
    category: 'game',
  },
  {
    value: 'eliminated',
    label: 'Times eliminated',
    description: 'Runner rounds ending in elimination before the finish line.',
    category: 'deathrun',
  },
  {
    value: 'horde_runs',
    label: 'Horde matches played',
    description: 'Total Horde mode matches completed.',
    category: 'horde',
  },
  {
    value: 'horde_wins',
    label: 'Horde matches survived',
    description: 'Horde matches finished without a wipe (win / survived).',
    category: 'horde',
  },
  {
    value: 'horde_waves',
    label: 'Horde waves cleared',
    description: 'Total enemy waves cleared across Horde matches.',
    category: 'horde',
  },
  {
    value: 'horde_kills',
    label: 'Horde monster kills',
    description: 'Total monsters killed in Horde mode.',
    category: 'horde',
  },
  {
    value: 'deathrun_kills',
    label: 'Deathrun kills',
    description: 'Trapper eliminations in Deathrun.',
    category: 'deathrun',
  },
  {
    value: 'competitive_kills',
    label: 'Competitive kills',
    description: 'Player kills across Casual + Ranked Competitive.',
    category: 'competitive',
  },
  {
    value: 'deaths',
    label: 'Deaths',
    description: 'Times eliminated / downed across all modes.',
    category: 'game',
  },
  {
    value: 'competitive_runs',
    label: 'Competitive matches played',
    description: 'Total Competitive 4v4 matches completed.',
    category: 'competitive',
  },
  {
    value: 'competitive_wins',
    label: 'Competitive matches won',
    description: 'Competitive 4v4 matches won by your team.',
    category: 'competitive',
  },
  {
    value: 'competitive_ranked_runs',
    label: 'Ranked matches played',
    description: 'Competitive Ranked matches completed.',
    category: 'competitive',
  },
  {
    value: 'competitive_ranked_wins',
    label: 'Ranked matches won',
    description: 'Competitive Ranked wins (KP ladder).',
    category: 'competitive',
  },
  {
    value: 'competitive_casual_wins',
    label: 'Casual Competitive wins',
    description: 'Competitive Casual queue wins.',
    category: 'competitive',
  },
  {
    value: 'kp',
    label: 'Killrun Points (KP)',
    description: 'Competitive Elo-style rating that determines your rank.',
    category: 'competitive',
  },

  // Progression / leveling
  {
    value: 'level',
    label: 'Account level',
    description: 'Player reaches a given website/account level.',
    category: 'progression',
  },
  {
    value: 'vip',
    label: 'VIP status',
    description: 'Player has unlocked VIP.',
    category: 'progression',
  },
  {
    value: 'missions_completed',
    label: 'Missions completed',
    description: 'Total missions completed.',
    category: 'progression',
  },
  {
    value: 'badges_earned',
    label: 'Badges earned',
    description: 'Total badges unlocked (a "collector" style meta-badge).',
    category: 'progression',
  },
  {
    value: 'achievements_unlocked',
    label: 'Achievements unlocked',
    description: 'Total achievements unlocked across the whole platform.',
    category: 'progression',
  },

  // Website / daily engagement
  {
    value: 'logins',
    label: 'Logged in',
    description: 'Player has logged into the hub at least once.',
    category: 'website',
  },
  {
    value: 'daily_login_streak',
    label: 'Daily login streak',
    description: 'Consecutive days logged in, back to back.',
    category: 'website',
  },
  {
    value: 'email',
    label: 'Email verified',
    description: 'Player confirmed their email address.',
    category: 'website',
  },
  {
    value: 'purchases',
    label: 'Store purchases made',
    description: 'Number of items bought from the VP store.',
    category: 'website',
  },
  {
    value: 'vp_spent',
    label: 'Total VP spent',
    description: 'Cumulative VP spent in the store.',
    category: 'website',
  },
  {
    value: 'support_tickets',
    label: 'Support tickets opened',
    description: 'Support tickets a player has submitted.',
    category: 'website',
  },

  // Community / social
  {
    value: 'friends',
    label: 'Friends added',
    description: 'Number of accepted friends.',
    category: 'social',
  },
  {
    value: 'messages',
    label: 'Direct messages sent',
    description: 'Direct messages sent to other players.',
    category: 'social',
  },
  {
    value: 'chat',
    label: 'Global chat messages',
    description: 'Messages sent in the hub global chat.',
    category: 'social',
  },
  {
    value: 'forum',
    label: 'Forum threads created',
    description: 'Forum discussion threads started.',
    category: 'social',
  },
  {
    value: 'forum_replies',
    label: 'Forum replies posted',
    description: 'Replies posted on forum threads.',
    category: 'social',
  },
  {
    value: 'reputation',
    label: 'Reputation received',
    description: 'Net +rep received from other players.',
    category: 'social',
  },

  // Profile cosmetics
  {
    value: 'cosmetic_owned',
    label: 'Cosmetics owned',
    description: 'Owned inventory items with a cosmetic slot (banner / frame / nickname).',
    category: 'cosmetics',
  },
  {
    value: 'banner_owned',
    label: 'Banners owned',
    description: 'Profile banners currently in inventory.',
    category: 'cosmetics',
  },
  {
    value: 'frame_owned',
    label: 'Avatar frames owned',
    description: 'Avatar frames currently in inventory.',
    category: 'cosmetics',
  },
  {
    value: 'nickname_owned',
    label: 'Nickname effects owned',
    description: 'Nickname effects currently in inventory.',
    category: 'cosmetics',
  },
  {
    value: 'cosmetics_equipped',
    label: 'Cosmetics equipped',
    description: 'Lifetime times a cosmetic was equipped.',
    category: 'cosmetics',
  },
  {
    value: 'cosmetics_deleted',
    label: 'Cosmetics discarded',
    description: 'Lifetime times a cosmetic was discarded from inventory.',
    category: 'cosmetics',
  },
  {
    value: 'cosmetics_resold',
    label: 'Cosmetics resold',
    description: 'Lifetime times a cosmetic was sold back for VP.',
    category: 'cosmetics',
  },

  // Daily mission metrics (reset with the daily board)
  {
    value: 'daily_login',
    label: 'Daily hub login',
    description: 'Log into the hub once today.',
    category: 'daily',
  },
  {
    value: 'daily_chat',
    label: 'Daily live chat',
    description: 'Send a global chat message today.',
    category: 'daily',
  },
  {
    value: 'daily_forum',
    label: 'Daily forum post',
    description: 'Create a forum thread or reply today.',
    category: 'daily',
  },
  {
    value: 'daily_runs',
    label: 'Daily Deathrun match',
    description: 'Play a Deathrun match today.',
    category: 'daily',
  },
  {
    value: 'daily_horde',
    label: 'Daily Horde match',
    description: 'Play a Horde mode match today.',
    category: 'daily',
  },
  {
    value: 'daily_competitive',
    label: 'Daily Competitive match',
    description: 'Play a Competitive 4v4 match today.',
    category: 'daily',
  },
  {
    value: 'daily_leaderboard',
    label: 'Daily leaderboard visit',
    description: 'Open the leaderboard page today.',
    category: 'daily',
  },

  // Clans & Cases
  {
    value: 'clan_joined',
    label: 'Joined a clan',
    description: 'Player has created or joined a clan.',
    category: 'social',
  },
  {
    value: 'clan_wars_played',
    label: 'Clan wars played',
    description: 'Clan-vs-clan matches the player has taken part in.',
    category: 'social',
  },
  {
    value: 'clan_wars_won',
    label: 'Clan wars won',
    description: "Clan-vs-clan matches the player's clan won.",
    category: 'social',
  },
  {
    value: 'cases_opened',
    label: 'Cases opened',
    description: 'Total loot cases opened, free or purchased.',
    category: 'game',
  },
  {
    value: 'legendary_cases_opened',
    label: 'Legendary items won',
    description: 'Cases opened that dropped a legendary-rarity item.',
    category: 'game',
  },
];

type Row = [value: string, label: string, description: string];
const rows = (category: RequirementCategory, list: Row[]): RequirementType[] =>
  list.map(([value, label, description]) => ({ value, label, description, category }));

/** The label and help text for "defeat boss N", under whatever name the boss has now. */
export const bossRequirement = (n: number, name: string): RequirementType => ({
  value: `boss_${n}`,
  label: `Boss ${n} defeated: ${name}`,
  description: `Times the player's squad defeated ${name} (boss ${n}) in Horde.`,
  category: 'boss_each',
});

REQUIREMENT_TYPES.push(
  ...rows('horde', [
    ['horde_best_wave', 'Highest Horde wave reached', 'Best wave reached in any single Horde match.'],
    ['horde_level', 'Highest Horde level cleared', 'A level is five waves and its boss.'],
    ...HORDE_PLACES.map((p): Row => [
      `horde_place_${p.id}`,
      `${p.name} completed`,
      `1 once all five levels of the ${p.name} are cleared.`,
    ]),
  ]),
  ...rows('bosses', [
    ['boss_kills', 'Bosses defeated', 'Total Horde bosses defeated, repeats included.'],
    ['boss_unique', 'Different bosses defeated', 'How many of the bosses the player has beaten at least once.'],
    ['boss_highest', 'Highest boss beaten', 'The highest boss number (boss level) ever defeated.'],
    ['boss_final_blows', 'Boss final blows', 'Bosses where the player landed the killing hit.'],
  ]),
  ...BOSSES.map((b, i) => bossRequirement(i + 1, b.name)),
  ...rows('battleroyale', [
    ['battleroyale_runs', 'Battle Royale matches played', 'Battle Royale matches completed, casual and ranked.'],
    ['battleroyale_wins', 'Battle Royale wins', 'Battle Royale matches won.'],
    ['battleroyale_ranked_wins', 'Battle Royale ranked wins', 'Ranked Battle Royale matches won.'],
    ['battleroyale_kills', 'Battle Royale kills', 'Player kills in Battle Royale.'],
  ]),
  ...rows('game', [
    ['matches_played', 'Matches played (any mode)', 'Every finished match in any mode.'],
    ['matches_won', 'Matches won (any mode)', 'Every match won or survived in any mode.'],
    ['total_kills', 'Kills (any mode)', 'Players and monsters killed across all modes.'],
  ]),
  ...rows('progression', [
    ['game_level', 'In-game level', 'The level earned from matches (the one that upgrades powers).'],
    ['power_levels', 'Power levels bought', 'Total skill points spent on powers.'],
  ]),
  ...rows('skins', [
    ['skins_owned', 'Skins owned', 'Body and weapon skins in the inventory.'],
    ['weapon_skins_owned', 'Weapon skins owned', 'Weapon skins in the inventory.'],
    ['skins_equipped', 'Skins worn right now', 'Skin slots currently equipped.'],
  ]),
  ...rows(
    'skins',
    SKIN_ATTACH_SLOTS.filter((s) => s.id !== 'weapon').map((s): Row => [
      `skin_${s.id}_owned`,
      `${s.label} skins owned`,
      `${s.label} skins in the inventory.`,
    ])
  ),
  ...rows('daily', [
    ['daily_battleroyale', 'Daily Battle Royale match', 'Play a Battle Royale match today.'],
  ])
);

export function getRequirementType(value: string): RequirementType | undefined {
  return REQUIREMENT_TYPES.find((t) => t.value === value);
}

export function groupRequirementTypes(): Record<RequirementCategory, RequirementType[]> {
  const groups = Object.fromEntries(
    Object.keys(REQUIREMENT_CATEGORY_LABELS).map((key) => [key, [] as RequirementType[]])
  ) as Record<RequirementCategory, RequirementType[]>;
  for (const type of REQUIREMENT_TYPES) {
    groups[type.category].push(type);
  }
  return groups;
}
