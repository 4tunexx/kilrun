import { describe, expect, it } from 'vitest';
import { addAddon, copyAddon, MAX_WEAPON_ADDONS, newAddon, sanitizeWeaponAddons, WEAPON_ADDON_KITS, weaponAddonDef } from './weapon-addons';
import { DEFAULT_WEAPON_SKIN_DESIGN, sanitizeWeaponSkinDesign } from './weapon-skin-design';

describe('weapon add-ons', () => {
  it('survive being saved as part of a skin', () => {
    const design = { ...DEFAULT_WEAPON_SKIN_DESIGN, paint: false, addons: [newAddon('scope'), newAddon('dice')] };
    const clean = sanitizeWeaponSkinDesign(JSON.parse(JSON.stringify(design)))!;
    expect(clean.paint).toBe(false);
    expect(clean.addons).toEqual(design.addons);
  });

  it('drops unknown pieces and clamps the fit', () => {
    const out = sanitizeWeaponAddons([{ type: 'scope', size: 99, along: -9, color: 'red' }, { type: 'rocket' }]);
    expect(out).toEqual([{ ...newAddon('scope'), size: 4, along: -1 }]);
  });

  it('allows the same piece many times, each with its own id', () => {
    const three = addAddon(addAddon(addAddon([], 'dice'), 'dice'), 'scope');
    expect(new Set(three.map((a) => a.id)).size).toBe(3);
    const copied = copyAddon(three, 'scope-1');
    expect(copied).toHaveLength(4);
    expect(copied[3]!.id).toBe('scope-2');
    const clean = sanitizeWeaponAddons([{ type: 'dice', id: 'x' }, { type: 'dice', id: 'x' }]);
    expect(new Set(clean.map((a) => a.id)).size).toBe(2);
  });

  it('stops at the limit', () => {
    let list = addAddon([], 'star');
    for (let i = 0; i < 60; i++) list = addAddon(list, 'star');
    expect(list).toHaveLength(MAX_WEAPON_ADDONS);
    expect(sanitizeWeaponAddons([...list, newAddon('dice')])).toHaveLength(MAX_WEAPON_ADDONS);
  });

  it('offers knives only pieces that suit them', () => {
    for (const kit of WEAPON_ADDON_KITS.filter((k) => k.melee)) {
      expect(kit.types.every((t) => weaponAddonDef(t).melee), kit.id).toBe(true);
    }
  });
});
