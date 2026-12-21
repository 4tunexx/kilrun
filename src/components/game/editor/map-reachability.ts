/**
 * Can a runner get from Start to Finish? A generous, conservative check on the
 * map's walkable pads. It never claims a map is broken for sure: wall-run,
 * grapple and fly are not modelled, so a "not reachable" result is a warning.
 * Pure data in / data out so it is easy to test; map-validate adapts a document.
 */
import { GRAVITY, JUMP_VELOCITY, DOUBLE_JUMP_VELOCITY, MAX_GROUND_SPEED, SPRINT_MULTIPLIER } from '@shared/sim-constants';

export type ReachPad = {
  x: number;
  y: number;
  /** Top surface height. */
  z: number;
  width: number;
  depth: number;
  kind?: string;
  boost?: number;
  /** Authored yaw: the pad's footprint is widened to its bounding circle. */
  rotYaw?: number;
  motionAmpX?: number;
  motionAmpY?: number;
  motionAmpZ?: number;
  motionPeriodMs?: number;
};

export type ReachFinish = { x: number; y: number; z: number; width: number; depth: number; height: number };
export type ReachTeleport = { x: number; y: number; z: number; targetX: number; targetY: number; targetZ: number };

/** Height of a jump plus a double jump, and how far sprinting carries you in that air time. */
const SINGLE_RISE = (JUMP_VELOCITY * JUMP_VELOCITY) / (2 * GRAVITY);
const DOUBLE_RISE = (DOUBLE_JUMP_VELOCITY * DOUBLE_JUMP_VELOCITY) / (2 * GRAVITY);
/** A little extra for slides, ledge grabs and timing so we only warn on clearly impossible gaps. */
export const MAX_RISE = SINGLE_RISE + DOUBLE_RISE + 0.6;
export const MAX_GAP = MAX_GROUND_SPEED * SPRINT_MULTIPLIER * ((2 * JUMP_VELOCITY) / GRAVITY + (2 * DOUBLE_JUMP_VELOCITY) / GRAVITY);

const SKIP_KINDS = new Set(['checkpoint', 'finish', 'water']);

type Node = ReachPad & { hw: number; hd: number; slack: number; slackZ: number };

function toNode(p: ReachPad): Node {
  let hw = p.width / 2;
  let hd = p.depth / 2;
  if (p.rotYaw && Math.abs(Math.sin(2 * p.rotYaw)) > 0.01) {
    const r = Math.hypot(hw, hd);
    hw = r;
    hd = r;
  }
  const moving = (p.motionPeriodMs ?? 0) > 0;
  return {
    ...p,
    hw,
    hd,
    slack: moving ? Math.hypot(p.motionAmpX ?? 0, p.motionAmpY ?? 0) : 0,
    slackZ: moving ? Math.abs(p.motionAmpZ ?? 0) : 0,
  };
}

function gapBetween(a: Node, b: Node): number {
  const gx = Math.max(0, Math.abs(a.x - b.x) - a.hw - b.hw);
  const gy = Math.max(0, Math.abs(a.y - b.y) - a.hd - b.hd);
  return Math.hypot(gx, gy);
}

function canJump(from: Node, to: Node): boolean {
  const gap = Math.max(0, gapBetween(from, to) - from.slack - to.slack);
  const rise = to.z - from.z - from.slackZ - to.slackZ;
  if (from.kind === 'jumpPad') {
    const lift = from.boost ? (from.boost * from.boost) / (2 * GRAVITY) : MAX_RISE;
    return rise <= Math.max(MAX_RISE, lift + 1) && gap <= MAX_GAP + 4;
  }
  if (rise > MAX_RISE) return false;
  // Climbing eats air time, so a high target shortens how far you can go sideways.
  const reach = rise > 0 ? MAX_GAP * (1 - 0.6 * (rise / MAX_RISE)) : MAX_GAP;
  return gap <= reach;
}

export type ReachResult = {
  /** Null when there was nothing to analyse (no pad under Start, no Finish). */
  analysed: boolean;
  finishReachable: boolean;
  unreachablePads: number;
  totalPads: number;
};

export function analyseReachability(input: {
  pads: ReachPad[];
  start: { x: number; y: number; z: number } | null;
  finishes: ReachFinish[];
  teleports?: ReachTeleport[];
}): ReachResult {
  const nodes = input.pads.filter((p) => !SKIP_KINDS.has(p.kind ?? 'solid')).map(toNode);
  const empty: ReachResult = { analysed: false, finishReachable: true, unreachablePads: 0, totalPads: nodes.length };
  if (!input.start || !input.finishes.length || nodes.length === 0) return empty;

  const under = (x: number, y: number, z: number): number => {
    let best = -1;
    let bestTop = -Infinity;
    nodes.forEach((n, i) => {
      if (Math.abs(x - n.x) <= n.hw + 0.4 && Math.abs(y - n.y) <= n.hd + 0.4 && n.z <= z + 1.2 && n.z > bestTop) {
        best = i;
        bestTop = n.z;
      }
    });
    return best;
  };

  const startIdx = under(input.start.x, input.start.y, input.start.z);
  if (startIdx < 0) return empty;

  const jumpTo: number[][] = nodes.map(() => []);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = 0; j < nodes.length; j++) {
      if (i !== j && canJump(nodes[i], nodes[j])) jumpTo[i].push(j);
    }
  }
  for (const t of input.teleports ?? []) {
    const from = under(t.x, t.y, t.z + 0.5);
    const to = under(t.targetX, t.targetY, t.targetZ);
    if (from >= 0 && to >= 0) jumpTo[from].push(to);
    // The teleporter itself usually sits on a pad: anything that reaches that pad can use it.
  }

  const seen = new Set<number>([startIdx]);
  const queue = [startIdx];
  while (queue.length) {
    const i = queue.shift()!;
    for (const j of jumpTo[i]) {
      if (!seen.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }

  const finishReachable = input.finishes.some((f) =>
    [...seen].some((i) => {
      const n = nodes[i];
      const gx = Math.max(0, Math.abs(n.x - f.x) - n.hw - f.width / 2);
      const gy = Math.max(0, Math.abs(n.y - f.y) - n.hd - f.depth / 2);
      const gap = Math.hypot(gx, gy);
      const rise = f.z - n.z;
      const topAbove = f.z + f.height >= n.z;
      return topAbove && rise <= MAX_RISE + 1 && gap <= MAX_GAP;
    })
  );
  return { analysed: true, finishReachable, unreachablePads: nodes.length - seen.size, totalPads: nodes.length };
}
