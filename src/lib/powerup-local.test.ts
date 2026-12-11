import { describe, expect, it } from 'vitest';
import type { PowerupHost } from '@shared/powerups';
import { LocalPowerups } from './powerup-local';

const host = (): PowerupHost => ({ x: 0, y: 0, z: 0, vz: 0, health: 30, maxHealth: 100, shieldHp: 0, energy: 100, maxEnergy: 100 });

describe('LocalPowerups', () => {
  it('starts round-start buffs and expires them on the wall clock', () => {
    const lp = new LocalPowerups();
    lp.load([{ slot: 0, slug: 'speed_boost', qty: 1 }], '');
    lp.startRound(1000);
    expect(lp.mods(1001).speedMult).toBeCloseTo(1.3);
    expect(lp.mods(1000 + 60_000).speedMult).toBe(1);
    lp.tick(1000 + 60_001);
    expect(lp.asNet().powerups.get('speed_boost')).toBeUndefined();
  });
  it('uses an instant power without spending it, then honours its cooldown', () => {
    const lp = new LocalPowerups();
    lp.load([{ slot: 1, slug: 'heal_pack', qty: 1 }], '');
    const h = host();
    expect(lp.use(1, h, { aimYaw: 0 }, 0)?.ok).toBe(true);
    expect(h.health).toBe(90);
    expect(lp.use(1, h, { aimYaw: 0 }, 1000)).toBeNull();
    expect(lp.use(1, h, { aimYaw: 0 }, 20_000)?.ok).toBe(true);
    expect(lp.slots[0]!.qty).toBe(1);
  });
  it('a manual timed buff can only run once at a time', () => {
    const lp = new LocalPowerups();
    lp.load([{ slot: 0, slug: 'invisibility', qty: 2 }], '');
    expect(lp.use(0, host(), { aimYaw: 0 }, 0)?.ok).toBe(true);
    expect(lp.mods(1).invisible).toBe(true);
    expect(lp.use(0, host(), { aimYaw: 0 }, 5000)).toBeNull();
  });
  it('ignores trails and empty slots', () => {
    const lp = new LocalPowerups();
    lp.load([{ slot: 0, slug: 'trail_gold', qty: 1 }], 'trail_gold');
    expect(lp.use(0, host(), { aimYaw: 0 }, 0)).toBeNull();
    expect(lp.use(3, host(), { aimYaw: 0 }, 0)).toBeNull();
    expect(lp.asNet().trail).toBe('trail_gold');
  });
});
