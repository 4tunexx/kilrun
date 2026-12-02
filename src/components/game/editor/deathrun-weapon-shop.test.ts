import { describe, expect, it } from 'vitest';
import { shopItemsForMode } from './map-document';
import { WEAPON_PACK, weaponPackModelUrl, isWeaponPackModelUrl } from '@shared/weapon-pack';

describe('deathrun weapon shop', () => {
  it('falls back to the FBX weapon pack when the map has no deathrun items', () => {
    const items = shopItemsForMode(null, 'deathrun');
    expect(items.map((i) => i.id)).toEqual(WEAPON_PACK.map((p) => p.id));
    for (const it of items) {
      const pack = WEAPON_PACK.find((p) => p.id === it.id)!;
      expect(it.shopPrice).toBe(pack.shopPrice);
      expect(it.modelUrl).toBe(weaponPackModelUrl(pack));
      expect(isWeaponPackModelUrl(it.modelUrl)).toBe(true);
    }
  });

  it('URL-encodes pack folders with spaces', () => {
    const smg = WEAPON_PACK.find((p) => p.id === 'pack_smg_2')!;
    expect(weaponPackModelUrl(smg)).toBe('/game/weapons/Weapons/Submachine%20Gun/SubmachineGun_2.fbx');
  });

  it('uses map-authored deathrun items when present', () => {
    const doc = {
      shopSettings: {
        items: [
          { id: 'pack_pistol_1', label: 'P', kind: 'hitscan', shopPrice: 5, enabled: true, modes: ['deathrun'] },
          { id: 'rifle_001', label: 'R', kind: 'hitscan', shopPrice: 5, enabled: true, modes: ['horde'] },
        ],
      },
    } as unknown as Parameters<typeof shopItemsForMode>[0];
    expect(shopItemsForMode(doc, 'deathrun').map((i) => i.id)).toEqual(['pack_pistol_1']);
  });

  it('does not change horde/competitive filtering for deathrun-only items', () => {
    const ids = shopItemsForMode(null, 'horde').map((i) => i.id);
    expect(ids).toContain('pack_pistol_1');
  });
});
