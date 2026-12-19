import { describe, expect, it } from 'vitest';
import { LANDING_PENALTY_MS, scatterOffset, shotAccuracy } from './shot-accuracy';

describe('shotAccuracy', () => {
  const stand = shotAccuracy({ grounded: true });
  it('crouching is the steadiest and kicks least', () => {
    const crouch = shotAccuracy({ grounded: true, crouching: true });
    expect(crouch.coneScale).toBeLessThan(stand.coneScale);
    expect(crouch.recoilScale).toBeLessThan(stand.recoilScale);
    expect(crouch.scatter).toBeLessThan(stand.scatter);
  });
  it('running is worse than standing, jumping is worst', () => {
    const run = shotAccuracy({ grounded: true, sprinting: true, moveMag: 1 });
    const air = shotAccuracy({ grounded: false });
    expect(run.scatter).toBeGreaterThan(stand.scatter);
    expect(air.scatter).toBeGreaterThan(run.scatter);
    expect(air.recoilScale).toBeGreaterThan(run.recoilScale);
  });
  it('landing throws shots, then recovers', () => {
    const fresh = shotAccuracy({ grounded: true, sinceLandMs: 0 });
    const later = shotAccuracy({ grounded: true, sinceLandMs: LANDING_PENALTY_MS / 2 });
    const done = shotAccuracy({ grounded: true, sinceLandMs: LANDING_PENALTY_MS + 1 });
    expect(fresh.scatter).toBeGreaterThan(later.scatter);
    expect(later.scatter).toBeGreaterThan(done.scatter);
    expect(done.scatter).toBe(stand.scatter);
  });
  it('scatter stays inside its disc', () => {
    for (let i = 0; i < 200; i++) {
      const o = scatterOffset(0.1);
      expect(Math.hypot(o.yaw, o.pitch / 0.8)).toBeLessThanOrEqual(0.1 + 1e-9);
    }
    expect(scatterOffset(0)).toEqual({ yaw: 0, pitch: 0 });
  });
});
