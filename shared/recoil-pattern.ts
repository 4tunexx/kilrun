/**
 * Spray patterns. Every automatic gun has its own: a few clean shots, a
 * vertical climb, the barrel settling, then a sideways throw. The pattern
 * is built from the weapon's category (the ranges) and its id (where in
 * those ranges it lands), so the same gun always sprays the same on the
 * client, in Play Test and in the tests.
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
  /** Shots that stay almost clean at the start: [min, max]. */
  clean: [number, number];
  /** Shots of straight-up climb after that: [min, max]. */
  climb: [number, number];
  /** How hard the climb is, in kick multiples: [min, max]. */
  climbPower: [number, number];
  /** How much the gun lifts less once the sideways phase starts: [min, max]. */
  lift: [number, number];
  /** Sideways swing per shot in the last phase: [min, max]. */
  sway: [number, number];
  /** Shots between turns of the sideways drift: [min, max]. */
  turn: [number, number];
}

// Every automatic gun goes through the same four stages: a few clean shots,
// a vertical climb, the barrel settling a little, then it throws sideways.
// The numbers inside each range come from the gun's id, so no two guns match.
const SHAPES: Record<string, Shape> = {
  pistol: { length: 8, clean: [1, 2], climb: [3, 4], climbPower: [0.9, 1.2], lift: [0.5, 0.7], sway: [0.18, 0.3], turn: [2, 3] },
  smg: { length: 30, clean: [2, 5], climb: [7, 12], climbPower: [0.8, 1.15], lift: [0.4, 0.7], sway: [0.3, 0.55], turn: [3, 6] },
  rifle: { length: 30, clean: [3, 6], climb: [8, 14], climbPower: [1.0, 1.4], lift: [0.35, 0.6], sway: [0.38, 0.7], turn: [4, 8] },
  shotgun: { length: 4, clean: [0, 0], climb: [4, 4], climbPower: [1, 1.2], lift: [1, 1], sway: [0.1, 0.2], turn: [1, 2] },
  sniper: { length: 4, clean: [0, 0], climb: [4, 4], climbPower: [1, 1.1], lift: [1, 1], sway: [0.05, 0.1], turn: [1, 2] },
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
  const between = (r: [number, number]) => r[0] + next() * (r[1] - r[0]);
  const whole = (r: [number, number]) => r[0] + Math.floor(next() * (r[1] - r[0] + 1));
  const clean = whole(shape.clean);
  const climbEnd = clean + whole(shape.climb);
  const climbPower = between(shape.climbPower);
  const lift = between(shape.lift);
  const swayPower = between(shape.sway);
  let dir = next() < 0.5 ? -1 : 1;
  let untilTurn = whole(shape.turn) + 2;
  let drift = 0;
  let before = 0;
  const out: RecoilKick[] = [];
  for (let i = 0; i < shape.length; i++) {
    let pitch: number;
    let wander = 0.04;
    if (i < clean) {
      // Almost no kick, so the first shots land where you aimed.
      pitch = 0.3 + 0.05 * i;
    } else if (i < climbEnd) {
      // Straight up, harder as the burst goes on.
      const t = (i - clean) / Math.max(1, climbEnd - clean);
      pitch = climbPower * (0.75 + 0.35 * t);
      wander = 0.08;
    } else {
      // The barrel settles a little and the spray goes sideways.
      pitch = climbPower * lift * (0.9 + next() * 0.3);
      wander = swayPower;
    }
    drift += dir * wander * (0.55 + next() * 0.8);
    drift *= 0.86;
    if (i >= climbEnd && --untilTurn <= 0) {
      dir = -dir;
      untilTurn = whole(shape.turn);
    }
    pitch += (next() - 0.5) * 0.1;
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
