import { describe, expect, it } from 'vitest';
import { astarPadPath, buildPadNavGraph, canStepBetween, nextNavWaypoint } from '../../server/src/sim/horde-nav';

describe('horde pad nav', () => {
  it('paths around a gap between two pads', () => {
    const pads = [
      { x: 0, y: 0, z: 0, width: 6, depth: 2 },
      { x: 8, y: 0, z: 0, width: 6, depth: 2 },
      { x: 4, y: 3, z: 0, width: 10, depth: 2 },
    ];
    const { walkable } = buildPadNavGraph(pads);
    expect(walkable.size).toBeGreaterThan(4);
    const path = astarPadPath(walkable, { x: 0, y: 0 }, { x: 8, y: 0 });
    expect(path.length).toBeGreaterThan(1);
    expect(nextNavWaypoint(path, 0, 0)).toBeTruthy();
  });
});

describe('horde nav respects height (monsters walk, they do not jump)', () => {
  const floor = (x: number, z: number) => ({ x, y: 0, z, width: 6, depth: 4 });

  it('climbs a stair run of low steps', () => {
    const g = buildPadNavGraph([floor(0, 0), floor(6, 0.5), floor(12, 1.0)]);
    expect(astarPadPath(g.walkable, { x: 0, y: 0 }, { x: 12, y: 0 }, g.heightAt).length).toBeGreaterThan(1);
  });

  it('does not path up a cliff it could never climb', () => {
    const g = buildPadNavGraph([floor(0, 0), floor(6, 5)]);
    expect(astarPadPath(g.walkable, { x: 0, y: 0 }, { x: 6, y: 0 }, g.heightAt)).toEqual([]);
    // ...but without heights (old behaviour) it would have walked straight up.
    expect(astarPadPath(g.walkable, { x: 0, y: 0 }, { x: 6, y: 0 }).length).toBeGreaterThan(1);
  });

  it('steps down off a ledge', () => {
    const g = buildPadNavGraph([floor(0, 2), floor(6, 0)]);
    expect(astarPadPath(g.walkable, { x: 0, y: 0 }, { x: 6, y: 0 }, g.heightAt).length).toBeGreaterThan(1);
  });

  it('canStepBetween limits climb and drop', () => {
    expect(canStepBetween(0, 0.6)).toBe(true);
    expect(canStepBetween(0, 1.5)).toBe(false);
    expect(canStepBetween(4, 1.5)).toBe(true);
    expect(canStepBetween(10, 0)).toBe(false);
    expect(canStepBetween(undefined, 5)).toBe(true);
  });
});
