/**
 * Choreography for looking a weapon over (F) and playing with it (F F).
 *
 * Everything here is pure maths on a 0..1 time `t`, so it can be tested without
 * a rig. The animation controller turns the numbers into bone and weapon moves.
 *
 * A weapon holder is turned so its +Z runs along the barrel and +X is sideways:
 *   spin  = end over end about the sideways axis (a twirl)
 *   roll  = about the barrel (shows the other flank)
 */
import * as THREE from 'three';

export type WeaponClass = 'blade' | 'pistol' | 'compact' | 'long';

/** Metres (pack SMG 0.69, sawed-off 0.63; short-stock shotgun 0.76, rifles 0.9+). Rifle-stance guns up to this are spun like an SMG. */
export const COMPACT_MAX_LENGTH = 0.72;

export function classifyWeapon(stance: string, length: number | null): WeaponClass | null {
  if (stance === 'melee') return 'blade';
  if (stance === 'pistol') return 'pistol';
  if (stance === 'rifle') return length !== null && length > 0 && length <= COMPACT_MAX_LENGTH ? 'compact' : 'long';
  return null;
}

export const FLOURISH_MS: Record<WeaponClass, number> = {
  blade: 1050,
  pistol: 1500,
  compact: 1500,
  long: 1400,
};

export const INSPECT_MS: Record<WeaponClass, number> = {
  blade: 4200,
  pistol: 4400,
  compact: 4800,
  long: 5400,
};

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number, a: number, b: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
/** Rises to 1 and comes back to 0 over a..b. */
const bump = (a: number, b: number, x: number) => Math.sin(Math.PI * clamp01((x - a) / (b - a)));

export interface FlourishPose {
  /** Twirl end over end (rad, ends on a whole turn). */
  spin: number;
  /** Turn about the barrel (rad). */
  roll: number;
  /** Extra nose-up/down tilt while airborne (rad). */
  tilt: number;
  /** Metres the weapon is above the hand. */
  toss: number;
  /** 0..1 how high the weapon arm is raised. */
  lift: number;
  /** -1..1 wrist flick. */
  flick: number;
  /** 0 = the other hand is off the weapon, 1 = holding it. */
  support: number;
  /** Where the twirl turns about, in the weapon's own frame. */
  pivot: 'grip' | 'finger' | 'centre';
}

export function flourishPose(cls: WeaponClass, t: number, length = 0.5): FlourishPose {
  t = clamp01(t);
  const env = smooth(t, 0, 0.12) * (1 - smooth(t, 0.88, 1));
  switch (cls) {
    case 'blade': {
      // Up with the hand, a quick burst of spins, a flick and a catch.
      const u = clamp01((t - 0.06) / 0.78);
      return {
        spin: TAU * 3 * easeInOut(u),
        roll: 0,
        tilt: 0,
        toss: 0.05 * bump(0.1, 0.85, t),
        lift: env,
        flick: Math.sin(t * Math.PI * 8) * env,
        support: 0,
        pivot: 'grip',
      };
    }
    case 'pistol': {
      // Western: round the trigger finger twice, then back once, into the palm.
      let spin: number;
      if (t < 0.6) spin = TAU * 2 * easeOut(clamp01((t - 0.08) / 0.52));
      else spin = TAU * 2 - TAU * easeInOut(clamp01((t - 0.6) / 0.26));
      return {
        spin,
        roll: 0,
        tilt: 0,
        toss: 0.03 * bump(0.55, 0.9, t),
        lift: 0.8 * env,
        flick: Math.sin(t * Math.PI * 10) * env * 0.7,
        support: 0,
        pivot: 'finger',
      };
    }
    case 'compact': {
      // Both hands: the gun turns over twice with the free hand riding it.
      const u = clamp01((t - 0.1) / 0.7);
      return {
        spin: TAU * 2 * easeInOut(u),
        roll: 0,
        tilt: 0,
        toss: 0.04 * bump(0.1, 0.85, t),
        lift: 0.9 * env,
        flick: Math.sin(t * Math.PI * 6) * env * 0.5,
        support: 1,
        pivot: 'grip',
      };
    }
    case 'long': {
      // Heavy: a small throw, one turn about its own length, a two-handed catch.
      const v = clamp01((t - 0.14) / 0.66);
      const height = Math.min(0.32, 0.18 + 0.12 * length);
      return {
        spin: 0,
        roll: TAU * easeInOut(v),
        tilt: 0.12 * Math.sin(Math.PI * v),
        toss: height * 4 * v * (1 - v),
        lift: (0.55 + 0.45 * bump(0.1, 0.5, t)) * env,
        flick: 0,
        // The free hand lets go for the throw and is back for the catch.
        support: 1 - bump(0.12, 0.74, t),
        pivot: 'centre',
      };
    }
  }
}

export interface InspectMove {
  /** 0..1 raise of the weapon arm. */
  lift: number;
  /** Turn of the wrist about the weapon's length (rad): + shows one flank, - the other. */
  roll: number;
  /** Chest turn towards the camera (rad). */
  sway: number;
  /** Free hand: 0 = holds the weapon where it normally does, 1 = running along it. */
  stroke: number;
  /** Where the stroking hand is along the weapon, 0 = rear .. 1 = muzzle end. */
  along: number;
  /** Small press into the weapon (m, towards the weapon) for the tap. */
  tap: number;
}

/** `reach` ~ how far the arms may roll before it looks wrong: less for bigger guns. */
export function inspectMove(cls: WeaponClass, t: number): InspectMove {
  t = clamp01(t);
  const lift = smooth(t, 0, 0.14) * (1 - smooth(t, 0.9, 1));
  const maxRoll = { blade: 1.15, pistol: 0.95, compact: 0.8, long: 0.6 }[cls];
  // Flank A, then flank B, then level again.
  const roll =
    maxRoll *
    (smooth(t, 0.16, 0.3) - 2 * smooth(t, 0.34, 0.5) + smooth(t, 0.54, 0.64)) *
    (1 - smooth(t, 0.9, 1));
  const sway = Math.sin(t * TAU) * lift;
  // The free hand runs rear to front along the weapon, then taps it twice.
  const strokeOn = cls === 'blade' ? 0 : smooth(t, 0.64, 0.7) * (1 - smooth(t, 0.9, 0.95));
  const along = smooth(t, 0.68, 0.84);
  const tap = strokeOn > 0 ? Math.max(0, Math.sin(clamp01((t - 0.84) / 0.06) * Math.PI * 2)) * 0.02 : 0;
  return { lift, roll, sway, stroke: strokeOn, along, tap };
}

/**
 * Where a weapon turns about, in its own frame, from its bounds
 * (min/max on each axis; +Z is the barrel).
 */
export function pivotPoint(
  pivot: FlourishPose['pivot'],
  bounds: { min: THREE.Vector3; max: THREE.Vector3 } | null,
  out = new THREE.Vector3()
): THREE.Vector3 {
  out.set(0, 0, 0);
  if (!bounds || pivot === 'grip') return out;
  if (pivot === 'centre') return bounds.min.clone().add(bounds.max).multiplyScalar(0.5);
  // The trigger guard: just in front of the grip, up in the frame.
  const len = bounds.max.z - bounds.min.z;
  return out.set(0, (bounds.min.y + bounds.max.y) * 0.5 + (bounds.max.y - bounds.min.y) * 0.1, bounds.min.z + len * 0.32);
}
