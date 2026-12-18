import type { PlayerState } from '../schema/RoomState.js';
import { consumeSlamImpact, type SlamImpact } from '../../../shared/active-abilities.js';
import { shockwaveDamageAt } from '../../../shared/power-definitions.js';
import { getPlayerAbilityLevels } from './active-abilities.js';

/** A shockwave only reaches what is about as high as the slammer. */
const SLAM_MAX_VERTICAL_REACH = 3.5;

/** Ends the slam leap on touchdown and returns the shockwave to apply (or null). */
export function takeSlamImpact(player: PlayerState, now: number): SlamImpact | null {
  if (player.ability.slamEndsAt <= 0) return null;
  return consumeSlamImpact(player, now, getPlayerAbilityLevels(player));
}

/** Damage the shockwave deals to something at (x, y, z): more up close, none out of reach. */
export function slamDamageTo(impact: SlamImpact, x: number, y: number, z: number, impactZ: number): number {
  if (Math.abs(z - impactZ) > SLAM_MAX_VERTICAL_REACH) return 0;
  return shockwaveDamageAt(Math.hypot(x - impact.x, y - impact.y), impact.radius, impact.damage, impact.falloffMin);
}
