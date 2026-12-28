import { describe, expect, it } from 'vitest';
import { firstZone } from './br-zone';

const bounds = { minX: -50, maxX: 50, minY: -40, maxY: 40 };

describe('firstZone', () => {
  it('covers half the longer side when every spawn is well inside', () => {
    expect(firstZone(bounds, [{ x: 10, y: 0 }])).toEqual({ x: 0, y: 0, radius: 50 });
  });

  it('reaches past a spawn in the corner', () => {
    expect(firstZone(bounds, [{ x: 45, y: -36 }]).radius).toBeCloseTo(Math.hypot(45, 36) + 4);
  });
});
