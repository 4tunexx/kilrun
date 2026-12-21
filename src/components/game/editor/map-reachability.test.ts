import { describe, expect, it } from 'vitest';
import { MAX_GAP, MAX_RISE, analyseReachability, type ReachPad } from './map-reachability';

const pad = (x: number, y: number, z: number, extra: Partial<ReachPad> = {}): ReachPad => ({ x, y, z, width: 4, depth: 4, kind: 'solid', ...extra });
const finish = (x: number, y: number, z: number) => ({ x, y, z, width: 1.4, depth: 1.4, height: 1.6 });
const start = (x: number, y = 0, z = 0.2) => ({ x, y, z });

describe('analyseReachability', () => {
  it('has sane limits for the movement constants', () => {
    expect(MAX_RISE).toBeGreaterThan(2.5);
    expect(MAX_RISE).toBeLessThan(6);
    expect(MAX_GAP).toBeGreaterThan(5);
    expect(MAX_GAP).toBeLessThan(20);
  });

  it('finds a path across modest gaps', () => {
    const r = analyseReachability({ pads: [pad(0, 0, 0), pad(8, 0, 0.5), pad(16, 0, 1)], start: start(0), finishes: [finish(16, 0, 1)] });
    expect(r).toMatchObject({ analysed: true, finishReachable: true, unreachablePads: 0 });
  });

  it('flags a finish behind a gap that cannot be jumped', () => {
    const r = analyseReachability({ pads: [pad(0, 0, 0), pad(40, 0, 0)], start: start(0), finishes: [finish(40, 0, 0)] });
    expect(r.finishReachable).toBe(false);
    expect(r.unreachablePads).toBe(1);
  });

  it('flags a finish on a wall too tall to climb', () => {
    const r = analyseReachability({ pads: [pad(0, 0, 0), pad(5, 0, 9)], start: start(0), finishes: [finish(5, 0, 9)] });
    expect(r.finishReachable).toBe(false);
  });

  it('lets a teleporter cross an impossible gap', () => {
    const r = analyseReachability({
      pads: [pad(0, 0, 0), pad(60, 0, 0)],
      start: start(0),
      finishes: [finish(60, 0, 0)],
      teleports: [{ x: 0, y: 0, z: 0, targetX: 60, targetY: 0, targetZ: 0.05 }],
    });
    expect(r.finishReachable).toBe(true);
  });

  it('lets a jump pad reach a higher platform', () => {
    const r = analyseReachability({
      pads: [pad(0, 0, 0, { kind: 'jumpPad', boost: 18 }), pad(6, 0, 6)],
      start: start(0),
      finishes: [finish(6, 0, 6)],
    });
    expect(r.finishReachable).toBe(true);
  });

  it('gives moving platforms their travel as extra reach', () => {
    const base = [pad(0, 0, 0), pad(MAX_GAP + 8, 0, 0, { motionPeriodMs: 4000, motionAmpX: 8 })];
    expect(analyseReachability({ pads: base, start: start(0), finishes: [finish(MAX_GAP + 8, 0, 0)] }).finishReachable).toBe(true);
    const still = [pad(0, 0, 0), pad(MAX_GAP + 8, 0, 0)];
    expect(analyseReachability({ pads: still, start: start(0), finishes: [finish(MAX_GAP + 8, 0, 0)] }).finishReachable).toBe(false);
  });

  it('does not judge when there is nothing under Start or no Finish', () => {
    expect(analyseReachability({ pads: [pad(100, 100, 0)], start: start(0), finishes: [finish(0, 0, 0)] }).analysed).toBe(false);
    expect(analyseReachability({ pads: [pad(0, 0, 0)], start: start(0), finishes: [] }).analysed).toBe(false);
  });
});
