import { describe, expect, it } from 'vitest';
import { fadeOf, ScreenFx } from './screen-fx';

const make = () => {
  let s = 5;
  return new ScreenFx(null, () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646);
};
const run = (fx: ScreenFx, seconds: number, weather?: Parameters<ScreenFx['update']>[1]) => {
  for (let t = 0; t < seconds; t += 1 / 60) fx.update(1 / 60, weather);
};

describe('screen splatter', () => {
  it('sticks, runs down and is gone after a while', () => {
    const fx = make();
    fx.splat('acid', 1);
    const big = [...fx.blobs].sort((a, b) => b.r - a.r)[0]!;
    const y = big.y;
    run(fx, 0.3);
    expect(big.y).toBeCloseTo(y, 3);
    run(fx, 2);
    expect(big.y).toBeGreaterThan(y + 0.02);
    expect(fadeOf(big)).toBeLessThanOrEqual(1);
    run(fx, 4);
    expect(fx.blobs).toHaveLength(0);
  });

  it('leaves the aim in the middle clear when it lands', () => {
    const fx = make();
    for (let i = 0; i < 30; i += 1) fx.splat('goo', 1);
    for (const b of fx.blobs.filter((it) => it.r > 0.02)) expect(Math.hypot(b.x, b.y - 0.46)).toBeGreaterThan(0.2);
    expect(fx.blobs.length).toBeLessThanOrEqual(90);
  });

  it('wets the glass in rain, and not at all when switched off', () => {
    const wet = make();
    run(wet, 2, { rain: 1, snow: 0, mist: 0 });
    expect(wet.blobs.length).toBeGreaterThan(15);
    const off = make();
    off.strength = 0;
    run(off, 2, { rain: 1, snow: 1, mist: 1 });
    off.splat('blood', 1);
    expect(off.blobs).toHaveLength(0);
  });
});
