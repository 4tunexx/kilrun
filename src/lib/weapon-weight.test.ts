import { describe, expect, it } from 'vitest';
import { weaponKick, weaponWeight } from '@shared/weapon-weight';

describe('weapon weight', () => {
  it('is fastest bare handed and slowest with a sniper', () => {
    const order = ['hands', 'pack_bayonet', 'pistol', 'smg', 'pack_ar_4', 'shotgun', 'pack_sniper_1'];
    const speeds = order.map((id) => weaponWeight(id).speed);
    expect(speeds).toEqual([...speeds].sort((a, b) => b - a));
    expect(weaponWeight('pack_sniper_1').jump).toBeLessThan(1);
  });

  it('kicks hardest with the heavy sniper and not at all with a blade', () => {
    expect(weaponKick('pack_sniper_5')).toBeGreaterThan(weaponKick('pack_sniper_1'));
    expect(weaponKick('pack_sniper_1')).toBeGreaterThan(weaponKick('shotgun'));
    expect(weaponKick('pack_ar_4')).toBeGreaterThan(weaponKick('smg'));
    expect(weaponKick('pack_bayonet', 'melee')).toBe(0);
  });

  it('leaves an unknown or empty hand at the normal speed', () => {
    expect(weaponWeight('', 'hitscan')).toEqual({ speed: 1, jump: 1 });
  });
});
