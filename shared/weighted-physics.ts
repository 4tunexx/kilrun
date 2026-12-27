/** Physics options with the held weapon's weight applied. */
import type { CorePhysOpts } from './sim-core.js';
import { JUMP_VELOCITY, DOUBLE_JUMP_VELOCITY, MAX_GROUND_SPEED } from './sim-constants.js';
import { weaponWeight } from './weapon-weight.js';

export function weighted<T extends CorePhysOpts>(
  opts: T | undefined,
  enabled: boolean,
  weaponId?: string | null,
  kind?: string | null,
  aiming = false
): T | undefined {
  if (!enabled) return opts;
  const weight = weaponWeight(weaponId, kind);
  return {
    ...(opts as T),
    walkSpeed: (opts?.walkSpeed ?? MAX_GROUND_SPEED) * weight.speed * (aiming ? weight.aim : 1),
    jumpVelocity: (opts?.jumpVelocity ?? JUMP_VELOCITY) * weight.jump,
    doubleJumpVelocity: (opts?.doubleJumpVelocity ?? DOUBLE_JUMP_VELOCITY) * weight.jump,
  };
}
