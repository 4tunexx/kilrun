import { describe, expect, it } from 'vitest';
import { BARE_HANDS_ITEM, HANDS_HEAVY_MULT, HANDS_ID, testShopPool } from '@shared/weapon-pack';

const server = (file: string) => import(new URL(`../../server/src/${file}`, import.meta.url).href);

describe('bare hands', () => {
  it('are in the free test pool the server buys from', () => {
    const hands = testShopPool([]).find((item) => item.id === HANDS_ID);
    expect(hands).toMatchObject({ kind: 'melee', shopPrice: 0 });
  });

  it('pass the server weapon clean-up as a punch', async () => {
    const { sanitizeWeaponCombat } = await server('sim/loadout.js');
    expect(sanitizeWeaponCombat(BARE_HANDS_ITEM)).toMatchObject({
      kind: 'melee',
      damage: BARE_HANDS_ITEM.damage,
      range: BARE_HANDS_ITEM.range,
    });
  });

  it('allow a charged punch once per press, and only with bare hands', async () => {
    const { takeHeavyPunch, weaponPelletDamage } = await server('sim/weapon-combat.js');
    const player = {
      weaponId: HANDS_ID,
      weaponKind: 'melee',
      weaponDamage: 10,
      ability: { punchDamageMult: 1 },
    };
    expect(takeHeavyPunch(player, true, 1000)).toBe(true);
    // Held on: no second punch. Too soon after: none either.
    expect(takeHeavyPunch(player, true, 1100)).toBe(false);
    expect(takeHeavyPunch(player, false, 1200)).toBe(false);
    expect(takeHeavyPunch(player, true, 1300)).toBe(false);
    expect(takeHeavyPunch(player, false, 1400)).toBe(false);
    expect(takeHeavyPunch(player, true, 2000)).toBe(true);
    expect(weaponPelletDamage(player, true)).toBe(10 * HANDS_HEAVY_MULT);
    expect(weaponPelletDamage(player)).toBe(10);
    expect(takeHeavyPunch({ ...player, weaponId: 'pack_pistol_1', weaponKind: 'hitscan' }, true, 5000)).toBe(false);
  });
});
