import { describe, expect, it } from 'vitest';
import { TrailEmitter, TRAIL_BACK_OFFSET, TRAIL_MAX_PARTICLES, TRAIL_SPACING, behindOf } from './powerup-trail';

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

describe('trail sits behind the body', () => {
  it('behindOf points opposite to where the body faces', () => {
    // Facing +Z (yaw 0): behind is -Z. Facing +X (yaw 90deg): behind is -X.
    expect(behindOf(0).z).toBeCloseTo(-1);
    expect(behindOf(0).x).toBeCloseTo(0);
    expect(behindOf(Math.PI / 2).x).toBeCloseTo(-1);
    expect(behindOf(Math.PI / 2).z).toBeCloseTo(0, 5);
  });

  it('is born behind the anchor, not on it, whichever way the player faces', () => {
    for (const yaw of [0, 1, 2.5, -1.2]) {
      const e = new TrailEmitter();
      e.update(0, 1, 0, 0.016, 1, yaw);
      // Walk forward, the way the body faces.
      const step = TRAIL_SPACING * 4;
      e.update(Math.sin(yaw) * step, 1, Math.cos(yaw) * step, 0.016, 1, yaw);
      expect(e.particles.length).toBeGreaterThan(0);
      for (const p of e.particles) {
        const along = p.x * Math.sin(yaw) + p.z * Math.cos(yaw); // + = ahead of the origin
        const head = step; // where the anchor ended up
        // Every particle is further back than the anchor by at least the offset.
        expect(head - along).toBeGreaterThanOrEqual(TRAIL_BACK_OFFSET - 1e-6);
        expect(p.bx).toBeCloseTo(-Math.sin(yaw));
        expect(p.bz).toBeCloseTo(-Math.cos(yaw));
        expect(p.y).toBe(1); // the anchor height is kept as given
      }
    }
  });
});
