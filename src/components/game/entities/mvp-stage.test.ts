import { describe, expect, it } from 'vitest';
import { MAX_ON_STAGE, showShot, stageSpot } from './mvp-stage';

describe('MVP stage', () => {
  it('keeps the MVP alone in front and nobody inside anybody else', () => {
    const spots = Array.from({ length: MAX_ON_STAGE }, (_, i) => stageSpot(i));
    for (const [i, a] of spots.entries()) {
      if (i) expect(a.z).toBeLessThan(spots[0]!.z - 1);
      for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.75);
    }
  });
  it('swings in from the side, then closes in, and backs off for narrow screens', () => {
    expect(showShot(0, 3, 1.7).position.x).toBeGreaterThan(3);
    expect(Math.abs(showShot(2, 3, 1.7).position.x)).toBeLessThan(1);
    expect(showShot(8, 3, 1.7).position.z).toBeLessThan(showShot(2, 3, 1.7).position.z);
    expect(showShot(3, 3, 0.5).position.z).toBeGreaterThan(showShot(3, 3, 1.7).position.z);
  });
});
