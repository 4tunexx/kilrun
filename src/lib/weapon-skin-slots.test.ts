import { describe, expect, it } from 'vitest';
import { flattenEquippedSkinsMap } from '@/lib/player-skins';
import { resolveShopTab, shopSubGroups } from '@/lib/shop-catalog';
import { previewSkinEquipClash } from '@/lib/skin-equip-rules';
import { findWeaponAttachment } from '@/lib/weapons';
import {
  finishClassOfItem,
  findWeaponFinish,
  heldWeaponLook,
  weaponClassForUrl,
  weaponClassOfItem,
} from '@/lib/weapon-skin-slots';
import { WEAPON_PACK, weaponPackModelUrl } from '@shared/weapon-pack';

const config = (slot: string, url: string, design: boolean) => ({
  kind: 'player_skin',
  primarySlot: slot,
  attachments: [
    {
      id: slot,
      slot,
      customModelUrl: url,
      ...(design ? { weaponSkinDesign: { version: 1 } } : {}),
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
  ],
});

const finish = (url: string, cosmeticSlot = 'skin_weapon') => ({
  cosmeticSlot,
  cosmeticConfig: config('weapon', url, true),
});
const knife = finish('/game/weapons/knife_001.glb');
const rifle = finish('/game/weapons/rifle_001.glb');
const hat = { cosmeticSlot: 'skin_hat', cosmeticConfig: config('hat', '/x.glb', false) };

describe('weapon skin classes', () => {
  it('classifies catalog and custom weapons', () => {
    expect(weaponClassForUrl('/game/weapons/pistol_001.glb')).toBe('pistol');
    expect(weaponClassForUrl('/game/weapons/sniper_rifle_001.glb')).toBe('sniper');
    expect(weaponClassForUrl('/game/weapons/shotgun_001.glb')).toBe('shotgun');
    expect(weaponClassForUrl('/game/weapons/baseball_bat_001.glb')).toBe('melee');
    expect(weaponClassForUrl('/uploads/mystery.glb')).toBeNull();
  });

  it('sorts finishes published into the old single slot by weapon type', () => {
    expect(finishClassOfItem(knife)).toBe('melee');
    expect(finishClassOfItem(rifle)).toBe('rifle');
    expect(finishClassOfItem(hat)).toBeNull();
  });

  it('keeps a custom held weapon out of the finish slots', () => {
    const custom = {
      cosmeticSlot: 'skin_weapon',
      cosmeticConfig: config('weapon', '/game/weapons/axe_001.glb', false),
    };
    expect(finishClassOfItem(custom)).toBeNull();
    expect(weaponClassOfItem(custom)).toBe('melee');
  });

  it('wears one finish per type, none of which count as a held weapon', () => {
    const atts = flattenEquippedSkinsMap({
      skin_weapon: knife.cosmeticConfig,
      skin_weapon_rifle: rifle.cosmeticConfig,
    });
    expect(atts.map((a) => a.finishFor).sort()).toEqual(['melee', 'rifle']);
    expect(findWeaponAttachment(atts)).toBeUndefined();
    expect(findWeaponFinish(atts, '/game/weapons/rifle_001.glb')?.finishFor).toBe('rifle');
    expect(findWeaponFinish(atts, '/game/weapons/pistol_001.glb')).toBeUndefined();
  });

  it('never clashes a finish with body skins', () => {
    const body = {
      id: 'b',
      cosmeticSlot: 'skin_fullbody',
      cosmeticConfig: config('fullbody', '/x.glb', false),
      isEquipped: true,
    };
    expect(previewSkinEquipClash({ id: 'w', ...rifle }, [body]).reasons).toEqual([]);
    expect(previewSkinEquipClash(body, [{ id: 'w', ...rifle, isEquipped: true }]).itemIdsToUnequip).toEqual(
      []
    );
  });
});

describe('shop categories', () => {
  it('separates character skins from weapon skins and groups them', () => {
    expect(resolveShopTab(hat)).toBe('skins');
    expect(resolveShopTab(knife)).toBe('weapons');
    expect(resolveShopTab({ itemCategory: 'Weapon Skins' })).toBe('weapons');
    expect(shopSubGroups([hat, knife, rifle], 'weapons').map((g) => g.id)).toEqual([
      'rifle',
      'melee',
    ]);
    expect(shopSubGroups([hat, knife], 'skins').map((g) => g.id)).toEqual(['head']);
  });
});

describe('a full weapon skin', () => {
  const rifle = WEAPON_PACK.filter((w) => w.category === 'rifle').map((w) => weaponPackModelUrl(w));

  it('shows its own gun on any weapon of the same type', () => {
    expect(heldWeaponLook({ customModelUrl: rifle[1]! }, rifle[0]!)).toBe(rifle[1]);
  });

  it('leaves other weapon types and unknown models alone', () => {
    const pistol = weaponPackModelUrl(WEAPON_PACK.find((w) => w.category === 'pistol')!);
    expect(heldWeaponLook({ customModelUrl: rifle[1]! }, pistol)).toBe(pistol);
    expect(heldWeaponLook({ customModelUrl: '/uploads/x.glb' }, rifle[0]!)).toBe(rifle[0]);
    expect(heldWeaponLook(undefined, rifle[0]!)).toBe(rifle[0]);
  });
});
