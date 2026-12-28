import { describe, expect, it } from 'vitest';
import { createKillZoom, FULL_WIND_HITS, hitWind, killZoomStrength } from './kill-zoom';

const peak = (combo: number) => {
  const zoom = createKillZoom();
  zoom.kick(combo);
  let fov = 0;
  for (let i = 0; i < 20; i += 1) fov = Math.max(fov, zoom.update(1 / 60).fov);
  return fov;
};

describe('kill zoom', () => {
  it('does nothing until a kill, and goes back to nothing after', () => {
    const zoom = createKillZoom();
    expect(zoom.update(1 / 60)).toEqual({ fov: 0, boom: 1, roll: 0 });
    zoom.kick(3);
    for (let i = 0; i < 60; i += 1) zoom.update(1 / 60);
    const end = zoom.update(1 / 60);
    expect(end.fov).toBeCloseTo(0);
    expect(end.boom).toBeCloseTo(1);
    expect(end.roll).toBeCloseTo(0);
  });

  it('zooms harder for faster kills, up to a limit', () => {
    expect(peak(1)).toBeLessThan(5);
    expect(peak(2)).toBeGreaterThan(peak(1));
    expect(peak(5)).toBeGreaterThan(peak(2));
    expect(killZoomStrength(50)).toBe(1);
  });

  it('winds up with every hit in a row, holds, then lets go', () => {
    const zoom = createKillZoom();
    const steps: number[] = [];
    for (let hits = 1; hits <= FULL_WIND_HITS; hits += 1) {
      zoom.hit(hits);
      let s = zoom.update(0);
      for (let i = 0; i < 20; i += 1) s = zoom.update(1 / 60);
      steps.push(s.fov);
    }
    expect(steps[0]).toBe(0);
    for (let i = 2; i < steps.length; i += 1) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    let end = zoom.update(0);
    expect(Math.abs(end.roll)).toBeGreaterThan(0.03);
    for (let i = 0; i < 360; i += 1) end = zoom.update(1 / 60);
    expect(end.fov).toBeCloseTo(0, 1);
    expect(end.boom).toBeCloseTo(1, 1);
    expect(hitWind(500)).toBe(1);
  });

  it('never jumps back when a second kill lands mid-zoom', () => {
    const zoom = createKillZoom();
    zoom.kick(2);
    for (let i = 0; i < 9; i += 1) zoom.update(1 / 60);
    const before = zoom.update(1 / 60).fov;
    zoom.kick(3);
    expect(zoom.update(1 / 60).fov).toBeGreaterThanOrEqual(before - 0.01);
  });
});
