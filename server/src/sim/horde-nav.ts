/**
 * Pad-graph pathfinding for Horde monsters.
 * Walkable cells come from authored platforms, minus walls and tall blocks
 * standing on them; seekers follow A* waypoints around those.
 */
export type NavPad = {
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
};

export type NavPoint = { x: number; y: number };

export type NavGraph = {
  walkable: Set<string>;
  heightAt: Map<string, number>;
  /** Cells a wall or tall block stands in. */
  blocked: Set<string>;
};

export const NAV_CELL = 1.2;
const MAX_NODES = 6000;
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

export function buildPadNavGraph(pads: NavPad[]): NavGraph {
  const solid = pads.filter((p) => !p.open);
  const tops = new Map<string, number[]>();
  for (const pad of solid) {
    eachCell(pad, null, (key) => {
      const list = tops.get(key);
      if (list) list.push(pad.z);
      else tops.set(key, [pad.z]);
    });
  }

  const blocked = new Set<string>();
  for (const pad of solid) {
    const height = pad.height ?? 0;
    if (height < TALL || isSlope(pad)) continue;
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
  return { walkable, heightAt, blocked };
}

export function nearestWalkableCell(
  walkable: Set<string>,
  x: number,
  y: number
): { ix: number; iy: number } | null {
  const sx = Math.round(x / NAV_CELL);
  const sy = Math.round(y / NAV_CELL);
  if (walkable.has(cellKey(sx, sy))) return { ix: sx, iy: sy };
  let best: { ix: number; iy: number } | null = null;
  let bestD = Infinity;
  for (const key of walkable) {
    const [ix, iy] = key.split(':').map(Number) as [number, number];
    const d = (ix - sx) ** 2 + (iy - sy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = { ix, iy };
    }
  }
  return best;
}

type Node = { key: string; ix: number; iy: number; f: number };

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

export function astarPadPath(
  walkable: Set<string>,
  from: NavPoint,
  to: NavPoint,
  heightAt?: Map<string, number>
): NavPoint[] {
  const start = nearestWalkableCell(walkable, from.x, from.y);
  const goal = nearestWalkableCell(walkable, to.x, to.y);
  if (!start || !goal) return [];
  const startKey = cellKey(start.ix, start.iy);
  const goalKey = cellKey(goal.ix, goal.iy);
  if (startKey === goalKey) return [{ x: to.x, y: to.y }];

  const open: Node[] = [{ key: startKey, ix: start.ix, iy: start.iy, f: 0 }];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const seen = new Set<string>();

  while (open.length) {
    const cur = pop(open);
    if (seen.has(cur.key)) continue;
    seen.add(cur.key);
    if (cur.key === goalKey) break;
    for (const [dx, dy] of NEIGHBOURS) {
      const ix = cur.ix + dx;
      const iy = cur.iy + dy;
      const key = cellKey(ix, iy);
      if (!walkable.has(key)) continue;
      if (heightAt && !canStepBetween(heightAt.get(cur.key), heightAt.get(key))) continue;
      // No squeezing diagonally past the corner of a wall.
      if (dx && dy && (!walkable.has(cellKey(ix, cur.iy)) || !walkable.has(cellKey(cur.ix, iy)))) {
        continue;
      }
      const g = gScore.get(cur.key)! + (dx && dy ? 1.4 : 1);
      if (g >= (gScore.get(key) ?? Infinity)) continue;
      came.set(key, cur.key);
      gScore.set(key, g);
      push(open, { key, ix, iy, f: g + Math.hypot(ix - goal.ix, iy - goal.iy) });
    }
  }

  if (!came.has(goalKey)) return [];
  const keys: string[] = [goalKey];
  let walk = goalKey;
  while (walk !== startKey) {
    const prev = came.get(walk);
    if (!prev) break;
    keys.push(prev);
    walk = prev;
  }
  keys.reverse();
  return keys.map((key) => {
    const [ix, iy] = key.split(':').map(Number) as [number, number];
    return { x: ix * NAV_CELL, y: iy * NAV_CELL };
  });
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
