/**
 * Match-shop power-ups. One set of rules for every mode, so "Speed" or
 * "Super Jump" does the same thing wherever a player buys it.
 */
import type { PlayerState } from '../schema/RoomState.js';
import { getMaxEnergyFor, getMaxHealth } from './ability-stats.js';

export const SPEED_BOOST = { factor: 1.25, ms: 20_000 };
export const JUMP_BOOST = { factor: 1.35, ms: 20_000 };
export const INVISIBLE_MS = 5000;
export const SHIELD_CAP = 100;

type Stat = 'speedMult' | 'jumpMult';
interface Boost {
  base: number;
  applied: number;
  until: number;
}

const boosts = new WeakMap<PlayerState, Partial<Record<Stat, Boost>>>();

function boost(player: PlayerState, stat: Stat, factor: number, ms: number, now: number) {
  const mine = boosts.get(player) ?? {};
  const running = mine[stat];
  // Buying again extends the boost; it never stacks.
  if (running && player.ability[stat] === running.applied) {
    running.until = now + ms;
  } else {
    const base = player.ability[stat] || 1;
    player.ability[stat] = base * factor;
    // Read back: the synced number may be stored less precisely.
    mine[stat] = { base, applied: player.ability[stat], until: now + ms };
  }
  boosts.set(player, mine);
}

/** Timed speed / jump boost from outside the shop (trigger zones). Re-applying extends it, never stacks. */
export function boostStat(player: PlayerState, stat: Stat, factor: number, ms: number, now: number): void {
  boost(player, stat, factor, ms, now);
}

/** End boosts that have run out. */
export function tickPowerUps(player: PlayerState, now: number): void {
  const mine = boosts.get(player);
  if (!mine) return;
  for (const stat of Object.keys(mine) as Stat[]) {
    const b = mine[stat]!;
    if (now < b.until) continue;
    // Spending skill points mid-boost already replaced the value.
    if (player.ability[stat] === b.applied) player.ability[stat] = b.base;
    delete mine[stat];
  }
}

/**
 * Apply a bought power-up. False when this effect isn't one every mode shares
 * (the room may handle it itself, and must not charge if it can't).
 */
export function applyPowerUp(player: PlayerState, effect: string, now: number): boolean {
  switch (effect) {
    case 'heal':
      player.health = Math.min(getMaxHealth(player), player.health + 50);
      return true;
    case 'shield':
      player.shieldHp = Math.min(SHIELD_CAP, (player.shieldHp || 0) + 50);
      return true;
    case 'energy':
      player.energy = getMaxEnergyFor(player);
      return true;
    case 'speed':
    case 'speed_boost':
      player.energy = getMaxEnergyFor(player);
      boost(player, 'speedMult', SPEED_BOOST.factor, SPEED_BOOST.ms, now);
      return true;
    case 'super_jump':
      boost(player, 'jumpMult', JUMP_BOOST.factor, JUMP_BOOST.ms, now);
      return true;
    case 'invisibility':
    case 'invisible':
      player.ability.visibilityEndsAt = now + INVISIBLE_MS;
      player.isInvisible = true;
      return true;
    case 'double_jump':
      player.ability.extraAirJumps = (player.ability.extraAirJumps || 0) + 1;
      return true;
    default:
      return false;
  }
}
