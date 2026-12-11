import { describe, expect, it } from 'vitest';
import { testShopPool, WEAPON_PACK } from '@shared/weapon-pack';

describe('testShopPool', () => {
  it('offers the whole weapon pack', () => {
    expect(testShopPool([]).map((i) => i.id)).toEqual([...WEAPON_PACK.map((w) => w.id), 'hands']);
  });

  it('lets the map replace a pack entry and add its own', () => {
    const first = WEAPON_PACK[0]!.id;
    const pool = testShopPool([
      { id: first, damage: 999 },
      { id: 'map_only', damage: 1 },
    ]);
    expect(pool).toHaveLength(WEAPON_PACK.length + 2);
    expect(pool.find((i) => i.id === first)).toEqual({ id: first, damage: 999 });
  });
});
