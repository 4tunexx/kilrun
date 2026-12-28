/**
 * The camera punch on a kill: a quick zoom in, a short hold and a soft way out.
 * It only narrows the view, pulls the camera closer and tilts it, all around the
 * centre of the screen, so the crosshair stays on the same spot.
 */
const IN_S = 0.08;
const HOLD_S = 0.12;
const OUT_S = 0.42;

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
  const out: KillZoomState = { fov: 0, boom: 1, roll: 0 };
  return {
    kick(combo: number) {
      // Pick up from wherever the last punch is, so fast kills never jump back.
      from = level;
      strength = killZoomStrength(combo);
      side = -side;
      t = 0;
    },
    update(dt: number): KillZoomState {
      t += dt;
      const e = envelope(t);
      level = t < IN_S ? from + (strength - from) * e : strength * e;
      out.fov = level * 16;
      out.boom = 1 - level * 0.3;
      out.roll = strength >= 0.5 ? level * 0.035 * side : 0;
      return out;
    },
  };
}
