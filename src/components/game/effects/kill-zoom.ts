/**
 * The camera on a combo. Every hit in a row winds it up a little further (closer,
 * and rolled a bit more, swinging side to side), it holds while the combo is alive
 * and unwinds when it ends. A kill punches in on top of that.
 * It only narrows the view, pulls the camera closer and tilts it, all around the
 * centre of the screen, so the crosshair stays on the same spot.
 */
import { HIT_WINDOW_MS } from './combo-tracker';

const IN_S = 0.08;
const HOLD_S = 0.12;
const OUT_S = 0.42;
/** Hits in a row until the camera is wound up all the way. */
export const FULL_WIND_HITS = 12;

export interface KillZoomState {
  /** Degrees to take off the field of view. */
  fov: number;
  /** Camera distance multiplier; 1 = unchanged. */
  boom: number;
  /** Tilt around the view axis, radians. */
  roll: number;
}

/** 0 → 1: a lone kill is a nudge, a fast one zooms, and it stops growing at five. */
export function killZoomStrength(combo: number): number {
  if (!(combo >= 1)) return 0;
  return combo < 2 ? 0.22 : Math.min(1, 0.55 + (combo - 2) * 0.15);
}

/** 0 → 1: nothing for a single hit, then more with every one. */
export function hitWind(hits: number): number {
  if (!(hits >= 2)) return 0;
  return Math.min(1, (hits - 1) / (FULL_WIND_HITS - 1)) ** 0.8;
}

function envelope(t: number): number {
  if (t < IN_S) return 1 - (1 - t / IN_S) ** 3;
  if (t < IN_S + HOLD_S) return 1;
  const out = (t - IN_S - HOLD_S) / OUT_S;
  return out >= 1 ? 0 : (1 - out) ** 2 * (1 + 2 * out);
}

export function createKillZoom() {
  let t = Infinity;
  let strength = 0;
  let from = 0;
  let side = 1;
  let level = 0;
  let wound = 0;
  let wind = 0;
  let windSide = 1;
  let windRoll = 0;
  let sinceHit = Infinity;
  let pulse = 0;
  const out: KillZoomState = { fov: 0, boom: 1, roll: 0 };
  return {
    kick(combo: number) {
      // Pick up from wherever the last punch is, so fast kills never jump back.
      from = level;
      strength = killZoomStrength(combo);
      side = -side;
      t = 0;
    },
    /** The `hits`-th hit in a row landed. */
    hit(hits: number) {
      wound = hitWind(hits);
      windSide = -windSide;
      sinceHit = 0;
      pulse = wound > 0 ? 0.35 + wound * 0.65 : 0;
    },
    update(dt: number): KillZoomState {
      t += dt;
      sinceHit += dt;
      if (sinceHit * 1000 > HIT_WINDOW_MS) wound = 0;
      const e = envelope(t);
      level = t < IN_S ? from + (strength - from) * e : strength * e;
      // Quick to wind up, slow to let go.
      wind += (wound - wind) * (1 - Math.exp(-dt * (wound > wind ? 9 : 2.6)));
      windRoll += (wound * windSide - windRoll) * (1 - Math.exp(-dt * 7));
      pulse *= Math.exp(-dt * 11);
      if (wind < 1e-4) wind = 0;
      if (Math.abs(windRoll) < 1e-4) windRoll = 0;
      if (pulse < 1e-3) pulse = 0;
      out.fov = Math.min(20, level * 16 + wind * 9 + pulse * 1.6);
      out.boom = Math.max(0.62, 1 - level * 0.3 - wind * 0.2);
      out.roll = (strength >= 0.5 ? level * 0.035 * side : 0) + windRoll * 0.055;
      return out;
    },
  };
}
