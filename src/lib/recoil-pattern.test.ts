import { describe, expect, it } from 'vitest';
import { RecoilTracker, recoilPattern } from '@shared/recoil-pattern';

describe('recoil patterns', () => {
  it('is the same every time for one gun and different between guns', () => {
    expect(recoilPattern('pack_ar_4', 'hitscan')).toEqual(recoilPattern('pack_ar_4', 'hitscan'));
    expect(recoilPattern('pack_ar_4', 'hitscan')).not.toEqual(recoilPattern('pack_ar_2', 'hitscan'));
    expect(recoilPattern('pack_smg_2', 'hitscan')).not.toEqual(recoilPattern('pack_smg_3', 'hitscan'));
  });

  it('has no recoil for hands and blades', () => {
    expect(recoilPattern('hands', 'melee')).toEqual([{ pitch: 0, yaw: 0 }]);
    expect(recoilPattern('pack_bayonet', 'melee')).toEqual([{ pitch: 0, yaw: 0 }]);
  });

  it('climbs on every shot and the first shots of a rifle kick hardest', () => {
    const rifle = recoilPattern('pack_ar_4', 'hitscan');
    expect(rifle.length).toBeGreaterThanOrEqual(20);
    expect(rifle.every((k) => k.pitch > 0.5)).toBe(true);
    expect(rifle[0]!.pitch).toBeGreaterThan(rifle[10]!.pitch);
  });

  it('wanders sideways both ways but stays bounded', () => {
    const rifle = recoilPattern('pack_ar_4', 'hitscan');
    // Where the aim ends up after each shot of a full spray.
    let at = 0;
    const path = rifle.map((k) => (at += k.yaw));
    expect(Math.max(...path)).toBeGreaterThan(0.3);
    expect(Math.min(...path)).toBeLessThan(-0.3);
    expect(Math.max(...path.map(Math.abs))).toBeLessThan(2.5);
  });

  it('single-shot guns keep short patterns', () => {
    expect(recoilPattern('pack_sniper_3', 'hitscan').length).toBeLessThanOrEqual(4);
    expect(recoilPattern('pack_shotgun_2', 'hitscan').length).toBeLessThanOrEqual(4);
  });

  it('steps through the spray and starts over after a pause or a weapon swap', () => {
    const t = new RecoilTracker();
    const p = recoilPattern('pack_ar_4', 'hitscan');
    expect(t.next('pack_ar_4', 'hitscan', 0, 100)).toEqual(p[0]);
    expect(t.next('pack_ar_4', 'hitscan', 100, 100)).toEqual(p[1]);
    expect(t.next('pack_ar_4', 'hitscan', 200, 100)).toEqual(p[2]);
    expect(t.next('pack_ar_4', 'hitscan', 2000, 100)).toEqual(p[0]);
    t.next('pack_ar_4', 'hitscan', 2100, 100);
    expect(t.next('pack_smg_2', 'hitscan', 2200, 100)).toEqual(recoilPattern('pack_smg_2', 'hitscan')[0]);
  });
});
