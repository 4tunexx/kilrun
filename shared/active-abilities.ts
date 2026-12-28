/**
 * Generic (server- and client-safe) activation logic for the 7 built-in
 * timed_buff/burst_effect powers (visibility, fly, hook, berserk, bullet,
 * thunder, backflip-dash). Framework-agnostic: operates on the `AbilityHost`
 * shape below, which the Colyseus `PlayerState` schema class satisfies
 * structurally (server/src/sim/active-abilities.ts re-exports this for that
 * use), and which Play Test's local sim also builds a plain object for —
 * so live matches and Play Test share the exact same activation/cooldown/
 * effect code instead of two copies that can drift apart.
 */
import {
  getTimedBuffStatsByKey,
  getBurstEffectStatsByKey,
  getEnergyCostForAbility,
  getCooldownForAbility,
  getAbilitySlotKind,
  getSlamParamsByKey,
  getActivePowerDefinitions,
  type AbilitySlotKind,
  type BurstEffectParams,
} from './power-definitions.js';
import { resolveSolidPads, type CorePad } from './sim-core.js';
import { PLAYER_HEIGHT, PLAYER_BODY_RADIUS } from './sim-constants.js';

export type ActiveAbilityKey =
  | 'visibility'
  | 'fly'
  | 'hook'
  | 'berserk'
  | 'bullet'
  | 'thunder'
  | 'backflip'
  | 'slam';

/** Longest a slam leap can stay "armed" before it fizzles (ms). */
export const SLAM_MAX_AIR_MS = 3000;
/** Shortest time in the air before a touchdown counts as the impact (ms). */
export const SLAM_MIN_AIR_MS = 250;
/** How long the impact stays flagged for clients' shockwave visuals (ms). */
export const SLAM_IMPACT_FX_MS = 900;

export interface AbilityHostState {
  visibilityEndsAt: number;
  flyEndsAt: number;
  hookEndsAt: number;
  berserkEndsAt: number;
  bulletEndsAt: number;
  thunderEndsAt: number;
  backflipEndsAt: number;
  /** Leap in progress: ends at the impact (or fizzles after SLAM_MAX_AIR_MS). */
  slamEndsAt: number;
  slamImpactAt: number;
  slamImpactX: number;
  slamImpactY: number;
  slamImpactRadius: number;
  visibilityCooldownEndsAt: number;
  flyCooldownEndsAt: number;
  hookCooldownEndsAt: number;
  berserkCooldownEndsAt: number;
  bulletCooldownEndsAt: number;
  thunderCooldownEndsAt: number;
  backflipCooldownEndsAt: number;
  slamCooldownEndsAt: number;
}

export interface AbilityHost {
  isAlive: boolean;
  hasFinished: boolean;
  energy: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  aimAngle: number;
  isInvisible: boolean;
  /** On the ground this tick — lets a slam leap notice its touchdown. */
  isGrounded?: boolean;
  ability: AbilityHostState;
}

const TELEPORT_SWEEP_STEP = 0.25;
/** Shorter than this and a wall is in the way: the power is not used up. */
const MIN_DASH = 0.75;

/**
 * Clamp a straight-line teleport (Hook pull, backflip dash) to the furthest
 * point along the path that isn't inside solid geometry, so these abilities
 * can never pass clean through a wall. Walks the path in small steps rather
 * than a true raycast — cheap, reuses the same `resolveSolidPads` collision
 * surface every other movement in the sim already trusts, and this only
 * runs once per activation, not per tick.
 */
function clampTeleportToSolids(
  fromX: number,
  fromY: number,
  z: number,
  toX: number,
  toY: number,
  pads: Iterable<CorePad> | undefined
): { x: number; y: number } {
  if (!pads) return { x: toX, y: toY };
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return { x: toX, y: toY };
  const steps = Math.max(1, Math.ceil(dist / TELEPORT_SWEEP_STEP));
  let safeX = fromX;
  let safeY = fromY;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = fromX + dx * t;
    const y = fromY + dy * t;
    const resolved = resolveSolidPads({ x, y, z }, pads, PLAYER_BODY_RADIUS, PLAYER_HEIGHT, false);
    if (resolved.touchingWall) break;
    safeX = x;
    safeY = y;
  }
  return { x: safeX, y: safeY };
}

export function defaultAbilityHostState(): AbilityHostState {
  return {
    visibilityEndsAt: 0,
    flyEndsAt: 0,
    hookEndsAt: 0,
    berserkEndsAt: 0,
    bulletEndsAt: 0,
    thunderEndsAt: 0,
    backflipEndsAt: 0,
    slamEndsAt: 0,
    slamImpactAt: 0,
    slamImpactX: 0,
    slamImpactY: 0,
    slamImpactRadius: 0,
    visibilityCooldownEndsAt: 0,
    flyCooldownEndsAt: 0,
    hookCooldownEndsAt: 0,
    berserkCooldownEndsAt: 0,
    bulletCooldownEndsAt: 0,
    thunderCooldownEndsAt: 0,
    backflipCooldownEndsAt: 0,
    slamCooldownEndsAt: 0,
  };
}

function getSlotCooldownEndsAt(host: AbilityHost, slot: AbilitySlotKind): number {
  switch (slot) {
    case 'visibility':
      return host.ability.visibilityCooldownEndsAt;
    case 'fly':
      return host.ability.flyCooldownEndsAt;
    case 'berserk':
      return host.ability.berserkCooldownEndsAt;
    case 'bullet':
      return host.ability.bulletCooldownEndsAt;
    case 'hook':
      return host.ability.hookCooldownEndsAt;
    case 'backflip':
      return host.ability.backflipCooldownEndsAt;
    case 'thunder':
      return host.ability.thunderCooldownEndsAt;
    case 'slam':
      return host.ability.slamCooldownEndsAt;
    default:
      return 0;
  }
}

function setSlotCooldownEndsAt(host: AbilityHost, slot: AbilitySlotKind, endsAt: number): void {
  switch (slot) {
    case 'visibility':
      host.ability.visibilityCooldownEndsAt = endsAt;
      break;
    case 'fly':
      host.ability.flyCooldownEndsAt = endsAt;
      break;
    case 'berserk':
      host.ability.berserkCooldownEndsAt = endsAt;
      break;
    case 'bullet':
      host.ability.bulletCooldownEndsAt = endsAt;
      break;
    case 'hook':
      host.ability.hookCooldownEndsAt = endsAt;
      break;
    case 'backflip':
      host.ability.backflipCooldownEndsAt = endsAt;
      break;
    case 'thunder':
      host.ability.thunderCooldownEndsAt = endsAt;
      break;
    case 'slam':
      host.ability.slamCooldownEndsAt = endsAt;
      break;
  }
}

export type AbilityDenyReason =
  | 'dead'
  | 'finished'
  | 'missing'
  | 'unlearned'
  | 'cooldown'
  | 'energy';

export type AbilityGate = { ok: true; reason?: never } | { ok: false; reason: AbilityDenyReason };

/**
 * Same deny rules `activateAbility` uses, without mutating the host.
 * Pass `levels` when the client knows the skill tree; omit it to skip the
 * unlearned check (live match may not have the tree loaded on the first tick).
 */
export function canActivateAbility(
  host: AbilityHost,
  abilityKey: string | null | undefined,
  now: number,
  levels?: Record<string, number> | null
): AbilityGate {
  if (!host.isAlive) return { ok: false, reason: 'dead' };
  if (host.hasFinished) return { ok: false, reason: 'finished' };
  if (!abilityKey) return { ok: false, reason: 'missing' };
  if (levels) {
    const level = levels[abilityKey] ?? 0;
    if (level <= 0) return { ok: false, reason: 'unlearned' };
  }
  const slot = getAbilitySlotKind(abilityKey);
  if (slot && getSlotCooldownEndsAt(host, slot) > now) return { ok: false, reason: 'cooldown' };
  const energyCost = getEnergyCostForAbility(abilityKey);
  if (energyCost > 0 && host.energy < energyCost) return { ok: false, reason: 'energy' };
  return { ok: true };
}

/**
 * Generic activation: dispatches on the power's EFFECT TEMPLATE (timed_buff
 * buffKind / burst_effect kind), not the literal ability key — a custom
 * power reusing one of these templates activates for real, same as the
 * original 6 (+ backflip dash).
 */
export function activateAbility(
  host: AbilityHost,
  abilityKey: string | null | undefined,
  now: number,
  levels: Record<string, number>,
  pads?: Iterable<CorePad>
): boolean {
  if (!canActivateAbility(host, abilityKey, now, levels).ok) return false;
  if (!abilityKey) return false;

  const level = levels[abilityKey] ?? 0;
  const slot = getAbilitySlotKind(abilityKey);
  const energyCost = getEnergyCostForAbility(abilityKey);

  const applied = applyAbilityEffect(host, abilityKey, level, now, pads);
  if (!applied) return false;

  if (energyCost > 0) {
    host.energy = Math.max(0, host.energy - energyCost);
  }
  if (slot) {
    const cooldownMs = getCooldownForAbility(abilityKey);
    if (cooldownMs > 0) setSlotCooldownEndsAt(host, slot, now + cooldownMs);
  }
  return true;
}

function applyAbilityEffect(
  host: AbilityHost,
  abilityKey: string,
  level: number,
  now: number,
  pads?: Iterable<CorePad>
): boolean {
  const timedBuff = getTimedBuffStatsByKey(abilityKey, level);
  if (timedBuff.buffKind) {
    if (!timedBuff.durationMs) return false;
    switch (timedBuff.buffKind) {
      case 'invisibility':
        host.ability.visibilityEndsAt = now + timedBuff.durationMs;
        host.isInvisible = true;
        return true;
      case 'fly':
        host.ability.flyEndsAt = now + timedBuff.durationMs;
        return true;
      case 'berserk':
        host.ability.berserkEndsAt = now + timedBuff.durationMs;
        return true;
      case 'unlimited_ammo':
        host.ability.bulletEndsAt = now + timedBuff.durationMs;
        return true;
      default:
        return false;
    }
  }

  const burst = getBurstEffectStatsByKey(abilityKey, level);
  if (burst.kind === 'range_pull') {
    if (!burst.rangeMeters || !burst.pullDurationMs) return false;
    const targetX = host.x + Math.cos(host.aimAngle || 0) * burst.rangeMeters;
    const targetY = host.y + Math.sin(host.aimAngle || 0) * burst.rangeMeters;
    const safe = clampTeleportToSolids(host.x, host.y, host.z, targetX, targetY, pads);
    if (Math.hypot(safe.x - host.x, safe.y - host.y) < MIN_DASH) return false;
    host.ability.hookEndsAt = now + burst.pullDurationMs;
    host.x = safe.x;
    host.y = safe.y;
    host.vz = Math.max(host.vz, 0.35);
    return true;
  }
  if (burst.kind === 'range_dash') {
    if (!burst.rangeMeters || !burst.pullDurationMs) return false;
    const targetX = host.x - Math.cos(host.aimAngle || 0) * burst.rangeMeters;
    const targetY = host.y - Math.sin(host.aimAngle || 0) * burst.rangeMeters;
    const safe = clampTeleportToSolids(host.x, host.y, host.z, targetX, targetY, pads);
    if (Math.hypot(safe.x - host.x, safe.y - host.y) < MIN_DASH) return false;
    host.ability.backflipEndsAt = now + burst.pullDurationMs;
    host.x = safe.x;
    host.y = safe.y;
    host.vz = Math.max(host.vz, 0.5);
    return true;
  }
  if (burst.kind === 'radius_damage') {
    if (!burst.radiusMeters || !burst.damage) return false;
    host.ability.thunderEndsAt = now + 250;
    return true;
  }
  if (burst.kind === 'slam_attack') {
    if (!burst.radiusMeters || !burst.damage) return false;
    // Launch; the shockwave itself fires on touchdown (see consumeSlamImpact).
    host.ability.slamEndsAt = now + SLAM_MAX_AIR_MS;
    host.vz = Math.max(host.vz, getSlamParamsByKey(abilityKey).leapVelocity);
    host.isGrounded = false;
    return true;
  }

  return false;
}

export function tickActiveAbilityTimers(host: AbilityHost, now: number): void {
  const a = host.ability;
  if (a.visibilityEndsAt > 0 && now >= a.visibilityEndsAt) {
    a.visibilityEndsAt = 0;
    host.isInvisible = false;
  }
  if (a.flyEndsAt > 0 && now >= a.flyEndsAt) a.flyEndsAt = 0;
  if (a.hookEndsAt > 0 && now >= a.hookEndsAt) a.hookEndsAt = 0;
  if (a.berserkEndsAt > 0 && now >= a.berserkEndsAt) a.berserkEndsAt = 0;
  if (a.bulletEndsAt > 0 && now >= a.bulletEndsAt) a.bulletEndsAt = 0;
  if (a.thunderEndsAt > 0 && now >= a.thunderEndsAt) a.thunderEndsAt = 0;
  if (a.backflipEndsAt > 0 && now >= a.backflipEndsAt) a.backflipEndsAt = 0;
  if (a.slamEndsAt > 0 && now >= a.slamEndsAt) a.slamEndsAt = 0;
  if (a.slamCooldownEndsAt > 0 && now >= a.slamCooldownEndsAt) a.slamCooldownEndsAt = 0;
  if (a.visibilityCooldownEndsAt > 0 && now >= a.visibilityCooldownEndsAt) a.visibilityCooldownEndsAt = 0;
  if (a.flyCooldownEndsAt > 0 && now >= a.flyCooldownEndsAt) a.flyCooldownEndsAt = 0;
  if (a.hookCooldownEndsAt > 0 && now >= a.hookCooldownEndsAt) a.hookCooldownEndsAt = 0;
  if (a.berserkCooldownEndsAt > 0 && now >= a.berserkCooldownEndsAt) a.berserkCooldownEndsAt = 0;
  if (a.bulletCooldownEndsAt > 0 && now >= a.bulletCooldownEndsAt) a.bulletCooldownEndsAt = 0;
  if (a.thunderCooldownEndsAt > 0 && now >= a.thunderCooldownEndsAt) a.thunderCooldownEndsAt = 0;
  if (a.backflipCooldownEndsAt > 0 && now >= a.backflipCooldownEndsAt) a.backflipCooldownEndsAt = 0;
}

export function isUnlimitedAmmoActive(host: AbilityHost, now: number): boolean {
  return host.ability.bulletEndsAt > 0 && now < host.ability.bulletEndsAt;
}

export function isBerserkActive(host: AbilityHost, now: number): boolean {
  return host.ability.berserkEndsAt > 0 && now < host.ability.berserkEndsAt;
}

export function isFlyActive(host: AbilityHost, now: number): boolean {
  return host.ability.flyEndsAt > 0 && now < host.ability.flyEndsAt;
}

export function isInvisibleActive(host: AbilityHost, now: number): boolean {
  return host.ability.visibilityEndsAt > 0 && now < host.ability.visibilityEndsAt;
}

export interface SlamImpact {
  x: number;
  y: number;
  radius: number;
  /** Damage at the centre of the shockwave. */
  damage: number;
  /** Share of that damage left at the rim. */
  falloffMin: number;
}

/** Key of the power that slams (the stock 'slam', else any custom slam_attack power). */
function slamPowerKey(levels: Record<string, number>): string | null {
  const defs = getActivePowerDefinitions();
  const own = defs.find(
    (d) => d.effectType === 'burst_effect' && (d.effectParams as BurstEffectParams).kind === 'slam_attack' && (levels[d.key] ?? 0) > 0
  );
  return own?.key ?? null;
}

/**
 * Call once per tick AFTER movement. While a slam leap is armed, the first
 * touchdown ends it and returns the shockwave to apply (null otherwise).
 * Stamps the impact (time, place, radius) on the host so every client can
 * draw the same shockwave.
 */
export function consumeSlamImpact(
  host: AbilityHost,
  now: number,
  levels: Record<string, number>
): SlamImpact | null {
  const a = host.ability;
  if (a.slamEndsAt <= 0) return null;
  const startedAt = a.slamEndsAt - SLAM_MAX_AIR_MS;
  if (!host.isAlive) {
    a.slamEndsAt = 0;
    return null;
  }
  if (host.isGrounded !== true || host.vz > 0.5 || now - startedAt < SLAM_MIN_AIR_MS) return null;
  const key = slamPowerKey(levels);
  a.slamEndsAt = 0;
  if (!key) return null;
  const stats = getBurstEffectStatsByKey(key, levels[key] ?? 0);
  if (!stats.radiusMeters || !stats.damage) return null;
  a.slamImpactAt = now;
  a.slamImpactX = host.x;
  a.slamImpactY = host.y;
  a.slamImpactRadius = stats.radiusMeters;
  return {
    x: host.x,
    y: host.y,
    radius: stats.radiusMeters,
    damage: stats.damage,
    falloffMin: getSlamParamsByKey(key).falloffMin,
  };
}

/** The leap is in progress or its impact is still on screen. */
export function isSlamActive(host: AbilityHost, now: number): boolean {
  return host.ability.slamEndsAt > now || (host.ability.slamImpactAt > 0 && now - host.ability.slamImpactAt < SLAM_IMPACT_FX_MS);
}
