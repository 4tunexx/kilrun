/**
 * Looks for the things that make a map feel thrown together: walls that run
 * through buildings, pieces hanging in the air, blocked spawns, and spawns that
 * can shoot each other. Advice only: none of it stops a publish.
 */
import type { EditorEntity, MapDocument } from './map-document';

export type LayoutIssueKind = 'crossing' | 'inside' | 'floating' | 'spawn' | 'sightline';

export interface LayoutIssue {
  kind: LayoutIssueKind;
  message: string;
  /** The pieces to select when the issue is clicked. */
  ids: string[];
}

export interface Block {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Half size along its own right and forward. */
  hw: number;
  hd: number;
  bottom: number;
  top: number;
  cos: number;
  sin: number;
  solid: boolean;
}

/** Pieces closer than this count as touching. */
const TOUCH = 0.16;
/** Pieces may sink into each other this far before it looks wrong: joints and trims do. */
const DEEP = 0.7;
/** Both ends of a wall must stick out this far for it to count as running through something. */
const THROUGH = 0.4;
const EYE = 1.6;

const SPAWN = /^(start|spawn_)/;
const NOT_BUILT = new Set(['light', 'trigger_zone', 'control_point', 'ctf_flag', 'wave_anchor', 'player']);

function moves(e: EditorEntity): boolean {
  return !!(e.motion?.enabled || e.ambient || e.spinHazard?.enabled);
}

export function blockOf(e: EditorEntity): Block | null {
  if (SPAWN.test(e.kind) || NOT_BUILT.has(e.kind)) return null;
  // A baked model has a shape of its own, so its bounding box says nothing.
  if (e.meshCollisionPads?.length) return null;
  if (Math.abs(e.rotation[0]) > 1 || Math.abs(e.rotation[2]) > 1) return null;
  const [w, h, d] = [0, 1, 2].map((i) => Math.abs((e.collisionSize?.[i] ?? 1) * (e.scale[i] ?? 1))) as [number, number, number];
  const yaw = (e.rotation[1] * Math.PI) / 180;
  // Round shapes: the square inside them, so their empty corners touch nothing.
  const round = e.primitive === 'hex' || e.primitive === 'cylinder' || e.primitive === 'circle' ? 0.8 : 1;
  return {
    id: e.id, name: e.name, x: e.position[0], z: e.position[2], hw: (w / 2) * round, hd: (d / 2) * round,
    bottom: e.position[1], top: e.position[1] + h, cos: Math.cos(yaw), sin: Math.sin(yaw), solid: e.solid !== false,
  };
}

/** How far a block reaches along a direction in the ground plane. */
const reach = (b: Block, ax: number, az: number) => Math.abs(ax * b.cos - az * b.sin) * b.hw + Math.abs(ax * b.sin + az * b.cos) * b.hd;

/** How deep two blocks sink into each other: negative when there is a gap between them. */
export function depthOf(a: Block, b: Block): number {
  let least = Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom);
  for (const [ax, az] of [[a.cos, -a.sin], [a.sin, a.cos], [b.cos, -b.sin], [b.sin, b.cos]] as const) {
    const apart = Math.abs((b.x - a.x) * ax + (b.z - a.z) * az);
    least = Math.min(least, reach(a, ax, az) + reach(b, ax, az) - apart);
    if (least < -TOUCH) return least;
  }
  return least;
}

/** Whether `a` sticks out of `b` on both sides, along the long side of `a`. */
function sticksThrough(a: Block, b: Block): boolean {
  const [ax, az, half] = a.hw >= a.hd ? [a.cos, -a.sin, a.hw] : [a.sin, a.cos, a.hd];
  const mid = (b.x - a.x) * ax + (b.z - a.z) * az;
  const other = reach(b, ax, az);
  return half - (mid + other) > THROUGH && mid - other + half > THROUGH;
}

/** Pairs near each other, found through a grid so big maps stay quick. */
function* nearPairs(blocks: Block[]): Generator<[Block, Block]> {
  const CELL = 8;
  const cells = new Map<string, number[]>();
  const wide: number[] = [];
  const done = new Set<number>();
  blocks.forEach((b, i) => {
    const rx = reach(b, 1, 0) + TOUCH;
    const rz = reach(b, 0, 1) + TOUCH;
    if (rx > 40 || rz > 40) {
      wide.push(i);
      return;
    }
    for (let cx = Math.floor((b.x - rx) / CELL); cx <= Math.floor((b.x + rx) / CELL); cx += 1) {
      for (let cz = Math.floor((b.z - rz) / CELL); cz <= Math.floor((b.z + rz) / CELL); cz += 1) {
        const key = `${cx},${cz}`;
        const list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
      }
    }
  });
  const fresh = (i: number, j: number) => {
    const key = i < j ? i * blocks.length + j : j * blocks.length + i;
    if (done.has(key)) return false;
    done.add(key);
    return true;
  };
  for (const list of cells.values()) {
    for (let a = 0; a < list.length; a += 1) for (let b = a + 1; b < list.length; b += 1) if (fresh(list[a]!, list[b]!)) yield [blocks[list[a]!]!, blocks[list[b]!]!];
  }
  for (const i of wide) for (let j = 0; j < blocks.length; j += 1) if (i !== j && fresh(i, j)) yield [blocks[i]!, blocks[j]!];
}

/** Whether a straight line at eye height is stopped by a solid block. */
export function lineBlocked(blocks: Block[], from: [number, number, number], to: [number, number, number]): boolean {
  return blocks.some((b) => {
    if (!b.solid) return false;
    const local = ([x, y, z]: [number, number, number]) => [(x - b.x) * b.cos - (z - b.z) * b.sin, y, (x - b.x) * b.sin + (z - b.z) * b.cos] as const;
    const p = local(from);
    const q = local(to);
    let near = 0;
    let far = 1;
    for (const [i, lo, hi] of [[0, -b.hw, b.hw], [1, b.bottom, b.top], [2, -b.hd, b.hd]] as const) {
      const step = q[i] - p[i];
      if (Math.abs(step) < 1e-9) {
        if (p[i] < lo || p[i] > hi) return false;
        continue;
      }
      const t1 = (lo - p[i]) / step;
      const t2 = (hi - p[i]) / step;
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
      if (near > far) return false;
    }
    return true;
  });
}

const place = (b: { x: number; z: number }) => `at ${Math.round(b.x)}, ${Math.round(b.z)}`;

export function checkMapLayout(doc: MapDocument): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const still = doc.entities.filter((e) => !moves(e));
  const blocks = still.map(blockOf).filter((b): b is Block => !!b);
  const solids = blocks.filter((b) => b.solid);

  // Which pieces hold each other up, and which run through each other.
  const links = new Map<string, string[]>();
  const link = (a: string, b: string) => links.set(a, [...(links.get(a) ?? []), b]);
  for (const [a, b] of nearPairs(blocks)) {
    const depth = depthOf(a, b);
    if (depth < -TOUCH) continue;
    link(a.id, b.id);
    link(b.id, a.id);
    if (!a.solid || !b.solid || depth < 0.15) continue;
    // Two floors at one height, overlapping: seen and walked on as one.
    if (Math.abs(a.top - b.top) < 0.12 && Math.min(a.hw, a.hd, b.hw, b.hd) > 0.7) continue;
    if (a.top - a.bottom < 0.6 || b.top - b.bottom < 0.6) continue;
    if (sticksThrough(a, b) && sticksThrough(b, a)) {
      issues.push({ kind: 'crossing', ids: [a.id, b.id], message: `${a.name} runs through ${b.name} ${place(b)}.` });
    } else if (depth > DEEP) {
      issues.push({ kind: 'inside', ids: [a.id, b.id], message: `${a.name} is stuck inside ${b.name} ${place(b)}.` });
    }
  }

  // Anything the ground does not reach, piece by touching piece, hangs in the air.
  const ground = solids.reduce<Block | null>((best, b) => (!best || b.hw * b.hd > best.hw * best.hd ? b : best), null);
  if (ground) {
    const standing = new Set<string>();
    const queue = blocks.filter((b) => b.bottom <= ground.top + TOUCH).map((b) => b.id);
    for (const id of queue) standing.add(id);
    while (queue.length) {
      for (const next of links.get(queue.pop()!) ?? []) {
        if (standing.has(next)) continue;
        standing.add(next);
        queue.push(next);
      }
    }
    for (const b of solids) if (!standing.has(b.id)) issues.push({ kind: 'floating', ids: [b.id], message: `${b.name} hangs in the air ${place(b)}.` });
  }

  const spawns = still.filter((e) => SPAWN.test(e.kind));
  for (const s of spawns) {
    const body: Block = {
      id: s.id, name: s.name, x: s.position[0], z: s.position[2], hw: 0.4, hd: 0.4,
      bottom: s.position[1] + 0.4, top: s.position[1] + 1.8, cos: 1, sin: 0, solid: true,
    };
    const hit = solids.find((b) => depthOf(body, b) > 0);
    if (hit) issues.push({ kind: 'spawn', ids: [s.id, hit.id], message: `${s.name} is inside ${hit.name}.` });
  }

  // Rival teams should not see each other the moment a round starts.
  const team = (e: EditorEntity) => (e.kind.startsWith('spawn_team_') ? e.kind : null);
  const eye = (e: EditorEntity): [number, number, number] => [e.position[0], e.position[1] + EYE, e.position[2]];
  // A baked model may well stand between them: its walls are not known here.
  const baked = still.some((e) => e.meshCollisionPads?.length);
  const told = new Set<string>();
  if (!baked) for (const a of spawns) for (const b of spawns) {
    const pair = `${team(a)}|${team(b)}`;
    if (!team(a) || !team(b) || team(a)! >= team(b)! || told.has(pair)) continue;
    if (lineBlocked(solids, eye(a), eye(b))) continue;
    told.add(pair);
    issues.push({ kind: 'sightline', ids: [a.id, b.id], message: `${a.name} and ${b.name} see each other from the start.` });
  }
  return issues;
}
