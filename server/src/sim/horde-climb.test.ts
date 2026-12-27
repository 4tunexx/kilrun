import { describe, expect, it } from 'vitest';
import { astarPadPath, buildPadNavGraph } from './horde-nav';
import { leapAt, newLeap } from './horde-climb';

const floor = { x: 0, y: 0, z: 0, width: 30, depth: 30, height: 0.5 };
const ledge = { x: 8, y: 0, z: 4, width: 4, depth: 4, height: 0.5 };
const route = (pads: Parameters<typeof buildPadNavGraph>[0]) => {
  const nav = buildPadNavGraph(pads);
  return astarPadPath(nav.walkable, { x: -8, y: 0 }, { x: 8, y: 0 }, nav.heightAt, nav.links);
};

describe('reaching a raised platform', () => {
  it('cannot be walked to', () => {
    expect(route([floor, ledge])).toEqual([]);
  });

  it('can be reached off a jump pad beside it', () => {
    const pad = { x: 4.8, y: 0, z: 0.1, width: 2, depth: 2, height: 0.2, kind: 'jumpPad' };
    expect(route([floor, ledge, pad]).length).toBeGreaterThan(1);
  });

  it('can be climbed to by rope, ending on the ledge', () => {
    const leap = newLeap({ x: 5, y: 0, z: 0 }, { x: 7, y: 0, z: 4 }, 0, true);
    expect(leapAt(leap, leap.ms / 2)).toMatchObject({ x: 5, done: false });
    expect(leapAt(leap, leap.ms)).toMatchObject({ x: 7, z: 4, done: true });
  });
});
