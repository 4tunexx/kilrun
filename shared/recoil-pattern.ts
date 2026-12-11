/**
 * Spray patterns. Every gun climbs and drifts in its own fixed way, so a
 * player can learn it and pull against it. The pattern is made from the
 * weapon's category (how hard and how wide) and its id (which way it
 * wanders), so the same gun always sprays the same on the client, in Play
 * Test and in the tests.
 */
import { packDefFor, weaponCategory } from './weapon-weight.js';

/** One shot's kick as multiples of the weapon's kick in degrees. */
export interface RecoilKick {
  /** Up (positive) - the view climbs. */
  pitch: number;
  /** Sideways nudge, positive = right. */
  yaw: number;
}

interface Shape {
  /** Shots before the pattern starts again. */
  length: number;
  /** First shots kick harder, then settle at 1. */
  opening: number;
  /** Sideways drift per shot, in kick multiples. */
  sway: number;
  /** Shots between turns of the sideways drift. */
  turn: [number, number];
  /** Random-looking spread of the climb. */
  climbSpread: number;
}

const SHAPES: Record<string, Shape> = {
  pistol: { length: 8, opening: 0.2, sway: 0.18, turn: [2, 3], climbSpread: 0.25 },
  smg: { length: 30, opening: 0.1, sway: 0.26, turn: [4, 7], climbSpread: 0.3 },
  rifle: { length: 30, opening: 0.55, sway: 0.42, turn: [5, 9], climbSpread: 0.22 },
  shotgun: { length: 4, opening: 0, sway: 0.3, turn: [1, 2], climbSpread: 0.2 },
  sniper: { length: 4, opening: 0, sway: 0.2, turn: [1, 2], climbSpread: 0.15 },
};
const NONE: RecoilKick[] = [{ pitch: 0, yaw: 0 }];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<string, RecoilKick[]>();

/** The weapon's whole spray, one entry per shot. */
export function recoilPattern(weaponId: string | null | undefined, kind?: string | null): RecoilKick[] {
  const raw = weaponId ?? '';
  if (raw === 'hands' || kind === 'melee') return NONE;
  const id = packDefFor(raw)?.id ?? raw;
  const category = weaponCategory(raw, kind);
  const shape = SHAPES[category];
  if (!shape) return NONE;
  const key = `${category}|${id}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const next = rng(hash(id));
  let dir = next() < 0.5 ? -1 : 1;
  let untilTurn = shape.turn[0] + Math.floor(next() * (shape.turn[1] - shape.turn[0] + 1));
  let drift = 0;
  let before = 0;
  const out: RecoilKick[] = [];
  for (let i = 0; i < shape.length; i++) {
    // The first shots jump, then the climb settles.
    const opening = shape.opening * Math.max(0, 1 - i / 4);
    const pitch = 1 + opening + (next() - 0.5) * shape.climbSpread;
    // The sideways path wanders one way, then the other, never far from centre.
    drift += dir * shape.sway * (0.5 + next() * 0.8);
    drift *= 0.9;
    if (--untilTurn <= 0) {
      dir = -dir;
      untilTurn = shape.turn[0] + Math.floor(next() * (shape.turn[1] - shape.turn[0] + 1));
    }
    // Each shot nudges the aim by the change in the path, so the aim point
    // itself traces the wandering line rather than running away from centre.
    const yaw = drift - before;
    before = drift;
    out.push({ pitch: Math.round(pitch * 1000) / 1000, yaw: Math.round(yaw * 1000) / 1000 });
  }
  cache.set(key, out);
  return out;
}

/**
 * Follows a player's spray: each shot in a burst takes the next kick, and
 * a pause lets the pattern start over.
 */
export class RecoilTracker {
  private index = 0;
  private lastAt = -1e9;
  private lastId = '';

  /** Kick for the shot fired at `nowMs`. */
  next(weaponId: string | null | undefined, kind: string | null | undefined, nowMs: number, cooldownMs: number): RecoilKick {
    const id = weaponId ?? '';
    const pattern = recoilPattern(id, kind);
    const resetAfter = Math.max(350, cooldownMs * 2.4);
    if (id !== this.lastId || nowMs - this.lastAt > resetAfter) this.index = 0;
    this.lastId = id;
    this.lastAt = nowMs;
    const kick = pattern[this.index % pattern.length]!;
    this.index += 1;
    return kick;
  }

  reset() {
    this.index = 0;
    this.lastAt = -1e9;
  }
}
