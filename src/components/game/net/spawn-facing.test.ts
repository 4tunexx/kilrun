import { describe, expect, it } from 'vitest';
import { facingOnSpawn } from './spawn-facing';

const spawns = [{ x: -30, y: 0 }, { x: 30, y: 0 }];

describe('facingOnSpawn', () => {
  it('faces the arena from both ends, on joining and on every new round', () => {
    expect(facingOnSpawn(null, { x: -30, y: 0 }, spawns)).toBeCloseTo(0);
    expect(Math.abs(facingOnSpawn({ x: 2, y: 3 }, { x: 30, y: 0 }, spawns)!)).toBeCloseTo(Math.PI);
  });

  it('never turns someone who is just playing', () => {
    expect(facingOnSpawn({ x: 29.8, y: 0 }, { x: 30, y: 0 }, spawns)).toBeNull();
    expect(facingOnSpawn({ x: -20, y: 0 }, { x: 10, y: 0 }, spawns)).toBeNull();
    expect(facingOnSpawn(null, { x: 0, y: 0 }, [])).toBeNull();
  });
});
