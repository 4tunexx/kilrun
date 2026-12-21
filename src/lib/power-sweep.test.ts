import { describe, expect, it } from 'vitest';
import {
  activateAbility,
  defaultAbilityHostState,
  isBerserkActive,
  isFlyActive,
  isInvisibleActive,
  isUnlimitedAmmoActive,
  tickActiveAbilityTimers,
  type AbilityHost,
} from '@shared/active-abilities';
import { getActivePowerDefinitions } from '@shared/power-definitions';

const ACTIVE = ['visibility', 'fly', 'hook', 'berserk', 'bullet', 'thunder', 'backflip', 'slam'] as const;

const host = (): AbilityHost => ({
  isAlive: true, hasFinished: false, energy: 100, x: 0, y: 0, z: 0, vz: 0, aimAngle: 0, isInvisible: false, isGrounded: true,
  ability: defaultAbilityHostState(),
});

const defs = () => getActivePowerDefinitions();

describe('every active power, every level', () => {
  it('has a definition with sane numbers', () => {
    for (const key of ACTIVE) {
      const d = defs().find((x) => x.key === key);
      expect(d, key).toBeTruthy();
      expect(d!.maxLevel, key).toBeGreaterThanOrEqual(1);
    }
  });

  for (const key of ACTIVE) {
    it(`${key}: activates at each level, spends energy, starts a cooldown, then ends cleanly`, () => {
      const d = defs().find((x) => x.key === key)!;
      for (let level = 1; level <= d.maxLevel; level++) {
        const h = host();
        const before = h.energy;
        const ok = activateAbility(h, key, 1000, { [key]: level });
        expect(ok, `${key} L${level} activates`).toBe(true);
        expect(h.energy, `${key} L${level} energy`).toBeLessThanOrEqual(before);
        expect(Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(h.vz), `${key} L${level} finite`).toBe(true);
        // Second press straight away must be refused (cooldown) unless the power has none.
        const again = activateAbility(h, key, 1001, { [key]: level });
        const slotCooldown = (h.ability as unknown as Record<string, number>)[`${key === 'visibility' ? 'visibility' : key}CooldownEndsAt`];
        if (slotCooldown > 1001) expect(again, `${key} L${level} cooldown`).toBe(false);
        // Far in the future everything has ended.
        tickActiveAbilityTimers(h, 1000 + 10 * 60_000);
        expect(isFlyActive(h, 1000 + 10 * 60_000)).toBe(false);
        expect(isBerserkActive(h, 1000 + 10 * 60_000)).toBe(false);
        expect(isUnlimitedAmmoActive(h, 1000 + 10 * 60_000)).toBe(false);
        expect(isInvisibleActive(h, 1000 + 10 * 60_000)).toBe(false);
        expect(h.isInvisible, `${key} L${level} visible again`).toBe(false);
      }
    });

    it(`${key}: is refused when dead, finished, unlearned or out of energy`, () => {
      const lv = { [key]: 1 };
      expect(activateAbility({ ...host(), isAlive: false }, key, 1000, lv)).toBe(false);
      expect(activateAbility({ ...host(), hasFinished: true }, key, 1000, lv)).toBe(false);
      expect(activateAbility(host(), key, 1000, { [key]: 0 })).toBe(false);
      const cost = defs().find((x) => x.key === key)!;
      if ((cost as unknown as { energyCost?: number }).energyCost) {
        expect(activateAbility({ ...host(), energy: 0 }, key, 1000, lv)).toBe(false);
      }
    });
  }
});
