/**
 * Digging: ground with holes in it, and tunnels under it. A tunnel is a set of joined
 * rooms; its walls are worked out from their outline, so corners and junctions always fit.
 * The floor stays above the level where the match counts a player as fallen (-4 m).
 */
import { STEP_RISE, STEP_RUN, type Kit, type Vec3 } from './training-kit';

/** x0, x1, z0, z1. */
export type Rect = readonly [number, number, number, number];

/** Nine stair steps down: 2.65 m of headroom under half a metre of ground. */
export const TUNNEL_STEPS = 9;
export const TUNNEL_FLOOR = -TUNNEL_STEPS * STEP_RISE;
export const STAIR_LENGTH = TUNNEL_STEPS * STEP_RUN;
const SLAB = 0.5;
const WALL = 0.4;

const uniq = (list: number[]) => [...new Set(list)].sort((a, b) => a - b);

/** `area` without the holes, as few rectangles as a simple sweep gives. */
export function cutHoles(area: Rect, holes: Rect[]): Rect[] {
  const [x0, x1, z0, z1] = area;
  const near = holes.filter((h) => h[0] < x1 && h[1] > x0 && h[2] < z1 && h[3] > z0);
  if (!near.length) return [area];
  const xs = uniq([x0, x1, ...near.flatMap((h) => [h[0], h[1]])].filter((x) => x >= x0 && x <= x1));
  const out: [number, number, number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 1) {
    const [a, b] = [xs[i]!, xs[i + 1]!];
    const cuts = near.filter((h) => h[0] < b && h[1] > a).sort((p, q) => p[2] - q[2]);
    let at = z0;
    for (const h of [...cuts, [a, b, z1, z1] as const]) {
      if (h[2] > at) {
        const twin = out.find((r) => r[1] === a && r[2] === at && r[3] === h[2]);
        if (twin) twin[1] = b;
        else out.push([a, b, at, h[2]]);
      }
      at = Math.max(at, h[3]);
    }
  }
  return out;
}

type Solid = (name: string, pos: Vec3, size: Vec3, color: string, extra?: Parameters<Kit['box']>[4]) => unknown;

export function digKit(kit: Kit, solid: Solid) {
  const slabs = (name: string, rects: Rect[], top: number, color: string) => {
    for (const [x0, x1, z0, z1] of rects) solid(name, [(x0 + x1) / 2, top - SLAB, (z0 + z1) / 2], [x1 - x0, SLAB, z1 - z0], color, { layerId: 'trn_floor' });
  };

  /** Floor and walls for joined rooms. The ground above is the ceiling. */
  const tunnel = (name: string, rooms: Rect[], floorColor: string, wallColor: string) => {
    const xs = uniq(rooms.flatMap((r) => [r[0], r[1]]));
    const zs = uniq(rooms.flatMap((r) => [r[2], r[3]]));
    const open = (i: number, j: number) => {
      const x = (xs[i]! + xs[i + 1]!) / 2;
      const z = (zs[j]! + zs[j + 1]!) / 2;
      return rooms.some((r) => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
    };
    rooms.forEach((room, i) => slabs(`${name} floor`, cutHoles(room, rooms.slice(0, i)), TUNNEL_FLOOR, floorColor));

    const height = -SLAB - TUNNEL_FLOOR;
    /** Runs of neighbouring cells with a wall on them, joined into one piece each. */
    const runs = (count: number, walled: (k: number) => boolean, build: (from: number, to: number) => void) => {
      for (let k = 0, from = -1; k <= count; k += 1) {
        const here = k < count && walled(k);
        if (here && from < 0) from = k;
        if (!here && from >= 0) {
          build(from, k);
          from = -1;
        }
      }
    };
    for (let j = 0; j < zs.length; j += 1) for (const side of [-1, 1]) {
      const [inside, outside] = side > 0 ? [j - 1, j] : [j, j - 1];
      const has = (i: number, k: number) => k >= 0 && k + 1 < zs.length && open(i, k);
      runs(xs.length - 1, (i) => has(i, inside) && !has(i, outside), (from, to) =>
        solid(`${name} wall`, [(xs[from]! + xs[to]!) / 2, TUNNEL_FLOOR, zs[j]! + (side * WALL) / 2], [xs[to]! - xs[from]!, height, WALL], wallColor));
    }
    for (let i = 0; i < xs.length; i += 1) for (const side of [-1, 1]) {
      const [inside, outside] = side > 0 ? [i - 1, i] : [i, i - 1];
      const has = (k: number, j: number) => k >= 0 && k + 1 < xs.length && open(k, j);
      runs(zs.length - 1, (j) => has(inside, j) && !has(outside, j), (from, to) =>
        solid(`${name} wall`, [xs[i]! + (side * WALL) / 2, TUNNEL_FLOOR, (zs[from]! + zs[to]!) / 2], [WALL, height, zs[to]! - zs[from]!], wallColor));
    }
  };

  /** Shallow running water: it splashes and slows whoever wades through it. */
  const water = (name: string, [x0, x1, z0, z1]: Rect, floor: number, color = '#5fb9d2', bed = '#2c6f86') => {
    // Sunk into the floor, and thinner than half a metre: a thicker block stops you like a wall.
    solid(name, [(x0 + x1) / 2, floor - 0.4, (z0 + z1) / 2], [x1 - x0, 0.45, z1 - z0], bed, { collideMaterial: 'water' });
    solid(`${name} surface`, [(x0 + x1) / 2, floor + 0.26, (z0 + z1) / 2], [x1 - x0, 0.03, z1 - z0], color, { solid: false, collideMaterial: 'walkthrough', opacity: 0.5 });
  };

  /** The hole for a flight of tunnel stairs whose top is at (x, z), climbing towards `dir`. */
  const wellAt = (x: number, z: number, dir: '+x' | '-x' | '+z' | '-z', width = 1.8): Rect => {
    const back = dir[0] === '+' ? -STAIR_LENGTH : STAIR_LENGTH;
    const rect: Rect = dir[1] === 'x'
      ? [Math.min(x, x + back), Math.max(x, x + back), z - width / 2, z + width / 2]
      : [x - width / 2, x + width / 2, Math.min(z, z + back), Math.max(z, z + back)];
    // Rounded, so it meets its tunnel exactly: a hair's gap would be walled off.
    const [x0, x1, z0, z1] = rect.map((n) => Math.round(n * 1000) / 1000) as [number, number, number, number];
    return [x0, x1, z0, z1];
  };

  /** The stairs in that hole, with a rail on the three sides you could fall in from. */
  const well = (name: string, x: number, z: number, dir: '+x' | '-x' | '+z' | '-z', color: string, width = 1.8) => {
    const sign = dir[0] === '+' ? 1 : -1;
    const alongX = dir[1] === 'x';
    const foot = -sign * STAIR_LENGTH;
    const from = kit.entities.length;
    kit.stairs(`${name} stairs`, alongX ? x + foot : x, alongX ? z : z + foot, dir, width, TUNNEL_STEPS, 'white', TUNNEL_FLOOR);
    for (const e of kit.entities.slice(from)) e.color = color;
    for (const s of [-1, 1]) {
      const off = s * (width / 2 + 0.1);
      solid(`${name} rail`, alongX ? [x + foot / 2, 0, z + off] : [x + off, 0, z + foot / 2], alongX ? [STAIR_LENGTH, 0.95, 0.2] : [0.2, 0.95, STAIR_LENGTH], color);
    }
    const end = foot - sign * 0.1;
    solid(`${name} rail`, alongX ? [x + end, 0, z] : [x, 0, z + end], alongX ? [0.2, 0.95, width + 0.4] : [width + 0.4, 0.95, 0.2], color);
  };

  return { slabs, tunnel, water, well, wellAt };
}
