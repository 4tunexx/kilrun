/**
 * What the minimap shows, worked out from the match state. No canvas in here,
 * so it can be tested. Sim space: x forward, y to the left, z up.
 */
import type { MapArea } from '../editor/map-document';
import type { NetPlatformState, NetPlayerState } from '../net/types';

/** Enemies this close to you or a living teammate show up without firing. */
export const SPOT_RANGE = 10;
/** Battle Royale is far bigger, so it spots further. */
export const SPOT_RANGE_ROYALE = 26;
/** How long a shot keeps its shooter on the map. */
export const FIRED_MS = 1500;

export type PadLook = { fill: string; edge?: string; alpha: number };

export interface MapPad {
  x: number;
  y: number;
  width: number;
  depth: number;
  yaw: number;
  top: number;
  look: PadLook;
}

export interface MapPlan {
  pads: MapPad[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const topOf = (p: NetPlatformState) => p.z + (p.height ?? 0) / 2;

/** The height most of the walkable floor sits at: the top of the biggest pad. */
export function groundLevel(pads: NetPlatformState[]): number {
  let best: NetPlatformState | null = null;
  for (const p of pads) if (!best || p.width * p.depth > best.width * best.depth) best = p;
  return best ? topOf(best) : 0;
}

function lookOf(p: NetPlatformState, ground: number): PadLook {
  // Tunnels and pits: see-through, drawn over the ground that hides them.
  if (topOf(p) - ground < -1) return p.kind === 'water' ? { fill: '#2f9fc8', alpha: 0.7 } : { fill: '#0b1420', edge: '#57b6cf', alpha: 0.4 };
  if (p.kind === 'water') return { fill: '#2f7fa8', alpha: 0.9 };
  if (p.kind === 'ice') return { fill: '#a9dcec', alpha: 0.8 };
  if (p.kind === 'jumpPad') return { fill: '#22d3ee', alpha: 1 };
  if (p.kind === 'finish') return { fill: '#4ade80', alpha: 1 };
  if (p.kind === 'checkpoint') return { fill: '#a3e635', alpha: 0.7 };
  const rise = topOf(p) - ground;
  const bottom = p.z - (p.height ?? 0) / 2 - ground;
  // Roofs and decks you can walk under: see-through, so what is below still reads.
  if (bottom > 1.8) return { fill: '#8fa6bf', edge: '#c3d2e2', alpha: 0.28 };
  if (rise > 1.6) return { fill: '#c9d6e4', alpha: 1 };
  if (rise > 0.25) return { fill: '#7288a0', alpha: 1 };
  return { fill: '#34455a', alpha: 1 };
}

/** The still part of the map, lowest pads first. Moving and vanishing pads are left out. */
export function buildPlan(platforms: Iterable<NetPlatformState>): MapPlan | null {
  const all = Array.from(platforms).filter((p) => !p.motionEnabled && !p.fxControlled && p.width > 0 && p.depth > 0);
  if (!all.length) return null;
  const ground = groundLevel(all);
  const plan: MapPlan = { pads: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const p of all) {
    const yaw = p.rotYaw ?? 0;
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    const hx = (p.width * c + p.depth * s) / 2;
    const hy = (p.width * s + p.depth * c) / 2;
    plan.minX = Math.min(plan.minX, p.x - hx);
    plan.maxX = Math.max(plan.maxX, p.x + hx);
    plan.minY = Math.min(plan.minY, p.y - hy);
    plan.maxY = Math.max(plan.maxY, p.y + hy);
    plan.pads.push({ x: p.x, y: p.y, width: p.width, depth: p.depth, yaw, top: topOf(p), look: lookOf(p, ground) });
  }
  const order = (p: MapPad) => (p.top - ground < -1 ? ground + 0.1 + (p.top - ground) / 100 : p.top);
  plan.pads.sort((a, b) => order(a) - order(b));
  return plan;
}

/** A world offset as pixels on a map turned so that `yaw` points up. */
export function toMap(dx: number, dy: number, yaw: number, scale: number): [number, number] {
  return [(dx * Math.sin(yaw) - dy * Math.cos(yaw)) * scale, -(dx * Math.cos(yaw) + dy * Math.sin(yaw)) * scale];
}

/** Remembers who fired lately, from their ammo and swing counters. */
export class ShotWatch {
  private last = new Map<string, { ammo: number; seq: number; firedAt: number }>();

  update(players: Iterable<NetPlayerState>, now: number): void {
    const seen = new Set<string>();
    for (const p of players) {
      seen.add(p.sessionId);
      const ammo = p.ammoInMag ?? 0;
      const seq = p.attackSeq ?? 0;
      const was = this.last.get(p.sessionId);
      const fired = !!was && (ammo < was.ammo || seq > was.seq);
      this.last.set(p.sessionId, { ammo, seq, firedAt: fired ? now : was?.firedAt ?? -Infinity });
    }
    for (const id of this.last.keys()) if (!seen.has(id)) this.last.delete(id);
  }

  firedLately(sessionId: string, now: number): boolean {
    return now - (this.last.get(sessionId)?.firedAt ?? -Infinity) < FIRED_MS;
  }
}

/** Enemies show only while spotted: they just fired, or stand close to your side. Never while invisible. */
export function enemyShown(
  enemy: NetPlayerState,
  friends: NetPlayerState[],
  firedLately: boolean,
  range: number,
  nowEpoch: number
): boolean {
  if ((enemy.ability?.visibilityEndsAt ?? 0) > nowEpoch) return false;
  return firedLately || friends.some((f) => Math.hypot(f.x - enemy.x, f.y - enemy.y) <= range);
}

/** The named area a sim position is in: the smallest one, so a room wins over its yard. */
export function areaAt(areas: MapArea[] | undefined, simX: number, simY: number): MapArea | null {
  let best: MapArea | null = null;
  for (const a of areas ?? []) {
    if (Math.abs(simY - a.x) > a.width / 2 || Math.abs(simX - a.z) > a.depth / 2) continue;
    if (!best || a.width * a.depth < best.width * best.depth) best = a;
  }
  return best;
}
