import { describe, expect, it } from 'vitest';
import { createEmptyMap, type EditorEntity } from './map-document';
import { mapDocToSimPlatforms } from './prefab-storage';
import {
  buildBridge,
  buildCover,
  buildHordeArena,
  buildPillarRing,
  buildPlatformRun,
  buildRoom,
  buildStairs,
  buildZiggurat,
} from './structure-builders';

const ctx = { at: [10, 0, -4] as [number, number, number], layerId: 'layer' };
const platformsFor = (entities: EditorEntity[]) =>
  mapDocToSimPlatforms({ ...createEmptyMap('t', 'horde'), entities });

describe('structure builders', () => {
  it('leaves a real doorway in a room, and none when the door is 0', () => {
    const open = buildRoom(ctx, { width: 12, depth: 10, wallHeight: 3, doorWidth: 2 });
    const front = open.filter((e) => e.name.startsWith('Wall front'));
    expect(front).toHaveLength(2);
    const [left, right] = front;
    const gap =
      right!.position[0] - right!.collisionSize![0] / 2 - (left!.position[0] + left!.collisionSize![0] / 2);
    expect(gap).toBeCloseTo(2);
    expect(buildRoom(ctx, { width: 12, depth: 10, wallHeight: 3, doorWidth: 0 })).toHaveLength(5);
    expect(new Set(open.map((e) => e.groupId)).size).toBe(1);
  });

  it('keeps stair steps low enough to walk up', () => {
    const steps = buildStairs(ctx, { steps: 6, width: 3, stepHeight: 5, stepDepth: 0.5 });
    const heights = steps.map((e) => e.collisionSize![1]);
    for (let i = 1; i < heights.length; i++) expect(heights[i]! - heights[i - 1]!).toBeLessThanOrEqual(0.4001);
  });

  it('spaces platforms by the chosen gap', () => {
    const [a, b] = buildPlatformRun(ctx, { count: 3, size: 2, gap: 1.5, rise: 0.3, zigzag: 0 });
    expect(b!.position[2] - a!.position[2]).toBeCloseTo(3.5);
    expect(b!.position[1] - a!.position[1]).toBeCloseTo(0.3);
  });

  it('builds a Horde arena the server can play', () => {
    const arena = buildHordeArena(ctx, { size: 28, wallHeight: 4, enemySpawns: 6 });
    const spawns = arena.filter((e) => e.kind === 'spawn_monster');
    expect(spawns).toHaveLength(6);
    expect(arena.filter((e) => e.kind === 'start')).toHaveLength(4);
    for (const s of spawns) {
      expect(Math.abs(s.position[0] - ctx.at[0])).toBeLessThanOrEqual(12.001);
      expect(Math.abs(s.position[2] - ctx.at[2])).toBeLessThanOrEqual(12.001);
    }
    expect(platformsFor(arena).length).toBeGreaterThanOrEqual(5);
    expect(new Set(arena.map((e) => e.id)).size).toBe(arena.length);
  });
  it('stacks ziggurat tiers by a walkable step, narrowing upwards', () => {
    const tiers = buildZiggurat(ctx, { size: 12, tiers: 5, tierHeight: 0.3 });
    expect(tiers).toHaveLength(5);
    for (let i = 1; i < tiers.length; i++) {
      expect(tiers[i]!.position[1] - tiers[i - 1]!.position[1]).toBeCloseTo(0.3);
      expect(tiers[i]!.collisionSize![0]).toBeLessThan(tiers[i - 1]!.collisionSize![0]);
    }
  });

  it('puts pillars on one circle', () => {
    for (const p of buildPillarRing(ctx, { count: 8, radius: 6, height: 4, thickness: 1 })) {
      expect(Math.hypot(p.position[0] - ctx.at[0], p.position[2] - ctx.at[2])).toBeCloseTo(6);
    }
  });

  it('adds bridge rails only when asked, and always collides', () => {
    expect(buildBridge(ctx, { length: 10, width: 3, railHeight: 0 })).toHaveLength(1);
    const withRails = buildBridge(ctx, { length: 10, width: 3, railHeight: 1 });
    expect(withRails).toHaveLength(3);
    expect(platformsFor(withRails).length).toBe(3);
  });

  it('scatters the same cover every time, inside the area', () => {
    const a = buildCover(ctx, { count: 10, area: 20, maxHeight: 2 });
    const b = buildCover(ctx, { count: 10, area: 20, maxHeight: 2 });
    expect(a.map((e) => e.position)).toEqual(b.map((e) => e.position));
    for (const e of a) expect(Math.abs(e.position[0] - ctx.at[0])).toBeLessThanOrEqual(10);
  });
});
