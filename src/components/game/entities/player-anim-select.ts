/**
 * Pure animation selection for the player avatar: given what the body is doing,
 * which slot drives the whole skeleton and which one overrides the arms/torso.
 * Shared by the live match and Play Test (see player-anim-controller.ts).
 */
import type { PlayerAnimSlot } from '../editor/map-document';
import type { WeaponStance } from '@shared/weapon-stance';

export type AttackAnim = 'attack' | 'punch' | 'punch_left' | 'punch_right' | 'punch_heavy';

export interface AnimSelectInput {
  alive: boolean;
  stance: WeaponStance;
  moving: boolean;
  /** Ground speed in m/s. */
  speed: number;
  /** Travel direction relative to the body: +1 ahead / -1 backwards. */
  fwd: number;
  /** +1 to the body's right / -1 to its left. */
  right: number;
  sprint: boolean;
  grounded: boolean;
  /** How long the body has been airborne, ms. */
  airMs: number;
  crouch: boolean;
  sliding: boolean;
  flipping: boolean;
  aiming: boolean;
  /** Body held towards the camera (aiming or shooting), so sideways travel strafes. */
  facingLocked?: boolean;
  /** Running on a wall: +1 it is on the right, -1 on the left. */
  wallRun?: number;
  /** Wall move: 1 climbing, 2 flip kick, 3 jump from the wall. */
  wallAction?: number;
  /** A power-up cast is in progress. */
  powerupCast?: boolean;
  /** Timed one-shots currently in progress. */
  attacking: AttackAnim | null;
  /** Bare hands winding up a heavy punch. */
  charging?: boolean;
  reloading: boolean;
  equipping: boolean;
  landing: 'soft' | 'heavy' | 'fly' | 'grapple' | null;
  crouchTransition: 'enter' | 'exit' | 'sprint' | null;
  /** Shockwave Slam: 'leap' from take-off to touchdown, 'impact' just after. */
  slam?: 'leap' | 'impact' | null;
  /** Fly power active: take-off pose held while airborne. */
  flying?: boolean;
  /** Grapple Hook pulling, or swinging until touchdown. */
  grappling?: boolean;
  /** Looking the weapon over (F). */
  inspecting?: boolean;
  /** Just let go of the move keys while walking, running or sprinting. */
  stopping?: boolean;
}

export interface AnimLayer {
  slot: PlayerAnimSlot;
  loop: boolean;
  /** Match playback to ground speed (locomotion takes only). */
  paced?: boolean;
  /** Play backwards (backpedal on a forward take). */
  reverse?: boolean;
  /** Stretch the take to fill the running one-shot's duration. */
  fit?: 'attack' | 'reload' | 'flip' | 'crouch' | 'wall' | 'powerup';
}

export interface AnimSelection {
  base: AnimLayer;
  upper: AnimLayer | null;
}

/** Ground speed where the legs change from walking to running. */
export const RUN_ANIM_MIN_SPEED = 4;
/** Airtime after which a jump turns into a fall pose. */
export const FALL_POSE_AFTER_MS = 650;

type Has = (slot: PlayerAnimSlot) => boolean;

/** The stance only takes effect when this avatar actually has its idle take. */
export function effectiveStance(stance: WeaponStance, has: Has): WeaponStance {
  if (stance === 'unarmed') return 'unarmed';
  return has(`${stance}_idle`) ? stance : 'unarmed';
}

/** Long guns use their own reload take when the avatar has one. */
export function reloadSlot(stance: WeaponStance, has: Has): PlayerAnimSlot {
  return stance === 'rifle' && has('rifle_reload') ? 'rifle_reload' : 'reload';
}

export function selectPlayerAnim(input: AnimSelectInput, has: Has): AnimSelection {
  const stance = effectiveStance(input.stance, has);
  const armed = stance !== 'unarmed';
  const first = (...slots: PlayerAnimSlot[]): PlayerAnimSlot => slots.find(has) ?? 'idle';
  const full = (base: AnimLayer): AnimSelection => ({ base, upper: null });

  if (!input.alive) return full({ slot: first('die'), loop: false });
  if (input.flipping && has('flip')) return full({ slot: 'flip', loop: false, fit: 'flip' });
  if (input.wallAction) {
    const slot: PlayerAnimSlot =
      input.wallAction === 1 ? 'wall_climb' : input.wallAction === 2 ? 'wall_kick' : 'wall_jump';
    if (has(slot)) return full({ slot, loop: false, fit: 'wall' });
  }
  if (input.wallRun && !input.grounded) {
    const side: PlayerAnimSlot = input.wallRun < 0 ? 'wall_run_left' : 'wall_run_right';
    if (has(side)) return full({ slot: side, loop: true });
  }

  // Flying lays the whole body flat: a held-weapon upper layer would stand the torso back up
  // while the legs stay folded behind, so these power poses own every bone.
  if (input.flying && has('fly')) return full({ slot: 'fly', loop: false });
  if (input.grappling && !input.grounded && has('grapple')) return full({ slot: 'grapple', loop: false });

  const standing = input.grounded && !input.moving && !input.crouch && !input.sliding;
  // Casting a power-up: the whole body standing still, the arms alone on the move.
  if (input.powerupCast && has('powerup')) {
    if (standing) return full({ slot: 'powerup', loop: false, fit: 'powerup' });
    return { base: selectBase(input, stance, has, first), upper: { slot: 'powerup', loop: false, fit: 'powerup' } };
  }
  // Inspecting: the whole body, only while standing still.
  if (input.inspecting && standing && has('inspect')) return full({ slot: 'inspect', loop: false });
  const meleeSwing = stance === 'melee' && has('melee_attack');

  // Bare-handed swings (guns recoil procedurally instead). Standing still
  // they take the whole body; on the move only the arms, so the legs go on.
  let swing: PlayerAnimSlot | null = null;
  if (input.attacking && !armed) {
    const slot =
      input.attacking === 'attack' ? first('attack', 'punch') : first(input.attacking, 'punch', 'attack');
    if (slot !== 'idle') {
      if (standing) return full({ slot, loop: false, fit: 'attack' });
      swing = slot;
    }
  }
  if (input.attacking && meleeSwing && standing) {
    return full({ slot: 'melee_attack', loop: false, fit: 'attack' });
  }

  const base = selectBase(input, stance, has, first);
  if (!armed) {
    const upper: AnimLayer | null = swing
      ? { slot: swing, loop: false, fit: 'attack' }
      : input.charging && has('punch_heavy')
        ? { slot: 'punch_heavy', loop: false }
        : input.equipping && has('equip')
        ? { slot: 'equip', loop: false }
        : input.aiming && has('aim')
          ? { slot: 'aim', loop: true }
          : null;
    return { base, upper };
  }
  // Whole-body clips (a heavy landing, the slam leap, a power touchdown) must not have the
  // held weapon's arm layer stand the torso back up over them.
  if (['heavy_land', 'jump_attack', 'fly_land', 'grapple_land'].includes(base.slot)) return full(base);

  let upper: AnimLayer | null;
  const onFoot = input.moving && input.grounded && !input.crouch;
  if (input.reloading && stance !== 'melee' && has(reloadSlot(stance, has))) {
    upper = { slot: reloadSlot(stance, has), loop: false, fit: 'reload' };
  } else if (input.attacking && meleeSwing) {
    upper = { slot: 'melee_attack', loop: false, fit: 'attack' };
  } else if (input.equipping && has('equip')) {
    upper = { slot: 'equip', loop: false };
  } else if (input.aiming && stance !== 'melee' && has(`${stance}_aim`)) {
    upper = { slot: `${stance}_aim`, loop: true };
  } else if (input.aiming && has('aim')) {
    upper = { slot: 'aim', loop: true };
  } else if (onFoot && stance === 'melee') {
    upper = null; // free arm swing while running with a blade
  } else if (onFoot) {
    const walking = !input.sprint && input.speed < RUN_ANIM_MIN_SPEED;
    const move: PlayerAnimSlot =
      stance !== 'pistol' ? 'rifle_walk' : walking ? 'pistol_idle' : 'pistol_walk';
    upper = has(move) ? { slot: move, loop: true, paced: true } : { slot: `${stance}_idle`, loop: true };
  } else {
    upper = { slot: `${stance}_idle`, loop: true };
  }
  return { base, upper };
}

function selectBase(
  input: AnimSelectInput,
  stance: WeaponStance,
  has: Has,
  first: (...slots: PlayerAnimSlot[]) => PlayerAnimSlot
): AnimLayer {
  const backwards = input.moving && input.fwd < -0.5 && Math.abs(input.right) < 0.6;

  // The slam owns the body from take-off; once it has landed it holds only while standing.
  if (has('jump_attack') && (input.slam === 'leap' || (input.slam === 'impact' && !input.moving))) {
    return { slot: 'jump_attack', loop: false };
  }
  // Power moves own the body in the air, and their touchdown beats a normal landing.
  if (input.flying && has('fly')) return { slot: 'fly', loop: false };
  if (input.grappling && has('grapple')) return { slot: 'grapple', loop: false };
  if (input.landing === 'fly' && !input.moving && has('fly_land')) return { slot: 'fly_land', loop: false };
  if (input.landing === 'grapple' && !input.moving && has('grapple_land')) return { slot: 'grapple_land', loop: false };
  if (input.landing === 'heavy' && !input.moving && has('heavy_land')) {
    return { slot: 'heavy_land', loop: false };
  }
  // Running straight through a touchdown beats stopping the legs for it.
  if (input.landing && !input.moving && !input.crouch && has('land')) {
    return { slot: 'land', loop: false };
  }
  if (!input.grounded) {
    if (input.airMs >= FALL_POSE_AFTER_MS && has('fall')) return { slot: 'fall', loop: true };
    return { slot: first('jump', 'fall'), loop: false };
  }
  // Without a slide take hold the crouch: a walk cycle at slide speed skates.
  if (input.sliding) return { slot: first('slide', 'crouch'), loop: false };

  const sideways =
    (input.aiming || !!input.facingLocked) && Math.abs(input.right) > Math.abs(input.fwd) + 0.15;

  if (input.crouch) {
    if (input.moving) {
      const side: PlayerAnimSlot = input.right < 0 ? 'crouch_left' : 'crouch_right';
      if (sideways && has(side)) return { slot: side, loop: true, paced: true };
      return { slot: first('crouch_walk', 'crouch'), loop: true, paced: true, reverse: backwards };
    }
    if (input.crouchTransition === 'enter' && has('crouch_enter')) {
      return { slot: 'crouch_enter', loop: false, fit: 'crouch' };
    }
    return { slot: first('crouch'), loop: true };
  }
  if (input.crouchTransition === 'sprint' && has('crouch_sprint')) {
    return { slot: 'crouch_sprint', loop: false, fit: 'crouch' };
  }
  if (input.crouchTransition === 'exit' && !input.moving && has('crouch_exit')) {
    return { slot: 'crouch_exit', loop: false, fit: 'crouch' };
  }

  if (!input.moving) {
    if (input.stopping && has('to_stop')) return { slot: 'to_stop', loop: false };
    return { slot: stance === 'unarmed' ? 'idle' : `${stance}_idle`, loop: true };
  }

  const gait = (slot: PlayerAnimSlot): AnimLayer => ({
    slot,
    loop: true,
    paced: true,
    reverse: backwards,
  });
  // A camera-locked body keeps facing forward, so sideways travel strafes.
  if (sideways) {
    const side: PlayerAnimSlot = input.right < 0 ? 'strafe_left' : 'strafe_right';
    if (has(side)) return { slot: side, loop: true, paced: true };
  }
  if (backwards && has('back')) return { slot: 'back', loop: true, paced: true };

  if (input.sprint) {
    if (stance === 'pistol' && has('pistol_run')) return gait('pistol_run');
    if (stance === 'rifle' && has('rifle_run')) return gait('rifle_run');
    return gait(first('run', 'jog', 'walk'));
  }
  if (input.speed < RUN_ANIM_MIN_SPEED) {
    if (stance === 'rifle' && has('rifle_walk')) return gait('rifle_walk');
    return gait(first('walk', 'jog', 'run'));
  }
  // The pistol move take is a run.
  if (stance === 'pistol' && has('pistol_walk')) return gait('pistol_walk');
  return gait(first('jog', 'walk', 'run'));
}

/**
 * Ground velocity from how the displayed body actually moves. Picks the gait
 * (and paces the legs) the same way for local, remote and Play Test players.
 */
export class GroundMotion {
  private lastX = 0;
  private lastZ = 0;
  private vx = 0;
  private vz = 0;

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  track(x: number, z: number, dt: number) {
    const step = Math.max(dt, 1e-4);
    let vx = (x - this.lastX) / step;
    let vz = (z - this.lastZ) / step;
    if (Math.hypot(vx, vz) > 40) vx = vz = 0; // spawn / teleport
    this.lastX = x;
    this.lastZ = z;
    const smooth = Math.min(1, dt * 12);
    this.vx += (vx - this.vx) * smooth;
    this.vz += (vz - this.vz) * smooth;
  }

  /** Movement relative to the body: remote players never send their input. */
  gait(yaw: number, aiming: boolean, wishFwd: number, wishRight: number) {
    const speed = this.speed;
    const wishing = Math.abs(wishFwd) + Math.abs(wishRight) > 0.05;
    const moving = wishing || speed > 0.5;
    // An aiming body faces the camera, so input is already body-relative.
    if (aiming && wishing) return { moving, speed, fwd: wishFwd, right: wishRight };
    if (speed <= 0.5) return { moving, speed, fwd: 1, right: 0 };
    const dx = this.vx / speed;
    const dz = this.vz / speed;
    return {
      moving,
      speed,
      fwd: dx * Math.sin(yaw) + dz * Math.cos(yaw),
      right: dz * Math.sin(yaw) - dx * Math.cos(yaw),
    };
  }
}
