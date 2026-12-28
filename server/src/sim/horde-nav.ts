/**
 * Pad-graph pathfinding for Horde monsters.
 * Walkable cells come from authored platforms, minus walls and tall blocks
 * standing on them; seekers follow A* waypoints around those.
 */
import { GRAVITY, JUMP_PAD_BOOST } from './constants.js';
import { toPadLocal } from '../../../shared/sim-core.js';

export type NavPad = {
  kind?: string;
  /** Jump-pad launch speed; 0 = the usual one. */
  boost?: number;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  /** Thickness below the top surface. */
  height?: number;
  /** An opened door is not there. */
  open?: boolean;
  slopeGradX?: number;
  slopeGradY?: number;
  /** Turn about its centre, in radians. */
  rotYaw?: number;
};

export type NavPoint = { x: number; y: number };

export type NavGraph = {
  walkable: Set<string>;
  heightAt: Map<string, number>;
  /** Cells a wall or tall block stands in. */
  blocked: Set<string>;
  /** Jump pads: from a cell on the pad to the higher cells it throws you to. */
  links?: Map<string, string[]>;
};

export const NAV_CELL = 1.2;
const MAX_NODES = 12000;
/** Half a body, so enemies don't hug walls closer than they fit. */
const WALL_MARGIN = 0.45;
const TALL = 1.2;
/** A top this far below another is a stair step up to it. */
const STEP = 0.7;
/** Monsters cannot jump: the most they climb in one move (a stair or kerb) ... */
export const MAX_MONSTER_CLIMB = 1.0;
/** ... and the longest drop they will step off. */
export const MAX_MONSTER_DROP = 3;

/** Can a monster step from one cell height to the next? Unknown heights are allowed. */
export function canStepBetween(from: number | undefined, to: number | undefined): boolean {
  if (from === undefined || to === undefined) return true;
  const dz = to - from;
  return dz <= MAX_MONSTER_CLIMB && -dz <= MAX_MONSTER_DROP;
}

function cellKey(ix: number, iy: number): string {
  return `${ix}:${iy}`;
}

export function navCellKey(x: number, y: number): string {
  return cellKey(Math.round(x / NAV_CELL), Math.round(y / NAV_CELL));
}

/**
 * Floors cover every cell they reach into, so neighbouring pads stay joined;
 * walls only the cells whose centre they stand on (plus a body's width).
 */
function eachCell(pad: NavPad, margin: number | null, visit: (key: string) => void): void {
  const hx = Math.max(0.4, pad.width / 2) + (margin ?? 0);
  const hy = Math.max(0.4, pad.depth / 2) + (margin ?? 0);
  const yaw = pad.rotYaw ?? 0;
  if (Math.abs(Math.sin(yaw * 2)) > 0.01) {
    const reach = Math.hypot(hx, hy);
    const slack = margin === null ? NAV_CELL / 2 : 0;
    for (let ix = Math.floor((pad.x - reach) / NAV_CELL); ix <= Math.ceil((pad.x + reach) / NAV_CELL); ix++) {
      for (let iy = Math.floor((pad.y - reach) / NAV_CELL); iy <= Math.ceil((pad.y + reach) / NAV_CELL); iy++) {
        const { lx, ly } = toPadLocal(ix * NAV_CELL, iy * NAV_CELL, pad.x, pad.y, yaw);
        if (Math.abs(lx) <= hx + slack && Math.abs(ly) <= hy + slack) visit(cellKey(ix, iy));
      }
    }
    return;
  }
  // A quarter turn swaps the sides.
  if (Math.abs(Math.sin(yaw)) > 0.5) return eachCell({ ...pad, width: pad.depth, depth: pad.width, rotYaw: 0 }, margin, visit);
  const [low, high] = margin === null ? [Math.round, Math.round] : [Math.ceil, Math.floor];
  const minX = low((pad.x - hx) / NAV_CELL);
  const maxX = high((pad.x + hx) / NAV_CELL);
  const minY = low((pad.y - hy) / NAV_CELL);
  const maxY = high((pad.y + hy) / NAV_CELL);
  for (let ix = minX; ix <= maxX; ix++) {
    for (let iy = minY; iy <= maxY; iy++) visit(cellKey(ix, iy));
  }
}

const isThin = (pad: NavPad) => Math.min(pad.width, pad.depth) <= NAV_CELL;
const isSlope = (pad: NavPad) => Boolean(pad.slopeGradX || pad.slopeGradY);

/** Height of a ramp in the middle of a cell. */
function slopeTop(pad: NavPad, key: string): number {
  const [ix, iy] = key.split(':').map(Number) as [number, number];
  const { lx, ly } = toPadLocal(ix * NAV_CELL, iy * NAV_CELL, pad.x, pad.y, pad.rotYaw ?? 0);
  const within = (v: number, half: number) => Math.max(-half, Math.min(half, v));
  return pad.z + (pad.slopeGradX ?? 0) * within(lx, pad.width / 2) + (pad.slopeGradY ?? 0) * within(ly, pad.depth / 2);
}

/** Wide enough to be a place of its own, reached by a ramp or a jump pad, rather than an obstacle. */
const PLATEAU = 3;

export function buildPadNavGraph(pads: NavPad[]): NavGraph {
  const solid = pads.filter((p) => !p.open);
  const tops = new Map<string, number[]>();
  for (const pad of solid) {
    eachCell(pad, null, (key) => {
      const top = isSlope(pad) ? slopeTop(pad, key) : pad.z;
      const list = tops.get(key);
      if (list) list.push(top);
      else tops.set(key, [top]);
    });
  }

  const blocked = new Set<string>();
  for (const pad of solid) {
    const height = pad.height ?? 0;
    if (height < TALL || isSlope(pad) || Math.min(pad.width, pad.depth) >= PLATEAU) continue;
    const thin = isThin(pad);
    eachCell(pad, thin ? WALL_MARGIN : 0, (key) => {
      const here = tops.get(key) ?? [];
      if (here.some((t) => pad.z - t > 0.05 && pad.z - t <= STEP)) return;
      const standsOnFloor = here.some((t) => pad.z - t > TALL && pad.z - height <= t + 0.6);
      // A lone thin slab with nothing under it is a wall at the arena's edge.
      if (standsOnFloor || (thin && here.every((t) => t === pad.z))) blocked.add(key);
    });
  }

  const walkable = new Set<string>();
  const heightAt = new Map<string, number>();
  for (const [key, list] of tops) {
    if (blocked.has(key) || walkable.size >= MAX_NODES) continue;
    walkable.add(key);
    heightAt.set(key, Math.max(...list));
  }
  return { walkable, heightAt, blocked, links: jumpLinks(solid, walkable, heightAt) };
}

/** How far sideways a launch carries (cells), and how many landings per pad cell. */
const PAD_REACH = 4;
const PAD_LANDINGS = 12;

function jumpLinks(pads: NavPad[], walkable: Set<string>, heightAt: Map<string, number>): Map<string, string[]> {
  const links = new Map<string, string[]>();
  for (const pad of pads) {
    if (pad.kind !== 'jumpPad') continue;
    const boost = pad.boost && pad.boost > 0 ? pad.boost : JUMP_PAD_BOOST;
    const apex = pad.z + (boost * boost) / (2 * GRAVITY) - 0.3;
    eachCell(pad, null, (key) => {
      if (!walkable.has(key)) return;
      const [ix, iy] = key.split(':').map(Number) as [number, number];
      const landings: { key: string; d: number }[] = [];
      for (let dx = -PAD_REACH; dx <= PAD_REACH; dx++) {
        for (let dy = -PAD_REACH; dy <= PAD_REACH; dy++) {
          const to = cellKey(ix + dx, iy + dy);
          const z = heightAt.get(to);
          if (z === undefined || z <= pad.z + MAX_MONSTER_CLIMB || z > apex) continue;
          landings.push({ key: to, d: dx * dx + dy * dy });
        }
      }
      if (landings.length) links.set(key, landings.sort((a, b) => a.d - b.d).slice(0, PAD_LANDINGS).map((l) => l.key));
    });
  }
  return links;
}

/** The walkable cells as a flat grid: searching it is many times faster than by name. */
type Grid = {
  minX: number;
  minY: number;
  width: number;
  cells: number[];
  open: Uint8Array;
  /** NaN where the height is unknown. */
  top: Float32Array;
  links: Map<number, number[]>;
  /** What it was built from. */
  from: { heightAt?: Map<string, number>; links?: Map<string, string[]> };
};

const grids = new WeakMap<Set<string>, Grid>();

function gridOf(walkable: Set<string>, heightAt?: Map<string, number>, links?: Map<string, string[]>): Grid {
  const cached = grids.get(walkable);
  if (cached && cached.from.heightAt === heightAt && cached.from.links === links) return cached;
  const all = Array.from(walkable, (key) => key.split(':').map(Number) as [number, number]);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of all) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  // A one-cell empty border, so stepping off an edge never wraps to the other side.
  minX -= 1;
  minY -= 1;
  const width = maxX - minX + 2;
  const size = width * (maxY - minY + 2);
  const index = (x: number, y: number) => (y - minY) * width + (x - minX);
  const open = new Uint8Array(size);
  const top = new Float32Array(size).fill(NaN);
  const cells: number[] = [];
  for (const [x, y] of all) {
    const i = index(x, y);
    open[i] = 1;
    cells.push(i);
    const z = heightAt?.get(cellKey(x, y));
    if (z !== undefined) top[i] = z;
  }
  const at = (key: string) => {
    const [x, y] = key.split(':').map(Number) as [number, number];
    return index(x, y);
  };
  const jumps = new Map<number, number[]>();
  for (const [from, to] of links ?? []) {
    if (walkable.has(from)) jumps.set(at(from), to.filter((k) => walkable.has(k)).map(at));
  }
  const grid = { minX, minY, width, cells, open, top, links: jumps, from: { heightAt, links } };
  grids.set(walkable, grid);
  return grid;
}

function nearestCell(grid: Grid, x: number, y: number): number {
  const sx = Math.round(x / NAV_CELL) - grid.minX;
  const sy = Math.round(y / NAV_CELL) - grid.minY;
  const here = sy * grid.width + sx;
  if (sx >= 0 && sx < grid.width && grid.open[here]) return here;
  let best = -1;
  let bestD = Infinity;
  for (const i of grid.cells) {
    const d = ((i % grid.width) - sx) ** 2 + (Math.floor(i / grid.width) - sy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

type Node = { i: number; f: number };

/** Binary min-heap on `f`. */
function push(heap: Node[], node: Node): void {
  let i = heap.push(node) - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent]!.f <= node.f) break;
    heap[i] = heap[parent]!;
    i = parent;
  }
  heap[i] = node;
}

function pop(heap: Node[]): Node {
  const top = heap[0]!;
  const last = heap.pop()!;
  if (heap.length) {
    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= heap.length) break;
      if (child + 1 < heap.length && heap[child + 1]!.f < heap[child]!.f) child++;
      if (heap[child]!.f >= last.f) break;
      heap[i] = heap[child]!;
      i = child;
    }
    heap[i] = last;
  }
  return top;
}

const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
];

/** The way there as cell centres, or nothing when it cannot be walked (or launched) to. */
export function astarPadPath(
  walkable: Set<string>,
  from: NavPoint,
  to: NavPoint,
  heightAt?: Map<string, number>,
  links?: Map<string, string[]>
): NavPoint[] {
  if (!walkable.size) return [];
  const grid = gridOf(walkable, heightAt, links);
  const { width, open, top } = grid;
  const start = nearestCell(grid, from.x, from.y);
  const goal = nearestCell(grid, to.x, to.y);
  if (start < 0 || goal < 0) return [];
  if (start === goal) return [{ x: to.x, y: to.y }];

  const goalX = goal % width;
  const goalY = Math.floor(goal / width);
  const g = new Float32Array(open.length).fill(Infinity);
  const came = new Int32Array(open.length).fill(-1);
  const seen = new Uint8Array(open.length);
  const heap: Node[] = [{ i: start, f: 0 }];
  g[start] = 0;

  const reach = (cur: number, next: number, step: number) => {
    const cost = g[cur]! + step;
    if (cost >= g[next]!) return;
    g[next] = cost;
    came[next] = cur;
    push(heap, { i: next, f: cost + Math.hypot((next % width) - goalX, Math.floor(next / width) - goalY) });
  };

  while (heap.length) {
    const cur = pop(heap).i;
    if (seen[cur]) continue;
    seen[cur] = 1;
    if (cur === goal) break;
    for (const [dx, dy] of NEIGHBOURS) {
      const next = cur + dy * width + dx;
      if (!open[next]) continue;
      // Unknown heights (NaN) are allowed.
      const dz = top[next]! - top[cur]!;
      if (dz > MAX_MONSTER_CLIMB || -dz > MAX_MONSTER_DROP) continue;
      // No squeezing diagonally past the corner of a wall.
      if (dx && dy && (!open[cur + dx] || !open[cur + dy * width])) continue;
      reach(cur, next, dx && dy ? 1.4 : 1);
    }
    for (const next of grid.links.get(cur) ?? []) {
      reach(cur, next, Math.hypot((next % width) - (cur % width), Math.floor(next / width) - Math.floor(cur / width)) + 1);
    }
  }

  if (came[goal] === -1) return [];
  const path: NavPoint[] = [];
  for (let i = goal; i !== -1; i = i === start ? -1 : came[i]!) {
    path.push({ x: ((i % width) + grid.minX) * NAV_CELL, y: (Math.floor(i / width) + grid.minY) * NAV_CELL });
  }
  return path.reverse();
}

/**
 * Next steering point: the one after wherever we are along the path. Never one
 * already behind, which would walk a seeker back and forth between replans.
 */
export function nextNavWaypoint(path: NavPoint[], x: number, y: number): NavPoint | null {
  if (!path.length) return null;
  let at = 0;
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = Math.hypot(path[i]!.x - x, path[i]!.y - y);
    if (d < best) {
      best = d;
      at = i;
    }
  }
  return path[Math.min(path.length - 1, at + 1)]!;
}
