import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEAPON_PROC_ANIM,
  computeWeaponProcOffsets,
  createWeaponProcAnimState,
  resolveWeaponProcAnim,
} from './weapon-procedural-anim';

const S = DEFAULT_WEAPON_PROC_ANIM;

describe('weapon procedural anim', () => {
  it('is fully at rest when nothing was triggered', () => {
    const o = computeWeaponProcOffsets(createWeaponProcAnimState(), 10_000, 'hitscan', S);
    expect(o).toEqual({ py: 0, pz: 0, rx: 0, rz: 0 });
  });

  it('gun fire kicks back + raises muzzle, then fully recovers', () => {
    const st = { ...createWeaponProcAnimState(), fireAt: 1000 };
    const peak = computeWeaponProcOffsets(st, 1027, 'hitscan', S);
    expect(peak.pz).toBeLessThan(0);
    expect(peak.rx).toBeLessThan(0);
    expect(computeWeaponProcOffsets(st, 1000 + 151, 'hitscan', S)).toEqual({ py: 0, pz: 0, rx: 0, rz: 0 });
  });

  it('melee fire swings (roll) instead of recoil', () => {
    const st = { ...createWeaponProcAnimState(), fireAt: 0 };
    const mid = computeWeaponProcOffsets(st, 150, 'melee', S);
    expect(mid.rz).toBeLessThan(-0.5);
  });

  it('reload follows the given duration and returns to rest', () => {
    const st = { ...createWeaponProcAnimState(), reloadAt: 0, reloadMs: 2000 };
    expect(computeWeaponProcOffsets(st, 1000, 'hitscan', S).rz).toBeGreaterThan(0.3);
    expect(computeWeaponProcOffsets(st, 2001, 'hitscan', S).rz).toBe(0);
  });

  it('equip starts low and rises', () => {
    const st = { ...createWeaponProcAnimState(), equipAt: 0 };
    const start = computeWeaponProcOffsets(st, 1, 'hitscan', S).py;
    const later = computeWeaponProcOffsets(st, 300, 'hitscan', S).py;
    expect(start).toBeLessThan(later);
    expect(later).toBeLessThanOrEqual(0);
  });

  it('disabled settings produce no motion; values are clamped', () => {
    const st = { ...createWeaponProcAnimState(), fireAt: 0 };
    const off = resolveWeaponProcAnim({ enabled: false });
    expect(computeWeaponProcOffsets(st, 20, 'hitscan', off)).toEqual({ py: 0, pz: 0, rx: 0, rz: 0 });
    expect(resolveWeaponProcAnim({ fireKick: 99, reloadTilt: -5 })).toMatchObject({ fireKick: 0.3, reloadTilt: 0 });
  });
});
