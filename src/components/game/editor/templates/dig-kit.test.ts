import { describe, expect, it } from 'vitest';
import { cutHoles, type Rect } from './dig-kit';

const size = (r: Rect) => (r[1] - r[0]) * (r[3] - r[2]);

describe('cutHoles', () => {
  it('leaves ground without holes alone', () => {
    expect(cutHoles([0, 10, 0, 10], [[20, 30, 0, 5]])).toEqual([[0, 10, 0, 10]]);
  });

  it('covers everything but the holes, without overlaps', () => {
    const holes: Rect[] = [[2, 4, 2, 4], [3, 6, 7, 9], [-5, 1, 5, 6]];
    const left = cutHoles([0, 10, 0, 10], holes);
    expect(left.reduce((n, r) => n + size(r), 0)).toBeCloseTo(100 - 4 - 6 - 1);
    for (const r of left) for (const h of holes) expect(r[0] < h[1] && r[1] > h[0] && r[2] < h[3] && r[3] > h[2]).toBe(false);
  });
});
