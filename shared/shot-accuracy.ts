/**
 * How steady a shooter is. Standing still is the baseline; crouching still is
 * the steadiest (tighter, and the gun kicks less so a spray is easy to hold);
 * running spreads shots a little; being in the air, or just after landing,
 * throws them almost anywhere. Server and Play Test use the same numbers.
 */
export interface ShooterStance {
  grounded: boolean;
  crouching?: boolean;
  sliding?: boolean;
  sprinting?: boolean;
  /** 0..1 of full movement input. */
  moveMag?: number;
  /** ms since the last touchdown (large when not recently landed). */
  sinceLandMs?: number;
}

export interface ShotAccuracy {
  /** Visual crosshair size multiplier. */
  coneScale: number;
  /** Random aim error per shot, radians (the shot lands inside this disc). */
  scatter: number;
  /** Multiplies how hard each shot kicks the view. */
  recoilScale: number;
}

/** Inaccuracy after a landing fades out over this long. */
export const LANDING_PENALTY_MS = 550;
const AIR_SCATTER = 0.16;
const LAND_SCATTER = 0.12;
const STAND_SCATTER = 0.012;
const CROUCH_SCATTER = 0.002;

export function shotAccuracy(s: ShooterStance): ShotAccuracy {
  const moving = Math.min(1, Math.max(0, s.moveMag ?? 0));
  if (!s.grounded) return { coneScale: 1.9, scatter: AIR_SCATTER, recoilScale: 1.5 };

  let coneScale = 1;
  let scatter = STAND_SCATTER;
  let recoilScale = 1;
  if (s.crouching && !s.sliding) {
    // Steadiest of all, and slower to climb; moving while crouched costs a little.
    coneScale = 0.55;
    recoilScale = 0.6;
    scatter = CROUCH_SCATTER + moving * 0.015;
  } else if (s.sliding) {
    coneScale = 1.5;
    scatter = 0.05;
    recoilScale = 1.2;
  } else if (s.sprinting && moving > 0.2) {
    coneScale = 1.5;
    scatter = 0.06;
    recoilScale = 1.25;
  } else if (moving > 0.2) {
    coneScale = 1.2;
    scatter = 0.025 + 0.02 * moving;
    recoilScale = 1.1;
  }

  const since = s.sinceLandMs ?? Infinity;
  if (since < LANDING_PENALTY_MS) {
    const k = 1 - since / LANDING_PENALTY_MS;
    scatter = Math.max(scatter, LAND_SCATTER * k);
    coneScale *= 1 + 0.5 * k;
    recoilScale *= 1 + 0.25 * k;
  }
  return { coneScale, scatter, recoilScale };
}

/** A random point inside the scatter disc, as yaw / pitch offsets (radians). */
export function scatterOffset(scatter: number, rand: () => number = Math.random): { yaw: number; pitch: number } {
  if (scatter <= 0) return { yaw: 0, pitch: 0 };
  const r = scatter * Math.sqrt(rand());
  const a = rand() * Math.PI * 2;
  return { yaw: Math.cos(a) * r, pitch: Math.sin(a) * r * 0.8 };
}
