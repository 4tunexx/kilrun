/** Enemies in the air: launched by a jump pad, or hauling up a rope to a camper. */
export interface Spot {
  x: number;
  y: number;
  z: number;
}

export interface Leap {
  from: Spot;
  to: Spot;
  start: number;
  ms: number;
  /** A rope climb goes straight up first; a jump pad throws in an arc. */
  rope: boolean;
}

/** How long a player may stay out of reach before enemies come up after them. */
export const CAMP_MS = 10_000;
/** How near (flat) an enemy must be to throw a rope. */
export const ROPE_REACH = 14;
/** One rope at a time per camper, so it can be answered. */
export const ROPE_EVERY_MS = 1200;

/** Share of a rope climb spent going up, the rest getting over the edge. */
const RISE = 0.75;

export const newLeap = (from: Spot, to: Spot, start: number, rope: boolean): Leap => ({
  from: { x: from.x, y: from.y, z: from.z },
  to,
  start,
  rope,
  ms: rope ? 900 + Math.abs(to.z - from.z) * 160 : 900,
});

export function leapAt(leap: Leap, now: number): Spot & { done: boolean } {
  const t = Math.min(1, Math.max(0, (now - leap.start) / leap.ms));
  const { from, to } = leap;
  const mix = (a: number, b: number, k: number) => a + (b - a) * k;
  if (leap.rope) {
    const up = Math.min(1, t / RISE);
    const over = Math.max(0, (t - RISE) / (1 - RISE));
    const crest = Math.max(from.z, to.z) + 0.3;
    return {
      x: mix(from.x, to.x, over),
      y: mix(from.y, to.y, over),
      z: over > 0 ? mix(crest, to.z, over) : mix(from.z, crest, up),
      done: t >= 1,
    };
  }
  return {
    x: mix(from.x, to.x, t),
    y: mix(from.y, to.y, t),
    z: mix(from.z, to.z, t) + Math.sin(t * Math.PI) * 1.6,
    done: t >= 1,
  };
}
