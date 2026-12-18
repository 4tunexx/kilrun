/**
 * Shared platformer collision + movement core — the ONE implementation of
 * pad support, solid push-out, ledge assist, ground glue, and the Foundry
 * movement tick (wish-speed, jump, slide, flip, wall-jump, fall damage).
 *
 * The authoritative server (`server/src/sim/movement.ts`) and the client
 * predictor / Play Test (`src/lib/platformer-sim.ts`) are thin adapters that
 * map their state containers onto these types and call `stepSim`. Collision
 * helpers stay here too so neither side can disagree about where the ground is.
 *
 * Structural typing is deliberate: `CorePad` / `CoreGameplayPad` are read-only
 * surfaces satisfied by both the Colyseus `PlatformState` schema instance and
 * the plain `SimPad` object literal, so neither side has to convert or copy
 * pads per tick.
 *
 * Tunables live in `shared/sim-constants.ts`.
 */

import type { CustomMoveDef } from './custom-moves.js';
import {
  APEX_GRAVITY_MULT,
  APEX_VZ_THRESHOLD,
  COLLISION_SKIN,
  COYOTE_TIME_MS,
  CROUCH_SPEED_MULTIPLIER,
  DOUBLE_JUMP_VELOCITY,
  ENERGY_DRAIN_RATE,
  ENERGY_RUN_DRAIN_RATE,
  ENERGY_EXHAUSTED_THRESHOLD,
  ENERGY_REGEN_RATE,
  FALL_DAMAGE_PER_MS,
  FALL_DAMAGE_SPEED,
  FLIP_COOLDOWN_MS,
  FLIP_DURATION_MS,
  FLIP_ENERGY_COST,
  FLIP_PUSH_SPEED,
  WALL_RUN_MAX_MS,
  WALL_RUN_SPEED,
  WALL_RUN_LIFT,
  WALL_RUN_GRAV_MULT,
  WALL_RUN_REACH,
  FLIP_VELOCITY,
  GRAVITY,
  GROUND_FOLLOW_SPEED,
  JUMP_BUFFER_MS,
  JUMP_CUT_MULTIPLIER,
  JUMP_ENERGY_COST,
  JUMP_PAD_BOOST,
  JUMP_VELOCITY,
  LAND_SNAP_FAST,
  LAND_SNAP_SLOW,
  LAND_STEP_CLIMB,
  LAND_STEP_DESCEND,
  LEDGE_ASSIST,
  MAX_ENERGY,
  MAX_FALL_SPEED,
  MAX_GROUND_SPEED,
  WALK_GAIT_MULTIPLIER,
  MELEE_MOVE_MULT,
  PLAYER_BODY_RADIUS,
  PLAYER_HEIGHT,
  SLIDE_COOLDOWN_MS,
  SLIDE_DURATION_MS,
  SLIDE_ENERGY_COST,
  SLIDE_HOLD_COAST_MS,
  SLIDE_HOLD_SNAP_AFTER_MS,
  SPRINT_MULTIPLIER,
  WALL_JUMP_ENABLED_DEFAULT,
  WALL_JUMP_HORIZ_VEL,
  WALL_JUMP_LOCKOUT_MS,
  CLIMB_ENERGY_COST,
  CLIMB_MAX_HEIGHT,
  CLIMB_MIN_HEIGHT,
  CLIMB_MS,
  CLIMB_RISE_SHARE,
  WALL_ACTION_CLIMB,
  WALL_ACTION_JUMP,
  WALL_ACTION_KICK,
  WALL_JUMP_ANIM_MS,
  WALL_KICK_HORIZ,
  WALL_KICK_LOCKOUT_MS,
  WALL_KICK_MS,
  WALL_KICK_VERT,
  WALL_JUMP_VERT_VEL,
  WALL_SLIDE_GRAV_MULT,
} from './sim-constants.js';

/** Minimum pad surface both `SimPad` and `PlatformState` satisfy. */
export interface CorePad {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  /** Vertical thickness below the top face. Falsy/0 is treated as 0.2. */
  height?: number;
  /** Analytic ramp slope, dz per unit of PAD-LOCAL x/y (see padTopZAt). */
  slopeGradX?: number;
  slopeGradY?: number;
  /** Yaw in radians (sim XY plane) — enables OBB support and side collision. */
  rotYaw?: number;
  /** Walk-over pad (floor, tread, jump pad, ice/conveyor/sand): never blocks sideways. */
  topOnly?: boolean;
  /** Button-wired door: passes straight through while open. */
  doorControlled?: boolean;
  open?: boolean;
  /** Solid FX: pad is currently intangible (hidden / mid-vanish). */
  fxHidden?: boolean;
  /** Solid FX reveal amount (0 = hidden, 1 = visible) — visual sync. */
  fxProgress?: number;
}

export interface CoreSupportHit<T> {
  pad: T;
  topZ: number;
}

export interface CoreSolidResult {
  x: number;
  y: number;
  z: number;
  touchingWall: boolean;
  wallNormalX: number;
  wallNormalY: number;
  /** Height of the top of the wall last touched. */
  wallTopZ: number;
}

/** A door that is currently open must not support or block the player. */
export function padBlocksMovement(pad: CorePad): boolean {
  if (pad.fxHidden) return false;
  return !(pad.doorControlled && pad.open);
}

/** Effective vertical thickness of a pad's solid body. */
export function padBoxHeight(pad: CorePad): number {
  return pad.height && pad.height > 0 ? pad.height : 0.2;
}

/** World XY -> pad-local XY (rotYaw around the Z-up sim axis). */
export function toPadLocal(
  x: number,
  y: number,
  cx: number,
  cy: number,
  rotYaw: number
): { lx: number; ly: number } {
  const dx = x - cx;
  const dy = y - cy;
  if (!rotYaw) return { lx: dx, ly: dy };
  const c = Math.cos(-rotYaw);
  const s = Math.sin(-rotYaw);
  return { lx: dx * c - dy * s, ly: dx * s + dy * c };
}

/** Pad-local XY -> world XY. */
export function fromPadLocal(
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  rotYaw: number
): { x: number; y: number } {
  if (!rotYaw) return { x: cx + lx, y: cy + ly };
  const c = Math.cos(rotYaw);
  const s = Math.sin(rotYaw);
  return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
}

/**
 * Standing height on a (possibly sloped, possibly rotated) pad.
 *
 * The slope gradients are defined in the pad's LOCAL frame, so they must be
 * applied to local offsets. Feeding world-space deltas here instead silently
 * produces the right answer only while rotYaw is 0 — which is why a rotated
 * ramp used to put the client a full meter off the server's answer.
 */
export function padTopZAt(pad: CorePad, x: number, y: number): number {
  const gradX = pad.slopeGradX || 0;
  const gradY = pad.slopeGradY || 0;
  if (!gradX && !gradY) return pad.z;
  const { lx, ly } = toPadLocal(x, y, pad.x, pad.y, pad.rotYaw || 0);
  return pad.z + gradX * lx + gradY * ly;
}

/**
 * Distance test between the player's round footprint and a pad rectangle, in
 * pad-local space. `dx`/`dy` are how far the centre sits outside each face, so
 * both being > 0 means the closest point is a corner.
 */
function footprintGap(lx: number, ly: number, pad: CorePad) {
  const dx = Math.max(0, Math.abs(lx) - pad.width / 2);
  const dy = Math.max(0, Math.abs(ly) - pad.depth / 2);
  return { dx, dy, dist: dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy) };
}

/**
 * Highest pad at or under the feet, else the lowest overlapping step we could
 * climb onto. Preferring "at/under feet" avoids the ramp hop you get from a
 * plain highest-wins search, while the climb fallback stops a lower pad from
 * capturing the player forever.
 */
export function findSupportPad<T extends CorePad>(
  x: number,
  y: number,
  z: number,
  pads: Iterable<T>,
  radius: number = PLAYER_BODY_RADIUS,
  maxSnapDown: number = LAND_SNAP_SLOW
): CoreSupportHit<T> | null {
  let bestBelow: CoreSupportHit<T> | null = null;
  let bestClimb: CoreSupportHit<T> | null = null;
  for (const pad of pads) {
    if (!padBlocksMovement(pad)) continue;
    const { lx, ly } = toPadLocal(x, y, pad.x, pad.y, pad.rotYaw || 0);
    if (footprintGap(lx, ly, pad).dist > radius) continue;
    const topZ = pad.z + (pad.slopeGradX || 0) * lx + (pad.slopeGradY || 0) * ly;
    if (z < topZ - maxSnapDown || z > topZ + 0.55) continue;
    // A walkable slope rises under a moving player: after one tick of travel its
    // surface is already above the feet. Count that rise as "at the feet", or a
    // lower pad beneath the ramp wins every other tick and running uphill hops.
    const slopeRise = Math.hypot(pad.slopeGradX || 0, pad.slopeGradY || 0) * 0.3;
    if (topZ <= z + 0.05 + slopeRise) {
      if (!bestBelow || topZ > bestBelow.topZ) bestBelow = { pad, topZ };
    } else if (!bestClimb || topZ < bestClimb.topZ) {
      bestClimb = { pad, topZ };
    }
  }
  return bestBelow ?? bestClimb;
}

/**
 * Pull the feet back onto a pad when barely off the rim (ledge forgiveness).
 * Intentionally uses the world-axis footprint rather than the OBB — this is a
 * forgiveness nudge, not a collision result.
 */
export function tryLedgeAssistPads<T extends CorePad>(
  x: number,
  y: number,
  z: number,
  pads: Iterable<T>
): { x: number; y: number } | null {
  for (const pad of pads) {
    if (!padBlocksMovement(pad)) continue;
    const topZ = pad.z;
    if (z < topZ - LAND_SNAP_SLOW || z > topZ + 0.55) continue;
    const halfW = pad.width / 2;
    const halfD = pad.depth / 2;
    const ox = Math.max(0, Math.abs(x - pad.x) - halfW);
    const oy = Math.max(0, Math.abs(y - pad.y) - halfD);
    if (ox > LEDGE_ASSIST || oy > LEDGE_ASSIST) continue;
    if (ox <= 0 && oy <= 0) continue;
    return {
      x: clampCore(x, pad.x - halfW + 0.04, pad.x + halfW - 0.04),
      y: clampCore(y, pad.y - halfD + 0.04, pad.y + halfD - 0.04),
    };
  }
  return null;
}

/**
 * Push the player out of tall solid volumes and report the last wall normal
 * touched (for wall slide / wall jump).
 *
 * Short solids the player's feet are already near get stepped onto instead of
 * blocking. Raising z here rather than leaving it to findSupportPad matters:
 * that function prefers whatever is already under the feet, so a step sitting
 * on a floor would otherwise keep resolving to the floor and the player would
 * walk through the step's body at floor height.
 */
export function resolveSolidPads<T extends CorePad>(
  pos: { x: number; y: number; z: number },
  pads: Iterable<T>,
  radius: number = PLAYER_BODY_RADIUS,
  height: number = PLAYER_HEIGHT,
  isGrounded = false
): CoreSolidResult {
  let { x, y } = pos;
  let z = pos.z;
  let touchingWall = false;
  let wallNormalX = 0;
  let wallNormalY = 0;
  let wallTopZ = 0;

  const solids: T[] = [];
  for (const pad of pads) {
    if (padBlocksMovement(pad) && !pad.topOnly) solids.push(pad);
  }

  // Faces first, corners second: where two pieces abut, the face push already
  // clears the neighbour's corner, so the player slides across the join instead
  // of snagging on it.
  for (const cornerPass of [false, true]) {
    for (const pad of solids) {
      const yaw = pad.rotYaw || 0;
      const { lx, ly } = toPadLocal(x, y, pad.x, pad.y, yaw);
      const gap = footprintGap(lx, ly, pad);
      const atCorner = gap.dx > 0 && gap.dy > 0;
      if (atCorner !== cornerPass || gap.dist >= radius) continue;

      const boxH = padBoxHeight(pad);
      const topZ = pad.z;
      const bottomZ = topZ - boxH;

      if (isGrounded && boxH <= LAND_STEP_CLIMB && z >= topZ - LAND_STEP_CLIMB) {
        if (z < topZ) z = topZ;
        continue;
      }

      const playerBottom = z;
      const playerTop = z + height;
      if (playerTop <= bottomZ + COLLISION_SKIN || playerBottom >= topZ - COLLISION_SKIN) {
        continue;
      }

      const halfW = pad.width / 2;
      const halfD = pad.depth / 2;
      const signX = Math.sign(lx || 1);
      const signY = Math.sign(ly || 1);
      let outLx = lx;
      let outLy = ly;
      let nLx = 0;
      let nLy = 0;
      if (atCorner) {
        // Round footprint: slide around the corner along the radial direction.
        nLx = (signX * gap.dx) / gap.dist;
        nLy = (signY * gap.dy) / gap.dist;
        outLx = signX * halfW + nLx * radius;
        outLy = signY * halfD + nLy * radius;
      } else if (halfW + radius - Math.abs(lx) < halfD + radius - Math.abs(ly)) {
        outLx = signX * (halfW + radius);
        nLx = signX;
      } else {
        outLy = signY * (halfD + radius);
        nLy = signY;
      }
      touchingWall = true;
      const world = fromPadLocal(outLx, outLy, pad.x, pad.y, yaw);
      x = world.x;
      y = world.y;
      const nWorld = fromPadLocal(nLx, nLy, 0, 0, yaw);
      wallNormalX = nWorld.x;
      wallNormalY = nWorld.y;
      wallTopZ = topZ;
    }
  }

  return { x, y, z, touchingWall, wallNormalX, wallNormalY, wallTopZ };
}

/**
 * When ascending (the Fly power — nothing else moves `z` freely upward),
 * stop the player's head just below the underside of any solid pad overhead
 * instead of passing straight through it. Same box test `resolveSolidPads`
 * uses, resolved vertically (clamp z) instead of horizontally (push x/y).
 */
export function clampAscendingZ<T extends CorePad>(
  x: number,
  y: number,
  fromZ: number,
  toZ: number,
  pads: Iterable<T>,
  radius: number = PLAYER_BODY_RADIUS,
  height: number = PLAYER_HEIGHT
): number {
  if (toZ <= fromZ) return toZ;
  let clamped = toZ;
  for (const pad of pads) {
    if (!padBlocksMovement(pad) || pad.topOnly) continue;
    const bottomZ = pad.z - padBoxHeight(pad);
    if (bottomZ <= fromZ + height) continue; // no headroom to protect at the start
    const { lx, ly } = toPadLocal(x, y, pad.x, pad.y, pad.rotYaw || 0);
    if (footprintGap(lx, ly, pad).dist >= radius) continue;
    if (bottomZ < clamped + height) {
      clamped = Math.min(clamped, bottomZ - height - COLLISION_SKIN);
    }
  }
  return Math.max(fromZ, clamped);
}

/**
 * Rate-limited vertical stick to a support top.
 *
 * Stepped ramp pads change topZ by small amounts per cell; hard-assigning z
 * every tick reads as a bumpy road once the camera amplifies it. Fresh
 * landings are allowed a bigger correction than continuous ground following.
 */
export function glueToSupport(
  body: { z: number; vz: number },
  supportTopZ: number,
  dtSeconds: number,
  freshLanding: boolean
): void {
  const delta = supportTopZ - body.z;
  if (freshLanding) {
    if (delta > 0) body.z += Math.min(delta, LAND_STEP_CLIMB);
    else if (delta < 0) body.z += Math.max(delta, -LAND_STEP_DESCEND);
    else body.z = supportTopZ;
  } else {
    const maxStep = Math.max(GROUND_FOLLOW_SPEED * Math.max(dtSeconds, 1 / 240), 0.002);
    if (Math.abs(delta) <= 0.0015) {
      body.z = supportTopZ;
    } else if (delta > 0) {
      body.z += Math.min(delta, Math.min(maxStep, LAND_STEP_CLIMB));
    } else {
      body.z += Math.max(delta, -Math.min(maxStep, LAND_STEP_DESCEND));
    }
  }
  body.vz = 0;
}

function clampCore(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

/** Gameplay fields both SimPad and PlatformState carry on top of CorePad. */
export interface CoreGameplayPad extends CorePad {
  kind?: string;
  boost?: number;
  conveyorSpeed?: number;
  conveyorDirX?: number;
  conveyorDirY?: number;
  id?: string;
  entityId?: string;
}

export interface CoreBody {
  x: number;
  y: number;
  z: number;
  vz: number;
  isGrounded: boolean;
  energy: number;
}

export interface CoreScratch {
  velX: number;
  velY: number;
  coyoteMs: number;
  jumpBufferMs: number;
  wasJumpHeld: boolean;
  exhausted: boolean;
  jumpCount: number;
  touchingWallX: number;
  touchingWallY: number;
  /** Top of the wall in reach (see touchingWallX). */
  touchingWallTopZ: number;
  wallJumpLockoutMs: number;
  /** Time left rising up a wall; 0 = not climbing. */
  climbMs: number;
  climbTopZ: number;
  climbVz: number;
  climbNormalX: number;
  climbNormalY: number;
  /** WALL_ACTION_*: which wall move is on show (for the animation). */
  wallAction: number;
  wallActionMs: number;
  supportPadId: string | null;
  slideMs: number;
  slideCooldownMs: number;
  slideHeldMs: number;
  /** Time left in the current wall run; 0 = not running on a wall. */
  wallRunMs: number;
  /** +1 the wall is on the runner's right, -1 on the left. */
  wallRunSide: number;
  wallRunNormalX: number;
  wallRunNormalY: number;
  /** Which way along the wall: +1 / -1. */
  wallRunDir: number;
  /** One wall run per time off the ground. */
  wallRunUsed: boolean;
  wasCrouchHeld: boolean;
  wasSlideKeyHeld: boolean;
  flipMs: number;
  flipCooldownMs: number;
  wasFlipHeld: boolean;
  flipLockoutMs: number;
  customMoveWasHeld: Map<string, boolean>;
  customMoveActiveId: string;
  customMoveActiveUntil: number;
  customMoveCooldownEndsAt: Map<string, number>;
  extraAirJumps: number;
  /** Power-up air jumps spent since leaving the ground. */
  bonusJumpsUsed: number;
  minAirVz: number;
  fallDamageThisTick: number;
  slowUntil: number;
  slideCooldownEndsAt: number;
  flipCooldownEndsAt: number;
}

export interface CoreInput {
  moveX: number;
  moveY: number;
  jumpPressed: boolean;
  sprint: boolean;
  /** Moving without the Run key. */
  walk?: boolean;
  crouch: boolean;
  meleeActive?: boolean;
  flipPressed?: boolean;
  slidePressed?: boolean;
  customMoveKeysHeld?: string[];
  cameraYaw?: number;
  /** Where the body is looking; a back flip travels away from it. */
  facingYaw?: number;
}

export interface CoreBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface CorePhysOpts {
  gravity?: number;
  jumpVelocity?: number;
  doubleJumpVelocity?: number;
  doubleJumpEnabled?: boolean;
  jumpCutMult?: number;
  coyoteMs?: number;
  jumpBufferMs?: number;
  walkSpeed?: number;
  sprintMult?: number;
  crouchMult?: number;
  maxFallSpeed?: number;
  apexGravMult?: number;
  slideEnabled?: boolean;
  slideMult?: number;
  slideDurationMs?: number;
  slideCooldownMs?: number;
  wallJumpEnabled?: boolean;
  wallJumpHorizVel?: number;
  wallJumpVertVel?: number;
  wallSlideGravMult?: number;
  customMoves?: CustomMoveDef[];
  fallDamageReduction?: number;
  /** Power-up: extra air jumps per trip (on top of the double jump). */
  bonusAirJumps?: number;
  /** Power-up: nothing costs energy. */
  freeEnergy?: boolean;
  maxEnergy?: number;
  nowMs?: number;
  slowUntil?: number;
  /** Server fly power: skip glue, steer Z from jump/crouch, keep XY. */
  flyActive?: boolean;
  /** Below this Z, vertical velocity is killed (void). */
  voidZ?: number;
  /** Server custom-move unlock gate. Default: allow. */
  canTriggerCustomMove?: (move: CustomMoveDef) => boolean;
}

export function createCoreScratch(): CoreScratch {
  return {
    velX: 0,
    velY: 0,
    coyoteMs: 0,
    jumpBufferMs: 0,
    wasJumpHeld: false,
    exhausted: false,
    jumpCount: 0,
    touchingWallX: 0,
    touchingWallY: 0,
    touchingWallTopZ: 0,
    wallJumpLockoutMs: 0,
    climbMs: 0,
    climbTopZ: 0,
    climbVz: 0,
    climbNormalX: 0,
    climbNormalY: 0,
    wallAction: 0,
    wallActionMs: 0,
    supportPadId: null,
    slideMs: 0,
    slideCooldownMs: 0,
    slideHeldMs: 0,
    wallRunMs: 0,
    wallRunSide: 0,
    wallRunNormalX: 0,
    wallRunNormalY: 0,
    wallRunDir: 1,
    wallRunUsed: false,
    wasCrouchHeld: false,
    wasSlideKeyHeld: false,
    flipMs: 0,
    flipCooldownMs: 0,
    wasFlipHeld: false,
    flipLockoutMs: 0,
    customMoveWasHeld: new Map(),
    customMoveActiveId: '',
    customMoveActiveUntil: 0,
    customMoveCooldownEndsAt: new Map(),
    extraAirJumps: 0,
    bonusJumpsUsed: 0,
    minAirVz: 0,
    fallDamageThisTick: 0,
    slowUntil: 0,
    slideCooldownEndsAt: 0,
    flipCooldownEndsAt: 0,
  };
}

function padIdOf(pad: CoreGameplayPad): string | null {
  return pad.id || pad.entityId || null;
}

function jumpPadBoostOf(pad: CoreGameplayPad): number {
  return pad.boost && pad.boost > 0 ? pad.boost : JUMP_PAD_BOOST;
}

/**
 * One Foundry-style platformer tick. Mutates `body` and `scratch` in place.
 *
 * Callers that own a different state container (Colyseus PlayerState, Play
 * Test SimBody) map onto these types and call this. Do not fork the physics
 * here — that is how Play Test drifted from live matches.
 */
function endWallRun(scratch: CoreScratch) {
  scratch.wallRunMs = 0;
  scratch.wallRunSide = 0;
}

function endClimb(scratch: CoreScratch) {
  scratch.climbMs = 0;
  scratch.climbVz = 0;
}

export function stepSim(
  body: CoreBody,
  input: CoreInput,
  dt: number,
  pads: Iterable<CoreGameplayPad>,
  scratch: CoreScratch,
  bounds: CoreBounds,
  physOpts?: CorePhysOpts
): CoreBody {
  const GRAVITY_EFF = physOpts?.gravity ?? GRAVITY;
  const APEX_GRAV_MULT = physOpts?.apexGravMult ?? APEX_GRAVITY_MULT;
  const JUMP_VEL = physOpts?.jumpVelocity ?? JUMP_VELOCITY;
  const DOUBLE_JUMP_VEL = physOpts?.doubleJumpVelocity ?? DOUBLE_JUMP_VELOCITY;
  const JUMP_CUT = physOpts?.jumpCutMult ?? JUMP_CUT_MULTIPLIER;
  const COYOTE_MS = physOpts?.coyoteMs ?? COYOTE_TIME_MS;
  const JUMP_BUFFER = physOpts?.jumpBufferMs ?? JUMP_BUFFER_MS;
  const WALK_SPEED = physOpts?.walkSpeed ?? MAX_GROUND_SPEED;
  const SPRINT_MULT = physOpts?.sprintMult ?? SPRINT_MULTIPLIER;
  const MAX_FALL = physOpts?.maxFallSpeed ?? MAX_FALL_SPEED;
  const CROUCH_MULT = physOpts?.crouchMult ?? CROUCH_SPEED_MULTIPLIER;
  const doubleJumpEnabled = physOpts?.doubleJumpEnabled ?? true;
  const energyCap = physOpts?.maxEnergy ?? MAX_ENERGY;
  if (physOpts?.freeEnergy) {
    // Endurance power-up: every cost below finds a full bar.
    body.energy = energyCap;
    scratch.exhausted = false;
  }
  const nowMs = physOpts?.nowMs ?? Date.now();
  const slowUntil = physOpts?.slowUntil ?? scratch.slowUntil;
  const flyActive = !!physOpts?.flyActive;

  let wishX = input.moveX;
  let wishY = input.moveY;
  const wishMag = Math.hypot(wishX, wishY);
  if (wishMag > 1) {
    wishX /= wishMag;
    wishY /= wishMag;
  }

  // Three gaits: walk (free), run and sprint (cost energy). Out of energy
  // you can only walk until it has recovered.
  const onTheMove = !input.crouch && wishMag > 0.2;
  const sprinting = onTheMove && input.sprint && !scratch.exhausted && body.energy > 0;
  const walking = !sprinting && (!!input.walk || scratch.exhausted);
  const running = onTheMove && !sprinting && !walking && body.energy > 0;
  let maxSpeed = WALK_SPEED;
  if (input.crouch) maxSpeed *= CROUCH_MULT;
  else if (sprinting) maxSpeed *= SPRINT_MULT;
  else if (walking) maxSpeed *= WALK_GAIT_MULTIPLIER;
  if (input.meleeActive) maxSpeed *= MELEE_MOVE_MULT;
  if (sprinting || running) {
    const drain = physOpts?.freeEnergy ? 0 : sprinting ? ENERGY_DRAIN_RATE : ENERGY_RUN_DRAIN_RATE;
    body.energy = Math.max(0, body.energy - drain * dt);
    if (body.energy <= 0) scratch.exhausted = true;
  } else {
    body.energy = Math.min(energyCap, body.energy + ENERGY_REGEN_RATE * dt);
    if (body.energy >= ENERGY_EXHAUSTED_THRESHOLD) scratch.exhausted = false;
  }
  if (slowUntil > nowMs) maxSpeed *= 0.5;

  const wasGroundedLastTick = body.isGrounded;
  let support = findSupportPad(
    body.x,
    body.y,
    body.z,
    pads,
    PLAYER_BODY_RADIUS,
    wasGroundedLastTick ? LAND_STEP_DESCEND : LAND_SNAP_SLOW
  );
  if (!support && wasGroundedLastTick && body.vz >= -0.5) {
    support = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_CLIMB);
  }
  if (!support) {
    const nudged = tryLedgeAssistPads(body.x, body.y, body.z, pads);
    if (nudged) {
      body.x = nudged.x;
      body.y = nudged.y;
      support = findSupportPad(
        body.x,
        body.y,
        body.z,
        pads,
        PLAYER_BODY_RADIUS,
        wasGroundedLastTick ? LAND_STEP_DESCEND : LAND_SNAP_SLOW
      );
      if (!support && wasGroundedLastTick && body.vz >= -0.5) {
        support = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_CLIMB);
      }
    }
  }

  let grounded = !!support && body.vz <= 0.2;
  body.isGrounded = grounded;

  const SLIDE_ENABLED = physOpts?.slideEnabled ?? true;
  const SLIDE_MULT = physOpts?.slideMult ?? 2.2;
  // 1800 was the old default, saved into maps; it slid for 20 metres.
  const slideDurationMs =
    physOpts?.slideDurationMs && physOpts.slideDurationMs !== 1800
      ? physOpts.slideDurationMs
      : SLIDE_DURATION_MS;
  const slideCooldownMs = physOpts?.slideCooldownMs ?? SLIDE_COOLDOWN_MS;
  const crouchKeyEdge = !!input.crouch && !scratch.wasCrouchHeld;
  scratch.wasCrouchHeld = !!input.crouch;
  const slideKeyEdge = !!input.slidePressed && !scratch.wasSlideKeyHeld;
  scratch.wasSlideKeyHeld = !!input.slidePressed;
  const slideTriggered = slideKeyEdge || (crouchKeyEdge && (input.sprint || input.walk === false));
  const holdingSlide = !!(input.slidePressed || input.crouch);
  const slideCancel =
    scratch.slideMs > 0 &&
    (input.jumpPressed ||
      ((input.flipPressed ?? false) && !scratch.wasFlipHeld) ||
      wishMag < 0.15 ||
      scratch.exhausted);
  if (slideCancel) {
    scratch.slideMs = 0;
    scratch.slideHeldMs = 0;
    scratch.slideCooldownMs = slideCooldownMs;
    scratch.slideCooldownEndsAt = nowMs + slideCooldownMs;
  } else if (
    SLIDE_ENABLED &&
    slideTriggered &&
    grounded &&
    wishMag > 0.2 &&
    !scratch.exhausted &&
    scratch.slideMs <= 0 &&
    scratch.slideCooldownMs <= 0 &&
    body.energy >= SLIDE_ENERGY_COST
  ) {
    scratch.slideMs = slideDurationMs;
    scratch.slideHeldMs = 0;
    body.energy = Math.max(0, body.energy - SLIDE_ENERGY_COST);
  }
  if (scratch.slideMs > 0) {
    const left = Math.min(1, scratch.slideMs / (slideDurationMs * 0.7));
    maxSpeed = WALK_SPEED * (1.35 + (SLIDE_MULT - 1.35) * left);
    // Holding the key never extends a slide; letting go early ends it sooner.
    if (holdingSlide) {
      scratch.slideHeldMs += dt * 1000;
    } else {
      if (scratch.slideHeldMs > SLIDE_HOLD_SNAP_AFTER_MS) {
        scratch.slideMs = Math.min(scratch.slideMs, SLIDE_HOLD_COAST_MS);
      }
      scratch.slideHeldMs = 0;
    }
    scratch.slideMs = Math.max(0, scratch.slideMs - dt * 1000);
    if (scratch.slideMs <= 0) {
      scratch.slideCooldownMs = slideCooldownMs;
      scratch.slideCooldownEndsAt = nowMs + slideCooldownMs;
    }
  } else if (scratch.slideCooldownMs > 0) {
    scratch.slideHeldMs = 0;
    scratch.slideCooldownMs = Math.max(0, scratch.slideCooldownMs - dt * 1000);
  }

  const flipEdge = (input.flipPressed ?? false) && !scratch.wasFlipHeld;
  scratch.wasFlipHeld = input.flipPressed ?? false;
  if (
    flipEdge &&
    grounded &&
    !scratch.exhausted &&
    scratch.flipMs <= 0 &&
    scratch.flipCooldownMs <= 0 &&
    body.energy >= FLIP_ENERGY_COST
  ) {
    scratch.flipMs = FLIP_DURATION_MS;
    body.energy = Math.max(0, body.energy - FLIP_ENERGY_COST);
    body.vz = FLIP_VELOCITY;
    body.isGrounded = false;
    grounded = false;
    const facing = input.facingYaw ?? input.cameraYaw ?? 0;
    scratch.velX = -Math.cos(facing) * FLIP_PUSH_SPEED;
    scratch.velY = -Math.sin(facing) * FLIP_PUSH_SPEED;
    scratch.flipLockoutMs = FLIP_DURATION_MS;
  }
  if (scratch.flipMs > 0) {
    scratch.flipMs = Math.max(0, scratch.flipMs - dt * 1000);
    if (scratch.flipMs <= 0) {
      scratch.flipCooldownMs = FLIP_COOLDOWN_MS;
      scratch.flipCooldownEndsAt = nowMs + FLIP_COOLDOWN_MS;
    }
  } else if (scratch.flipCooldownMs > 0) {
    scratch.flipCooldownMs = Math.max(0, scratch.flipCooldownMs - dt * 1000);
  }

  if (physOpts?.customMoves?.length) {
    const heldKeys = new Set(input.customMoveKeysHeld ?? []);
    const busy = nowMs < scratch.customMoveActiveUntil;
    for (const move of physOpts.customMoves) {
      const wasHeld = scratch.customMoveWasHeld.get(move.id) ?? false;
      const isHeld = heldKeys.has(move.id);
      scratch.customMoveWasHeld.set(move.id, isHeld);
      const edge = isHeld && !wasHeld;
      const cooldownUntil = scratch.customMoveCooldownEndsAt.get(move.id) ?? 0;
      const unlocked =
        !edge || !physOpts.canTriggerCustomMove || physOpts.canTriggerCustomMove(move);
      if (
        edge &&
        unlocked &&
        !busy &&
        nowMs >= cooldownUntil &&
        (!move.groundedOnly || grounded) &&
        !scratch.exhausted &&
        body.energy >= move.energyCost
      ) {
        scratch.customMoveActiveId = move.id;
        scratch.customMoveActiveUntil = nowMs + move.durationMs;
        scratch.customMoveCooldownEndsAt.set(move.id, nowMs + move.durationMs + move.cooldownMs);
        body.energy = Math.max(0, body.energy - move.energyCost);
        if (move.vzBoost && grounded) {
          body.vz = move.vzBoost;
          body.isGrounded = false;
          grounded = false;
        }
        break;
      }
    }
    if (nowMs >= scratch.customMoveActiveUntil) scratch.customMoveActiveId = '';
  }

  if (flyActive) {
    body.isGrounded = false;
    body.vz = 0;
    const flyDz = (input.jumpPressed ? 1.4 : input.crouch ? -1.4 : 0) * dt;
    // Ascending flies straight into platform undersides with no check
    // otherwise — clamp so the player's head stops at the ceiling instead
    // of clipping through it. Descending is unaffected (findSupportPad
    // above already catches landing on something).
    body.z =
      flyDz > 0 ? clampAscendingZ(body.x, body.y, body.z, body.z + flyDz, pads) : body.z + flyDz;
    scratch.coyoteMs = 0;
    scratch.jumpCount = 0;
    scratch.jumpBufferMs = 0;
  } else if (grounded && support) {
    glueToSupport(body, support.topZ, dt, !wasGroundedLastTick);
    scratch.coyoteMs = COYOTE_MS;
    scratch.jumpCount = 0;
    scratch.bonusJumpsUsed = 0;
  } else {
    if (scratch.jumpCount === 0 && scratch.coyoteMs <= 0) {
      scratch.jumpCount = 1;
    }
    scratch.coyoteMs = Math.max(0, scratch.coyoteMs - dt * 1000);
  }

  if (grounded && support?.pad.kind === 'jumpPad') {
    body.vz = jumpPadBoostOf(support.pad);
    body.isGrounded = false;
    grounded = false;
    scratch.coyoteMs = 0;
    scratch.jumpBufferMs = 0;
    scratch.jumpCount = 1;
  }

  const jumpEdge = input.jumpPressed && !scratch.wasJumpHeld;
  // Wall run: with a wall at your side, hold forward plus that side key and
  // press jump. Let go of either key and you drop; press jump again to kick
  // off the wall; or it ends when the energy does.
  const yawNow = input.cameraYaw ?? 0;
  const keyForward = wishX * Math.cos(yawNow) + wishY * Math.sin(yawNow);
  const keyStrafe = wishX * Math.sin(yawNow) - wishY * Math.cos(yawNow);
  // Is the held side key pointing into the wall that is touching?
  const sideIntoWall = (nx: number, ny: number) =>
    Math.abs(keyStrafe) > 0.3 &&
    Math.sign(keyStrafe) * (Math.sin(yawNow) * -nx + -Math.cos(yawNow) * -ny) > 0.45;
  const wallRunHeld = (nx: number, ny: number) => keyForward > 0.3 && sideIntoWall(nx, ny);
  const wallRunKick = scratch.wallRunMs > 0 && jumpEdge;
  const wallRunStart =
    jumpEdge &&
    scratch.wallRunMs <= 0 &&
    (physOpts?.wallJumpEnabled ?? WALL_JUMP_ENABLED_DEFAULT) &&
    !physOpts?.flyActive &&
    !scratch.wallRunUsed &&
    (scratch.touchingWallX !== 0 || scratch.touchingWallY !== 0) &&
    wallRunHeld(scratch.touchingWallX, scratch.touchingWallY) &&
    scratch.flipMs <= 0 &&
    scratch.wallJumpLockoutMs <= 0 &&
    !scratch.exhausted &&
    body.energy >= JUMP_ENERGY_COST;
  if (wallRunStart) scratch.jumpBufferMs = 0;

  // Walls in front. Sprint into one you can get up and you climb it; facing
  // one that is too tall, a jump kicks off it; any other jump from a wall
  // pushes away from it.
  const wallsOn = physOpts?.wallJumpEnabled ?? WALL_JUMP_ENABLED_DEFAULT;
  const touchingNow = scratch.touchingWallX !== 0 || scratch.touchingWallY !== 0;
  const facingWall =
    touchingNow &&
    keyForward > 0.4 &&
    Math.cos(yawNow) * -scratch.touchingWallX + Math.sin(yawNow) * -scratch.touchingWallY > 0.65;
  const wallHeight = scratch.touchingWallTopZ - body.z;
  const wallMovesFree =
    wallsOn &&
    !flyActive &&
    scratch.flipMs <= 0 &&
    scratch.wallJumpLockoutMs <= 0 &&
    scratch.wallRunMs <= 0;
  const energyOk = !scratch.exhausted && body.energy >= JUMP_ENERGY_COST;
  const climbKick = jumpEdge && scratch.climbMs > 0 && energyOk;
  const climbStart =
    wallMovesFree &&
    scratch.climbMs <= 0 &&
    // Sprinting into it, or jumping at it (on the ground or from the air).
    (sprinting || jumpEdge || !grounded) &&
    facingWall &&
    wallHeight >= (grounded ? CLIMB_MIN_HEIGHT : 0.3) &&
    wallHeight <= CLIMB_MAX_HEIGHT &&
    body.energy >= CLIMB_ENERGY_COST;
  const wallKickStart =
    jumpEdge &&
    wallMovesFree &&
    scratch.climbMs <= 0 &&
    facingWall &&
    wallHeight > CLIMB_MAX_HEIGHT &&
    energyOk &&
    !wallRunStart;
  // Jumping off the wall in mid-climb; a wall run's kick-off plays the same take.
  const wallJumpNow = climbKick;
  if (wallKickStart || wallJumpNow || climbStart) scratch.jumpBufferMs = 0;
  const jumpReleased = !input.jumpPressed && scratch.wasJumpHeld;
  if (jumpReleased && body.vz > 0 && scratch.jumpCount === 1) {
    body.vz *= JUMP_CUT;
    scratch.coyoteMs = 0;
  }
  scratch.wasJumpHeld = input.jumpPressed;

  const wallJumpEnabled = physOpts?.wallJumpEnabled ?? WALL_JUMP_ENABLED_DEFAULT;
  const wallJumpHorizVel = physOpts?.wallJumpHorizVel ?? WALL_JUMP_HORIZ_VEL;
  const wallJumpVertVel = physOpts?.wallJumpVertVel ?? WALL_JUMP_VERT_VEL;
  const wallSlideGravMult = physOpts?.wallSlideGravMult ?? WALL_SLIDE_GRAV_MULT;
  const wasTouchingWall = scratch.touchingWallX !== 0 || scratch.touchingWallY !== 0;
  if (grounded) scratch.wallRunUsed = false;

  if (jumpEdge && !wallRunStart && !wallRunKick && !wallKickStart && !wallJumpNow && !climbStart) {
    if (scratch.jumpCount === 0 || scratch.jumpCount === 2) {
      if (
        !grounded &&
        scratch.jumpCount === 2 &&
        scratch.bonusJumpsUsed < (physOpts?.bonusAirJumps || 0) &&
        body.energy >= JUMP_ENERGY_COST * 0.2
      ) {
        scratch.bonusJumpsUsed += 1;
        body.vz = DOUBLE_JUMP_VEL;
        body.isGrounded = false;
        scratch.coyoteMs = 0;
        body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
      } else if (!grounded && (scratch.extraAirJumps || 0) > 0 && body.energy >= JUMP_ENERGY_COST * 0.2) {
        scratch.extraAirJumps -= 1;
        body.vz = DOUBLE_JUMP_VEL;
        body.isGrounded = false;
        grounded = false;
        scratch.coyoteMs = 0;
        scratch.jumpCount = 2;
        body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
      } else {
        scratch.jumpBufferMs = JUMP_BUFFER;
      }
    } else if (scratch.jumpCount === 1 && doubleJumpEnabled && body.energy >= JUMP_ENERGY_COST * 0.2) {
      body.vz = DOUBLE_JUMP_VEL;
      body.isGrounded = false;
      grounded = false;
      scratch.coyoteMs = 0;
      scratch.jumpCount = 2;
      body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
    }
  } else if (!jumpEdge) {
    scratch.jumpBufferMs = Math.max(0, scratch.jumpBufferMs - dt * 1000);
  }
  scratch.wallJumpLockoutMs = Math.max(0, scratch.wallJumpLockoutMs - dt * 1000);

  if (scratch.coyoteMs > 0 && scratch.jumpBufferMs > 0 && body.energy >= JUMP_ENERGY_COST * 0.2) {
    body.vz = JUMP_VEL;
    body.isGrounded = false;
    grounded = false;
    scratch.coyoteMs = 0;
    scratch.jumpBufferMs = 0;
    scratch.jumpCount = Math.max(1, scratch.jumpCount + 1);
    body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
  }

  const onIce = grounded && support?.pad.kind === 'ice';
  const onSand = grounded && support?.pad.kind === 'sand';
  const onWater = grounded && support?.pad.kind === 'water';
  if (onSand) maxSpeed *= 0.62;
  if (onWater) maxSpeed *= 0.55;
  if (onIce) {
    scratch.velX += wishX * maxSpeed * 2.5 * dt;
    scratch.velY += wishY * maxSpeed * 2.5 * dt;
    const ns = Math.hypot(scratch.velX, scratch.velY);
    const cap = maxSpeed * 1.35;
    if (ns > cap && ns > 0) {
      scratch.velX *= cap / ns;
      scratch.velY *= cap / ns;
    }
    const speed = Math.hypot(scratch.velX, scratch.velY);
    if (wishMag < 0.05 && speed > 0.01) {
      const drop = Math.min(speed, 4 * dt);
      scratch.velX *= (speed - drop) / speed;
      scratch.velY *= (speed - drop) / speed;
    }
  } else if (scratch.wallJumpLockoutMs <= 0 && scratch.flipLockoutMs <= 0) {
    scratch.velX = wishX * maxSpeed;
    scratch.velY = wishY * maxSpeed;
  }
  scratch.flipLockoutMs = Math.max(0, scratch.flipLockoutMs - dt * 1000);

  if (onWater && (support?.pad.height ?? 0) > 0.8 && body.vz < 0) {
    body.vz *= 0.85;
  }

  if (grounded && support?.pad.kind === 'conveyor' && (support.pad.conveyorSpeed ?? 0) > 0) {
    const spd = support.pad.conveyorSpeed ?? 4;
    scratch.velX += (support.pad.conveyorDirX ?? 1) * spd;
    scratch.velY += (support.pad.conveyorDirY ?? 0) * spd;
  }

  if (wallKickStart) {
    const nx = scratch.touchingWallX;
    const ny = scratch.touchingWallY;
    body.vz = WALL_KICK_VERT;
    scratch.velX = nx * WALL_KICK_HORIZ;
    scratch.velY = ny * WALL_KICK_HORIZ;
    scratch.wallJumpLockoutMs = WALL_KICK_LOCKOUT_MS;
    scratch.jumpCount = 2;
    scratch.coyoteMs = 0;
    body.isGrounded = false;
    grounded = false;
    body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
    scratch.wallAction = WALL_ACTION_KICK;
    scratch.wallActionMs = WALL_KICK_MS;
  } else if (wallJumpNow) {
    const nx = scratch.climbNormalX;
    const ny = scratch.climbNormalY;
    endClimb(scratch);
    body.vz = wallJumpVertVel;
    scratch.velX = nx * wallJumpHorizVel;
    scratch.velY = ny * wallJumpHorizVel;
    scratch.wallJumpLockoutMs = WALL_JUMP_LOCKOUT_MS;
    scratch.jumpCount = 1;
    scratch.coyoteMs = 0;
    body.isGrounded = false;
    grounded = false;
    body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
    scratch.wallAction = WALL_ACTION_JUMP;
    scratch.wallActionMs = WALL_JUMP_ANIM_MS;
  } else if (scratch.climbMs > 0) {
    const nx = scratch.climbNormalX;
    const ny = scratch.climbNormalY;
    scratch.climbMs = Math.max(0, scratch.climbMs - dt * 1000);
    const letGo = keyForward < 0.1 || flyActive || scratch.flipMs > 0 || !touchingNow;
    if (letGo) {
      // Let go of forward (or lose the wall) and you drop.
      endClimb(scratch);
      scratch.wallAction = 0;
      scratch.wallActionMs = 0;
    } else if (body.z >= scratch.climbTopZ - 0.08 || scratch.climbMs <= 0) {
      // Over the top: step onto it and carry on.
      endClimb(scratch);
      body.z = Math.max(body.z, scratch.climbTopZ) + 0.02;
      body.x -= nx * (PLAYER_BODY_RADIUS + 0.45);
      body.y -= ny * (PLAYER_BODY_RADIUS + 0.45);
      body.vz = 0;
      scratch.velX = -nx * 2.5;
      scratch.velY = -ny * 2.5;
      scratch.wallJumpLockoutMs = 160;
      scratch.jumpCount = 0;
    } else {
      // Pressed into the wall, rising at a steady pace.
      scratch.velX = -nx * 0.8;
      scratch.velY = -ny * 0.8;
      body.isGrounded = false;
      grounded = false;
    }
  } else if (climbStart) {
    const rise = (CLIMB_MS * CLIMB_RISE_SHARE) / 1000;
    scratch.climbMs = CLIMB_MS * CLIMB_RISE_SHARE;
    scratch.climbTopZ = scratch.touchingWallTopZ;
    scratch.climbNormalX = scratch.touchingWallX;
    scratch.climbNormalY = scratch.touchingWallY;
    scratch.climbVz = (scratch.touchingWallTopZ + 0.05 - body.z) / rise;
    scratch.coyoteMs = 0;
    scratch.jumpCount = 2;
    body.isGrounded = false;
    grounded = false;
    body.energy = Math.max(0, body.energy - CLIMB_ENERGY_COST);
    scratch.wallAction = WALL_ACTION_CLIMB;
    scratch.wallActionMs = CLIMB_MS;
  }

  if (scratch.wallRunMs > 0) {
    const nx = scratch.wallRunNormalX;
    const ny = scratch.wallRunNormalY;
    const tx = -ny * scratch.wallRunDir;
    const ty = nx * scratch.wallRunDir;
    scratch.wallRunMs = Math.max(0, scratch.wallRunMs - dt * 1000);
    const lost = body.isGrounded || flyActive || !wasTouchingWall || scratch.flipMs > 0;
    body.energy = Math.max(0, body.energy - ENERGY_DRAIN_RATE * 0.5 * dt);
    if (body.energy <= 0) scratch.exhausted = true;
    if (wallRunKick && !lost) {
      body.vz = wallJumpVertVel;
      scratch.velX = nx * wallJumpHorizVel + tx * WALL_RUN_SPEED * 0.5;
      scratch.velY = ny * wallJumpHorizVel + ty * WALL_RUN_SPEED * 0.5;
      scratch.wallJumpLockoutMs = WALL_JUMP_LOCKOUT_MS;
      // The leap is the end of the run, not a fresh set of jumps.
      scratch.jumpCount = 2;
      scratch.wallAction = WALL_ACTION_JUMP;
      scratch.wallActionMs = WALL_JUMP_ANIM_MS;
      endWallRun(scratch);
    } else if (lost || scratch.wallRunMs <= 0 || body.energy <= 0 || !wallRunHeld(nx, ny)) {
      endWallRun(scratch);
    } else {
      // A little push into the wall keeps the contact alive.
      scratch.velX = tx * WALL_RUN_SPEED - nx * 1.5;
      scratch.velY = ty * WALL_RUN_SPEED - ny * 1.5;
    }
  } else if (wallRunStart) {
    const nx = scratch.touchingWallX;
    const ny = scratch.touchingWallY;
    // Which way along the wall "forward" points.
    const along = Math.cos(yawNow) * -ny + Math.sin(yawNow) * nx;
    // Facing straight at the wall is a climb, not a run.
    if (Math.abs(along) > 0.3) {
      scratch.wallRunMs = WALL_RUN_MAX_MS;
      scratch.wallRunNormalX = nx;
      scratch.wallRunNormalY = ny;
      scratch.wallRunDir = Math.sign(along);
      // Running along t with the wall at -n: its side is the sign of n × t.
      scratch.wallRunSide = scratch.wallRunDir > 0 ? -1 : 1;
      body.vz = WALL_RUN_LIFT;
      body.isGrounded = false;
      grounded = false;
      scratch.coyoteMs = 0;
      // A run is not a jump: no cut on release, no double jump from it.
      scratch.jumpCount = 2;
      scratch.wallRunUsed = true;
      body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
    }
  }

  body.x = clampCore(body.x + scratch.velX * dt, bounds.minX + PLAYER_BODY_RADIUS, bounds.maxX - PLAYER_BODY_RADIUS);
  body.y = clampCore(body.y + scratch.velY * dt, bounds.minY + PLAYER_BODY_RADIUS, bounds.maxY - PLAYER_BODY_RADIUS);
  const beforePushX = body.x;
  const beforePushY = body.y;
  const pushed = resolveSolidPads(body, pads, PLAYER_BODY_RADIUS, PLAYER_HEIGHT, body.isGrounded);
  body.z = pushed.z;
  body.x = clampCore(pushed.x, bounds.minX + PLAYER_BODY_RADIUS, bounds.maxX - PLAYER_BODY_RADIUS);
  body.y = clampCore(pushed.y, bounds.minY + PLAYER_BODY_RADIUS, bounds.maxY - PLAYER_BODY_RADIUS);
  if (Math.abs(body.x - beforePushX) > 1e-5) scratch.velX = 0;
  if (Math.abs(body.y - beforePushY) > 1e-5) scratch.velY = 0;
  // Feel for a wall slightly beyond the body, above knee height, so running
  // alongside one counts without having to push into it.
  const near = resolveSolidPads(
    { x: body.x, y: body.y, z: body.z + 0.6 },
    pads,
    PLAYER_BODY_RADIUS + WALL_RUN_REACH,
    PLAYER_HEIGHT - 0.6
  );
  scratch.touchingWallX = near.touchingWall ? near.wallNormalX : 0;
  scratch.touchingWallY = near.touchingWall ? near.wallNormalY : 0;
  scratch.touchingWallTopZ = near.touchingWall ? near.wallTopZ : 0;

  if (body.isGrounded) {
    let post = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_DESCEND);
    if (!post) {
      post = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_CLIMB);
    }
    if (post) {
      support = post;
      glueToSupport(body, post.topZ, dt, false);
      body.isGrounded = true;
      scratch.coyoteMs = COYOTE_MS;
      scratch.jumpCount = 0;
    } else {
      body.isGrounded = false;
    }
  }

  if (!body.isGrounded) {
    const slidingOnWall =
      wallJumpEnabled && pushed.touchingWall && body.vz <= 0 && scratch.wallJumpLockoutMs <= 0;
    const atApex = Math.abs(body.vz) <= Math.max(APEX_VZ_THRESHOLD, 1.5);
    const gravityThisTick = scratch.wallRunMs > 0
      ? GRAVITY_EFF * WALL_RUN_GRAV_MULT
      : slidingOnWall
      ? GRAVITY_EFF * wallSlideGravMult
      : atApex
        ? GRAVITY_EFF * APEX_GRAV_MULT
        : GRAVITY_EFF;
    body.vz = Math.max(-MAX_FALL, body.vz - gravityThisTick * dt);
    // Running a wall holds your height; only a slow sink.
    if (scratch.wallRunMs > 0) body.vz = Math.max(body.vz, -0.3);
    // Climbing rises at a steady pace whatever gravity says.
    if (scratch.climbMs > 0) body.vz = scratch.climbVz;
    body.z += body.vz * dt;

    const baseSnap = body.vz < -4 ? LAND_SNAP_FAST : LAND_SNAP_SLOW;
    const softSnap = body.vz > -2 ? Math.max(baseSnap, LAND_STEP_CLIMB) : baseSnap;
    let land = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, softSnap);
    if (!land && body.vz >= -0.5) {
      land = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_CLIMB);
    }
    if (!land) {
      const nudged = tryLedgeAssistPads(body.x, body.y, body.z, pads);
      if (nudged) {
        body.x = nudged.x;
        body.y = nudged.y;
        land = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, softSnap);
        if (!land && body.vz >= -0.5) {
          land = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_CLIMB);
        }
      }
    }
    if (land && body.vz <= 0 && body.z <= land.topZ + 0.15) {
      body.z = land.topZ;
      if (land.pad.kind === 'jumpPad') {
        body.vz = jumpPadBoostOf(land.pad);
        body.isGrounded = false;
        scratch.coyoteMs = 0;
        scratch.jumpCount = 1;
      } else {
        body.vz = 0;
        body.isGrounded = true;
        scratch.coyoteMs = COYOTE_MS;
        scratch.jumpCount = 0;
        if (scratch.jumpBufferMs > 0 && body.energy >= JUMP_ENERGY_COST * 0.2) {
          body.vz = JUMP_VEL;
          body.isGrounded = false;
          scratch.coyoteMs = 0;
          scratch.jumpBufferMs = 0;
          scratch.jumpCount = 1;
          body.energy = Math.max(0, body.energy - JUMP_ENERGY_COST);
        }
      }
    }
  }

  if (physOpts?.voidZ !== undefined && body.z < physOpts.voidZ) {
    body.vz = 0;
  }

  if (body.isGrounded) {
    const under = findSupportPad(body.x, body.y, body.z, pads, PLAYER_BODY_RADIUS, LAND_STEP_DESCEND);
    scratch.supportPadId = under ? padIdOf(under.pad) : null;
  } else {
    scratch.supportPadId = null;
  }

  // The wall-move pose runs its course; a kick or jump ends on touchdown.
  if (scratch.wallActionMs > 0) {
    scratch.wallActionMs = Math.max(0, scratch.wallActionMs - dt * 1000);
    if (
      scratch.wallActionMs <= 0 ||
      (body.isGrounded && scratch.wallAction !== WALL_ACTION_CLIMB && scratch.wallActionMs < WALL_KICK_MS - 200)
    ) {
      scratch.wallAction = 0;
      scratch.wallActionMs = 0;
    }
  }

  scratch.fallDamageThisTick = 0;
  if (!body.isGrounded) {
    scratch.minAirVz = wasGroundedLastTick ? body.vz : Math.min(scratch.minAirVz, body.vz);
  } else if (!wasGroundedLastTick) {
    if (scratch.minAirVz < -FALL_DAMAGE_SPEED) {
      const excess = -scratch.minAirVz - FALL_DAMAGE_SPEED;
      const red = Math.min(1, Math.max(0, physOpts?.fallDamageReduction || 0));
      scratch.fallDamageThisTick = excess * FALL_DAMAGE_PER_MS * (1 - red);
    }
    scratch.minAirVz = 0;
  }

  return body;
}
