import { describe, expect, it } from 'vitest';
import { canSee } from './line-of-sight';

const floor = { x: 0, y: 0, z: 0, width: 40, depth: 40, height: 1 };
const wall = (height: number) => ({ x: 5, y: 0, z: height, width: 0.5, depth: 6, height });
const me = { x: 0, y: 0, z: 0 };
const them = { x: 10, y: 0, z: 0 };

describe('line of sight', () => {
  it('is clear over an open floor and blocked by a wall', () => {
    expect(canSee([floor], me, them)).toBe(true);
    expect(canSee([floor, wall(3)], me, them)).toBe(false);
  });

  it('sees a head over low cover, and round the end of a wall', () => {
    expect(canSee([floor, wall(1)], me, them)).toBe(true);
    expect(canSee([floor, wall(3)], me, { x: 10, y: 14, z: 0 })).toBe(true);
  });

  it('passes through an opened door and follows a turned wall', () => {
    expect(canSee([{ ...wall(3), open: true }], me, them)).toBe(true);
    const aside = [{ ...me, y: 1.5 }, { ...them, y: 1.5 }] as const;
    expect(canSee([wall(3)], ...aside)).toBe(false);
    expect(canSee([{ ...wall(3), rotYaw: Math.PI / 2 }], ...aside)).toBe(true);
  });
});
