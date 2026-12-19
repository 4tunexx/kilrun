/**
 * Shared hitscan burst helpers (pellets + ADS cone) for Horde / Competitive.
 */

import type { PlayerState } from '../schema/RoomState.js';
import { isHitByShot } from './collision.js';
import { effectiveWeaponCone as effectiveWeaponConeShared } from '../../../shared/hitscan.js';
import { scatterOffset, shotAccuracy, type ShotAccuracy } from '../../../shared/shot-accuracy.js';
import { HANDS_HEAVY_MULT, HANDS_ID } from '../../../shared/weapon-pack.js';

/** Least time between two charged punches (the charge itself is client side). */
const HEAVY_PUNCH_GAP_MS = 800;
const heavyMemory = new WeakMap<object, { asked: boolean; last: number }>();

/**
 * A charged bare-hand punch is asked for by one press of the heavy flag.
 * Returns true once per press, and at most once per HEAVY_PUNCH_GAP_MS.
 */
export function takeHeavyPunch(player: PlayerState, asked: boolean, now: number): boolean {
  const memory = heavyMemory.get(player) ?? { asked: false, last: 0 };
  heavyMemory.set(player, memory);
  const edge = asked && !memory.asked;
  memory.asked = asked;
  if (!edge || player.weaponId !== HANDS_ID || player.weaponKind !== 'melee') return false;
  if (now - memory.last < HEAVY_PUNCH_GAP_MS) return false;
  memory.last = now;
  return true;
}

/** How steady this shooter is right now: stance, movement, air, just landed. */
export function shooterAccuracy(player: PlayerState): ShotAccuracy {
  return shotAccuracy({
    grounded: player.isGrounded,
    crouching: player.isCrouching,
    sliding: player.isSliding,
    sprinting: player.isSprinting,
    moveMag: player.moveMag,
    sinceLandMs: player.landedAt ? Date.now() - player.landedAt : Infinity,
  });
}

export function effectiveWeaponCone(player: PlayerState, aimHeld: boolean): number {
  // Stance affects where shots land (scatter), not how forgiving the hit test is.
  return effectiveWeaponConeShared({
    coneRadians: player.weaponConeRadians,
    aimHeld,
    adsConeScale: player.weaponAdsConeScale,
    hipfireConeScale: player.weaponHipfireConeScale,
  });
}

export function weaponPelletCount(player: PlayerState): number {
  const n = Math.floor(player.weaponPellets || 1);
  return Math.max(1, Math.min(16, Number.isFinite(n) ? n : 1));
}

/** Damage dealt by one pellet (shop damage is per-pellet for multi-pellet weapons). */
export function weaponPelletDamage(player: PlayerState, heavy = false): number {
  const base = player.weaponDamage > 0 ? player.weaponDamage : 25;
  if (player.weaponKind === 'melee') {
    return base * (player.ability.punchDamageMult || 1) * (heavy ? HANDS_HEAVY_MULT : 1);
  }
  return base;
}

/**
 * Sample pellet aim offsets inside the weapon cone.
 * Single-pellet weapons return [[0,0]] (no jitter).
 */
export function pelletAimOffsets(
  pellets: number,
  cone: number,
  scatter = 0
): Array<{ yaw: number; pitch: number }> {
  // The whole volley shares one aim error (moving / jumping / just landed).
  const err = scatterOffset(scatter);
  if (pellets <= 1) return [err];
  const out: Array<{ yaw: number; pitch: number }> = [];
  for (let i = 0; i < pellets; i++) {
    out.push({
      yaw: err.yaw + (Math.random() - 0.5) * 2 * cone,
      pitch: err.pitch + (Math.random() - 0.5) * cone,
    });
  }
  return out;
}

export function isTargetHitByPellet(
  shooter: PlayerState,
  target: { x: number; y: number; z: number },
  range: number,
  cone: number,
  yawOffset: number,
  pitchOffset: number,
  extras?: { targetHeight?: number; targetRadius?: number }
): boolean {
  return isHitByShot(
    shooter.x,
    shooter.y,
    shooter.aimAngle + yawOffset,
    target.x,
    target.y,
    range,
    cone,
    {
      shooterZ: shooter.z,
      aimPitch: (shooter.aimPitch || 0) + pitchOffset,
      targetZ: target.z,
      targetHeight: extras?.targetHeight,
      targetRadius: extras?.targetRadius,
    }
  );
}
