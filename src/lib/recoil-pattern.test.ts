import { describe, expect, it } from 'vitest';
import { RecoilTracker, recoilPattern } from '@shared/recoil-pattern';
import { WEAPON_PACK } from '@shared/weapon-pack';

const automatics = WEAPON_PACK.filter((w) => w.kind === 'hitscan' && (w.category === 'rifle' || w.category === 'smg'));

describe('recoil patterns', () => {
  it('is the same every time for one gun and different between guns', () => {
    expect(recoilPattern('pack_ar_4', 'hitscan')).toEqual(recoilPattern('pack_ar_4', 'hitscan'));
    expect(recoilPattern('pack_ar_4', 'hitscan')).not.toEqual(recoilPattern('pack_ar_2', 'hitscan'));
    expect(recoilPattern('pack_smg_2', 'hitscan')).not.toEqual(recoilPattern('pack_smg_3', 'hitscan'));
  });

  it('gives every automatic weapon its own spray', () => {
    expect(automatics.length).toBeGreaterThan(4);
    const seen = new Set(automatics.map((w) => JSON.stringify(recoilPattern(w.id, 'hitscan'))));
    expect(seen.size).toBe(automatics.length);
  });

  it('has no recoil for hands and blades', () => {
    expect(recoilPattern('hands', 'melee')).toEqual([{ pitch: 0, yaw: 0 }]);
    expect(recoilPattern('pack_bayonet', 'melee')).toEqual([{ pitch: 0, yaw: 0 }]);
  });

  it('starts clean, then climbs harder, then lifts less', () => {
    for (const w of automatics) {
      const p = recoilPattern(w.id, 'hitscan');
      expect(p.length).toBeGreaterThanOrEqual(20);
      // First shot is a light kick with almost no sideways.
      expect(p[0]!.pitch).toBeLessThan(0.45);
      expect(Math.abs(p[0]!.yaw)).toBeLessThan(0.1);
      // Somewhere in the first third the climb is stronger than the opening.
      expect(Math.max(...p.slice(0, 16).map((k) => k.pitch))).toBeGreaterThan(0.75);
      // The tail kicks the barrel up less than the peak.
      const peak = Math.max(...p.map((k) => k.pitch));
      const tail = p.slice(-8).reduce((s, k) => s + k.pitch, 0) / 8;
      expect(tail).toBeLessThan(peak);
    }
  });

  it('goes mostly vertical first and sideways later', () => {
    for (const w of automatics) {
      const p = recoilPattern(w.id, 'hitscan');
      const sideways = (from: number, to: number) =>
        p.slice(from, to).reduce((s, k) => s + Math.abs(k.yaw), 0) / (to - from);
      expect(sideways(0, 8)).toBeLessThan(sideways(16, 30));
    }
  });

  it('wanders sideways both ways but stays bounded', () => {
    for (const w of automatics) {
      let at = 0;
      const path = recoilPattern(w.id, 'hitscan').map((k) => (at += k.yaw));
      expect(Math.max(...path.map(Math.abs))).toBeLessThan(3.5);
    }
    let at = 0;
    const path = recoilPattern('pack_ar_4', 'hitscan').map((k) => (at += k.yaw));
    expect(Math.max(...path) - Math.min(...path)).toBeGreaterThan(0.4);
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
