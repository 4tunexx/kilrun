import { describe, expect, it } from 'vitest';
import { TrailEmitter, TRAIL_MAX_PARTICLES, TRAIL_SPACING } from './powerup-trail';

describe('TrailEmitter', () => {
  it('drops a particle every TRAIL_SPACING metres along the path', () => {
    const e = new TrailEmitter();
    e.update(0, 0, 0, 0.016, 1);
    e.update(TRAIL_SPACING * 5 + 0.01, 0, 0, 0.016, 1);
    expect(e.particles).toHaveLength(5);
    expect(e.particles[0]!.x).toBeGreaterThan(0);
  });
  it('stands still without leaving a trail', () => {
    const e = new TrailEmitter();
    for (let i = 0; i < 20; i += 1) e.update(1, 1, 1, 0.016, 1);
    expect(e.particles).toHaveLength(0);
  });
  it('does not streak across the map after a teleport', () => {
    const e = new TrailEmitter();
    e.update(0, 0, 0, 0.016, 1);
    e.update(30, 0, 0, 0.016, 1);
    expect(e.particles).toHaveLength(0);
  });
  it('ages particles out and caps the buffer', () => {
    const e = new TrailEmitter();
    let x = 0;
    for (let i = 0; i < 400; i += 1) {
      x += 0.5;
      e.update(x, 0, 0, 0.001, 1);
    }
    expect(e.particles.length).toBeLessThanOrEqual(TRAIL_MAX_PARTICLES);
    e.update(x, 0, 0, 5, 1);
    expect(e.particles).toHaveLength(0);
  });
});
