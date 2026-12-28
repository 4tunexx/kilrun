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

export type WeaponClass = 'blade' | 'pistol' | 'compact' | 'long' | 'sniper';

/** Metres (pack SMG 0.69, sawed-off 0.63; short-stock shotgun 0.76, rifles 0.9+). Rifle-stance guns up to this are spun like an SMG. */
export const COMPACT_MAX_LENGTH = 0.72;
/** SMGs are held like a handgun but are far longer than any (pack pistols reach 0.42). */
const PISTOL_MAX_LENGTH = 0.52;
/** Sniper rifles are 1.08 and up, other long guns stop at 0.98. */
const SNIPER_MIN_LENGTH = 1.04;

export function classifyWeapon(stance: string, length: number | null): WeaponClass | null {
  if (stance === 'melee') return 'blade';
  if (stance === 'pistol') return length !== null && length > PISTOL_MAX_LENGTH ? 'compact' : 'pistol';
  if (stance === 'rifle') {
    if (length === null || length <= 0) return 'long';
    return length <= COMPACT_MAX_LENGTH ? 'compact' : length >= SNIPER_MIN_LENGTH ? 'sniper' : 'long';
  }
  return null;
}

export const FLOURISH_MS: Record<WeaponClass, number> = {
  blade: 1500,
  pistol: 1700,
  compact: 1500,
  long: 1800,
  sniper: 2400,
};

export const INSPECT_MS: Record<WeaponClass, number> = {
  blade: 4200,
  pistol: 4400,
  compact: 4800,
  long: 5400,
  sniper: 6000,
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
  /** End over end about the sideways axis (rad, ends on a whole turn; - = nose up first). */
  spin: number;
  /** Flat turn like a helicopter blade (rad, ends on a whole turn). */
  yaw: number;
  /** Turn about the barrel (rad). */
  roll: number;
  /** Metres the weapon is above the hand. */
  toss: number;
  /** Metres the weapon moves away from the chest, and out to the weapon side. */
  push: number;
  side: number;
  /** Raise of the weapon arm: 1 = up for the trick, below 0 = dipping for a throw or taking the catch. */
  lift: number;
  /** -1..1 wrist flick. */
  flick: number;
  /** 0 = the weapon rides the hand, 1 = it flies on its own. */
  free: number;
  /** Free hand: 1 = where it normally holds the weapon, 0 = let go. */
  support: number;
  /** Weapon hand follows the middle of the weapon (0..1), for a gun twirled at its balance point. */
  carry: number;
  /** 0 = fist closed on the grip, 1 = open for the throw. */
  open: number;
  /** 0 = turns about its pivot in the hand, 1 = about its own middle. */
  centre: number;
  /** Where a twirl in the hand turns about. */
  pivot: 'grip' | 'finger';
}

const REST: FlourishPose = { spin: 0, yaw: 0, roll: 0, toss: 0, push: 0, side: 0, lift: 0, flick: 0, free: 0, support: 1, carry: 0, open: 0, centre: 0, pivot: 'grip' };

/** In the air from `up` to `down`: how far through the flight, how high (0..1), and a soft-edged "airborne". */
function flight(t: number, up: number, down: number) {
  const u = clamp01((t - up) / (down - up));
  return { u, height: 4 * u * (1 - u), air: smooth(t, up, up + 0.07) * (1 - smooth(t, down - 0.07, down)) };
}

export function flourishPose(cls: WeaponClass, t: number): FlourishPose {
  t = clamp01(t);
  const env = smooth(t, 0, 0.12) * (1 - smooth(t, 0.86, 1));
  switch (cls) {
    case 'blade': {
      // One turn in the hand, then up in the air for two more, and caught.
      const f = flight(t, 0.3, 0.7);
      return {
        ...REST,
        spin: TAU * easeInOut(clamp01((t - 0.03) / 0.24)) + TAU * 2 * f.u,
        toss: 0.42 * f.height,
        push: 0.26 * f.air,
        lift: env * (1 - 0.5 * bump(0.2, 0.32, t) - 0.4 * bump(0.68, 0.84, t)),
        flick: Math.sin(t * Math.PI * 8) * env * (1 - f.air),
        open: f.air,
        centre: f.air,
      };
    }
    case 'pistol': {
      // Western, one hand: round the trigger finger, back the other way, into the palm.
      let spin: number;
      if (t < 0.58) spin = TAU * 3 * easeOut(clamp01((t - 0.08) / 0.5));
      else spin = TAU * 3 - TAU * easeInOut(clamp01((t - 0.58) / 0.26));
      return {
        ...REST,
        spin,
        toss: 0.02 * bump(0.55, 0.88, t),
        lift: 0.8 * env,
        flick: Math.sin(t * Math.PI * 10) * env * 0.7,
        support: 1 - smooth(t, 0.01, 0.12) * (1 - smooth(t, 0.84, 0.98)),
        open: 0.55 * smooth(t, 0.06, 0.14) * (1 - smooth(t, 0.78, 0.86)),
        pivot: 'finger',
      };
    }
    case 'compact': {
      // Thrown up with one hand, two turns in mid-air, caught by the grip.
      const f = flight(t, 0.27, 0.72);
      return {
        ...REST,
        spin: -TAU * 2 * f.u,
        toss: 0.52 * f.height,
        push: 0.1 * f.air,
        lift: 0.9 * smooth(t, 0.16, 0.27) * (1 - smooth(t, 0.7, 0.92)) - 0.6 * bump(0.02, 0.24, t) - 0.45 * bump(0.7, 0.88, t),
        support: 1 - smooth(t, 0.02, 0.14) * (1 - smooth(t, 0.8, 0.96)),
        open: f.air,
        centre: f.air,
      };
    }
    case 'long': {
      // Both hands dip, throw it flat, it flips sideways once and lands back in both hands.
      const f = flight(t, 0.27, 0.7);
      return {
        ...REST,
        yaw: TAU * f.u,
        roll: 0.35 * Math.sin(TAU * f.u),
        toss: 0.66 * f.height,
        push: 0.34 * smooth(f.u, 0, 0.3) * (1 - smooth(f.u, 0.72, 1)),
        lift: 0.8 * smooth(t, 0.16, 0.27) * (1 - smooth(t, 0.68, 0.9)) - 0.8 * bump(0.02, 0.24, t) - 0.6 * bump(0.69, 0.9, t),
        free: f.air,
        open: f.air,
        centre: f.air,
      };
    }
    case 'sniper': {
      // Too heavy to throw: swung out to the side and rolled over once at its balance
      // point, slowly, then dropped back into the other hand.
      const out = smooth(t, 0.04, 0.2) * (1 - smooth(t, 0.76, 0.9));
      return {
        ...REST,
        spin: -TAU * easeInOut(clamp01((t - 0.14) / 0.64)),
        toss: 0.05 * bump(0.2, 0.8, t),
        side: 0.3 * out,
        push: 0.02 * out,
        lift: -0.5 * bump(0.84, 1, t),
        free: out,
        support: 1 - smooth(t, 0.04, 0.16) * (1 - smooth(t, 0.78, 0.9)),
        carry: out,
        open: 0.35 * out,
        centre: out,
      };
    }
  }
}

/** F F with F kept down: when the held spin takes over from the throw (ms after the second press). */
export const BLADE_HOLD_AT_MS = 260;
/** How fast it goes round while F is held (rad per ms), and how long it takes to settle after. */
export const BLADE_SPIN_RATE = (TAU * 2.1) / 1000;
export const BLADE_SETTLE_MS = 380;

/** The knife going round and round in the hand. `settle` 0..1 runs once F is let go. */
export function heldSpinPose(spin: number, ms: number, settle: number): FlourishPose {
  const on = 1 - smooth(settle, 0.25, 1);
  return { ...REST, spin, lift: on, flick: Math.sin(ms * 0.0132) * 0.55 * on, open: 0.3 * on };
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
  const maxRoll = { blade: 1.15, pistol: 0.95, compact: 0.8, long: 0.6, sniper: 0.5 }[cls];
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
  // The trigger guard: just in front of the grip, up in the frame.
  const len = bounds.max.z - bounds.min.z;
  return out.set(0, (bounds.min.y + bounds.max.y) * 0.5 + (bounds.max.y - bounds.min.y) * 0.1, bounds.min.z + len * 0.32);
}
