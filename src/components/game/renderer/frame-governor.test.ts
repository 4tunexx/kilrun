import { describe, expect, it } from 'vitest';
import { FrameGovernor } from './frame-governor';

/** Plays `seconds` of frames whose length depends on the current resolution. */
function play(g: FrameGovernor, seconds: number, ms: (scale: number) => number) {
  for (let t = 0; t < seconds * 1000; ) {
    const dt = ms(g.scale);
    g.frame(dt);
    t += dt;
  }
}

describe('frame governor', () => {
  it('leaves a smooth game at full resolution', () => {
    const g = new FrameGovernor();
    play(g, 60, () => 16.7);
    expect(g.scale).toBe(1);
  });

  it('lowers the resolution when the graphics card is too slow, no further than needed', () => {
    const g = new FrameGovernor();
    play(g, 20, (s) => 28 * s * s);
    expect(g.scale).toBeLessThan(1);
    expect(28 * g.scale ** 2).toBeLessThan(21.1);
    expect(g.scale).toBeGreaterThan(0.6);
  });

  it('takes the step back when it does not help', () => {
    const g = new FrameGovernor();
    play(g, 20, () => 33);
    expect(g.scale).toBe(1);
  });

  it('gets sharp again when there is room', () => {
    const g = new FrameGovernor();
    play(g, 15, (s) => 40 * s * s);
    expect(g.scale).toBeLessThan(1);
    play(g, 180, () => 12);
    expect(g.scale).toBe(1);
  });

  it('ignores pauses', () => {
    const g = new FrameGovernor();
    for (let i = 0; i < 50; i++) expect(g.frame(900)).toBe(false);
  });
});
