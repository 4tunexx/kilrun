/**
 * Single source of truth for Foundry-style platformer tunables.
 * Imported by Colyseus (`server/src/sim/constants.ts`) and Play Test
 * (`src/lib/platformer-sim.ts`) so client/server feel cannot drift.
 */

export const TICK_RATE_HZ = 30;
export const TICK_DT_MS = 1000 / TICK_RATE_HZ;

/** Combat / trigger radius: hit detection, zones, hazards. */
export const PLAYER_RADIUS = 0.35;
/**
 * Radius that collides with the world (walls, floors, ledges). Fitted to the
 * visible avatar (head and feet reach ~0.22 from centre at 1.75 m tall) so the
 * body stops at the mesh instead of a hand's width short of it.
 */
export const PLAYER_BODY_RADIUS = 0.25;
/**
 * Outward growth of solid colliders, only so abutting pieces overlap instead of
 * leaving a float-precision seam. Anything visible here reads as an invisible wall.
 */
export const COLLISION_SEAM_SKIN = 0.005;
/** Match visual avatar height (~1.8) with a slightly shorter collision capsule. */
export const PLAYER_HEIGHT = 1.7;

/** Running speed (Run key held). Walking and sprinting scale from it. */
export const MAX_GROUND_SPEED = 5;
/** No Run key: walk. */
export const WALK_GAIT_MULTIPLIER = 0.6;
export const SPRINT_MULTIPLIER = 1.35;
export const GROUND_ACCEL = 80;
export const GROUND_FRICTION = 24;
export const AIR_ACCEL = 80;
export const AIR_CONTROL = 1;
export const MAX_AIR_SPEED_MULT = 1;
export const CROUCH_SPEED_MULTIPLIER = 0.275;

export const GRAVITY = 20;
export const APEX_GRAVITY_MULT = 1;
export const APEX_VZ_THRESHOLD = 0;
export const JUMP_VELOCITY = 10;
export const DOUBLE_JUMP_MOD = 1.25;
export const DOUBLE_JUMP_VELOCITY = JUMP_VELOCITY / DOUBLE_JUMP_MOD;
export const JUMP_CUT_MULTIPLIER = 0.5;
export const COYOTE_TIME_MS = 1000 / 6;
export const JUMP_BUFFER_MS = 200;
export const MAX_FALL_SPEED = 40;
export const LAND_SNAP_SLOW = 0.4;
export const LAND_SNAP_FAST = 0.7;
/** Soft vertical glue while grounded (m/s) — stepped ramps stay smooth. */
export const GROUND_FOLLOW_SPEED = 7;
export const LAND_STEP_CLIMB = 0.5;
export const LAND_STEP_DESCEND = 0.9;
// Forgives a tiny accidental overshoot off a platform edge without
// blocking deliberate walking/jumping off. 0.55 (half a meter) made edges
// nearly impossible to step off intentionally — you had to push way past
// the visible mesh before the game admitted you were falling.
export const LEDGE_ASSIST = 0.12;
export const COLLISION_SKIN = 0.02;
export const VOID_Z = -4;

export const WALL_JUMP_ENABLED_DEFAULT = true;
export const WALL_JUMP_HORIZ_VEL = 5;
export const WALL_JUMP_VERT_VEL = 9;
export const WALL_SLIDE_GRAV_MULT = 0.35;
export const WALL_JUMP_LOCKOUT_MS = 180;
export const WALL_JUMP_SAME_WALL_COOLDOWN_MS = 300;

/**
 * Trusts an explicit `wallJumpEnabled` from the map's combat settings, and
 * only falls back to the current default when the field was never set at
 * all (documents saved before this setting existed).
 *
 * This used to try to guess "old map with a stale default" apart from "a
 * real opt-out" by checking whether the wall-jump tuning sliders had been
 * touched. That guess was backwards for the normal case: unchecking the
 * "Enable wall jump" toggle without also touching the sliders — the usual
 * way anyone turns it off — left `tuned` false, so the guess silently
 * re-enabled wall-jump on every map that explicitly disabled it. Trusting
 * the explicit value is the only option that never overrides a real,
 * deliberate opt-out. Maps saved between 2026-07-26 and 2026-08-22 (while
 * the shipped default was `false`) may still carry a stale
 * `wallJumpEnabled: false` from that old default rather than a deliberate
 * choice; re-saving such a map with the toggle set as desired clears it.
 */
export function resolveWallJumpEnabled(cs?: {
  wallJumpEnabled?: unknown;
} | null): boolean {
  if (!cs || cs.wallJumpEnabled === undefined || cs.wallJumpEnabled === null) {
    return WALL_JUMP_ENABLED_DEFAULT;
  }
  return cs.wallJumpEnabled === true;
}

export const MAX_ENERGY = 100;
/** Energy per second while sprinting. */
export const ENERGY_DRAIN_RATE = 28;
/** Energy per second while running. Walking and standing regenerate. */
export const ENERGY_RUN_DRAIN_RATE = 6;
export const ENERGY_REGEN_RATE = 18;
export const ENERGY_EXHAUSTED_THRESHOLD = 50;
export const JUMP_ENERGY_COST = 4;
/** Flat cost taken once when a slide successfully starts (on top of the
 * ongoing sprint drain already running while sliding). */
export const SLIDE_ENERGY_COST = 12;
/** Tap-slide coast time. Holding slide/crouch keeps the slide going until
 * jump, flip, stop, or stamina dump cancels it. */
export const SLIDE_DURATION_MS = 900;
export const SLIDE_COOLDOWN_MS = 800;
/** After a real hold, coast this long on release so the clip can blend out. */
export const SLIDE_HOLD_COAST_MS = 420;
/** Holds shorter than this are treated as taps (full duration, no coast snap). */
export const SLIDE_HOLD_SNAP_AFTER_MS = 180;
/** A safety cap; energy ends a run long before this. */
export const WALL_RUN_MAX_MS = 60000;
export const WALL_RUN_SPEED = 7.5;
export const WALL_RUN_LIFT = 4.2;
export const WALL_RUN_GRAV_MULT = 0.2;
/** How close beside a wall counts as being on it. */
export const WALL_RUN_REACH = 0.3;
/** A jump has to slow to this rising speed before it can turn into a wall run. */
export const WALL_RUN_START_VZ = 6;
/** Sprint into a wall this tall (above where you stand) and you climb it. */
export const CLIMB_MIN_HEIGHT = 0.55;
export const CLIMB_MAX_HEIGHT = 2.0;
/** The climb take plays this long: the pull up, then the step over the top. */
export const CLIMB_MS = 1000;
/** Share of that spent rising; the rest is the step onto the top. */
export const CLIMB_RISE_SHARE = 0.8;
export const CLIMB_ENERGY_COST = 8;
/** Facing a wall too tall to climb and jumping: kick off it and flip away. */
export const WALL_KICK_MS = 1100;
export const WALL_KICK_HORIZ = 6.5;
export const WALL_KICK_VERT = 10;
export const WALL_KICK_LOCKOUT_MS = 320;
/** How long the jump-from-wall take plays. */
export const WALL_JUMP_ANIM_MS = 850;
/** The cast pose when a shop power-up is activated. */
export const POWERUP_ANIM_MS = 1500;
/** What the body is doing on a wall, for the animation. */
export const WALL_ACTION_NONE = 0;
export const WALL_ACTION_CLIMB = 1;
export const WALL_ACTION_KICK = 2;
export const WALL_ACTION_JUMP = 3;
export const FLIP_ENERGY_COST = 20;
export const FLIP_DURATION_MS = 700;
export const FLIP_COOLDOWN_MS = 1500;
/** Small vertical hop so a grounded flip reads as an actual jump-flip, not a
 * feet-planted animation. ~55% of a normal jump. */
export const FLIP_VELOCITY = JUMP_VELOCITY * 0.55;
/** Horizontal kick-back distance (meters) — "jump back ~3x body length". */
export const FLIP_PUSH_DISTANCE = PLAYER_HEIGHT * 3;
/** Horizontal speed (m/s) that covers FLIP_PUSH_DISTANCE over the flip's
 * airborne duration — held via a short lockout so wish-input doesn't
 * immediately cancel it (same pattern as wall jump). */
export const FLIP_PUSH_SPEED = FLIP_PUSH_DISTANCE / (FLIP_DURATION_MS / 1000);

export const JUMP_PAD_BOOST = 14;

/** Fall faster than this (m/s, downward) starts dealing landing damage. */
export const FALL_DAMAGE_SPEED = 14;
/** HP per (m/s) beyond FALL_DAMAGE_SPEED. */
export const FALL_DAMAGE_PER_MS = 8;

export const HITSCAN_RANGE = 14;
export const HITSCAN_DAMAGE = 25;
export const SHOOT_COOLDOWN_MS = 350;
export const MELEE_MOVE_MULT = 0.5;
export const MELEE_DURATION_MS = 500;
