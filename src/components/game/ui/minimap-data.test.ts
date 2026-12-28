import { describe, expect, it } from 'vitest';
import type { NetPlatformState, NetPlayerState } from '../net/types';
import { areaAt, buildPlan, enemyShown, FIRED_MS, ShotWatch, toMap } from './minimap-data';

const pad = (o: Partial<NetPlatformState>): NetPlatformState =>
  ({ id: 'p', kind: 'solid', x: 0, y: 0, z: -0.25, width: 40, depth: 20, height: 0.5, ...o }) as NetPlatformState;
const player = (o: Partial<NetPlayerState>) => ({ sessionId: 'a', x: 0, y: 0, ...o }) as NetPlayerState;

describe('buildPlan', () => {
  it('covers the whole map, floor first, roofs see-through', () => {
    const plan = buildPlan([pad({ z: 3.2, width: 6, depth: 6 }), pad({}), pad({ x: 5, z: 1.5, width: 1, depth: 8, height: 3 })])!;
    expect([plan.minX, plan.maxX, plan.minY, plan.maxY]).toEqual([-20, 20, -10, 10]);
    expect(plan.pads.map((p) => p.top)).toEqual([0, 3, 3.45]);
    expect(plan.pads.map((p) => p.look.alpha < 1)).toEqual([false, false, true]);
  });

  it('leaves out moving platforms and handles an empty map', () => {
    expect(buildPlan([pad({ motionEnabled: true })])).toBeNull();
  });
});

describe('toMap', () => {
  it.each([0, 1, 2.5, -2])('puts what is ahead at the top and the right-hand side right (yaw %f)', (yaw) => {
    const [ax, ay] = toMap(Math.cos(yaw), Math.sin(yaw), yaw, 10);
    expect(ax).toBeCloseTo(0);
    expect(ay).toBeCloseTo(-10);
    // Screen right in the game is (sin yaw, -cos yaw) in sim space.
    const [rx, ry] = toMap(Math.sin(yaw), -Math.cos(yaw), yaw, 10);
    expect(rx).toBeCloseTo(10);
    expect(ry).toBeCloseTo(0);
  });
});

describe('enemies on the map', () => {
  it('shows one who fires, for a moment', () => {
    const watch = new ShotWatch();
    watch.update([player({ ammoInMag: 30 })], 0);
    expect(watch.firedLately('a', 0)).toBe(false);
    watch.update([player({ ammoInMag: 29 })], 100);
    expect(watch.firedLately('a', 200)).toBe(true);
    watch.update([player({ ammoInMag: 30 })], 300);
    expect(watch.firedLately('a', 100 + FIRED_MS)).toBe(false);
  });

  it('shows one near a teammate, but never an invisible one', () => {
    const near = player({ x: 5 });
    const far = player({ x: 50 });
    expect(enemyShown(near, [player({})], false, 10, 0)).toBe(true);
    expect(enemyShown(far, [player({})], false, 10, 0)).toBe(false);
    expect(enemyShown({ ...near, ability: { visibilityEndsAt: 99 } } as NetPlayerState, [player({})], true, 10, 50)).toBe(false);
  });
});

it('names the smallest area you stand in', () => {
  const areas = [
    { name: 'Yard', x: 0, z: 0, width: 40, depth: 40 },
    { name: 'Office', x: 10, z: 5, width: 6, depth: 6 },
  ];
  expect(areaAt(areas, 5, 10)?.name).toBe('Office');
  expect(areaAt(areas, -5, 10)?.name).toBe('Yard');
  expect(areaAt(areas, 90, 0)).toBeNull();
});
