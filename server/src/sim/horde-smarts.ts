/** How clever Horde enemies are. It climbs with the wave, unless the test console pins it. */
import type { BotSkill } from './bot-brain.js';

export interface HordeSmarts {
  tier: BotSkill;
  /** Paths go round traps. */
  avoidTraps: boolean;
  /** How far ahead of a moving player they aim their run, in seconds. */
  lead: number;
  /** Multiplies how wide they swing round on the approach. */
  flank: number;
  /** Sidestep when a player is aiming at them (0 to 1). */
  dodge: number;
  /** Multiplies the wind-up before a hit and the wait between hits. */
  windup: number;
  cooldown: number;
}

export const HORDE_SMARTS: Record<BotSkill, HordeSmarts> = {
  easy: { tier: 'easy', avoidTraps: false, lead: 0, flank: 0.6, dodge: 0, windup: 1.15, cooldown: 1.15 },
  normal: { tier: 'normal', avoidTraps: true, lead: 0.25, flank: 1, dodge: 0.2, windup: 1, cooldown: 1 },
  hard: { tier: 'hard', avoidTraps: true, lead: 0.55, flank: 1.6, dodge: 0.55, windup: 0.85, cooldown: 0.85 },
  elite: { tier: 'elite', avoidTraps: true, lead: 0.8, flank: 2.2, dodge: 0.9, windup: 0.7, cooldown: 0.72 },
};

export function hordeSmarts(wave: number, override: BotSkill | 'auto' = 'auto'): HordeSmarts {
  if (override !== 'auto') return HORDE_SMARTS[override];
  return HORDE_SMARTS[wave >= 9 ? 'elite' : wave >= 6 ? 'hard' : wave >= 3 ? 'normal' : 'easy'];
}

/** Whether someone at `from` facing `aim` is pointing at `at`. */
export function isAimedAt(from: { x: number; y: number }, aim: number, at: { x: number; y: number }, range = 18): boolean {
  const dx = at.x - from.x;
  const dy = at.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2.5 || dist > range) return false;
  return Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - aim), Math.cos(Math.atan2(dy, dx) - aim))) < 0.14;
}
