import { describe, expect, it } from 'vitest';
import { newAddon, sanitizeWeaponAddons, toggleAddon, WEAPON_ADDON_KITS, weaponAddonDef } from './weapon-addons';
import { DEFAULT_WEAPON_SKIN_DESIGN, sanitizeWeaponSkinDesign } from './weapon-skin-design';

describe('weapon add-ons', () => {
  it('survive being saved as part of a skin', () => {
    const design = { ...DEFAULT_WEAPON_SKIN_DESIGN, paint: false, addons: [newAddon('scope'), newAddon('dice')] };
    const clean = sanitizeWeaponSkinDesign(JSON.parse(JSON.stringify(design)))!;
    expect(clean.paint).toBe(false);
    expect(clean.addons).toEqual(design.addons);
  });

  it('drops unknown and repeated pieces and clamps the fit', () => {
    const out = sanitizeWeaponAddons([
      { type: 'scope', size: 99, along: -9, color: 'red' },
      { type: 'scope' },
      { type: 'rocket' },
    ]);
    expect(out).toEqual([{ ...newAddon('scope'), size: 1.6, along: -0.3 }]);
  });

  it('keeps one sight at a time and toggles off', () => {
    const two = toggleAddon(toggleAddon([], 'reddot'), 'scope');
    expect(two.map((a) => a.type)).toEqual(['scope']);
    expect(toggleAddon(two, 'scope')).toEqual([]);
  });

  it('offers knives only pieces that suit them', () => {
    for (const kit of WEAPON_ADDON_KITS.filter((k) => k.melee)) {
      expect(kit.types.every((t) => weaponAddonDef(t).melee), kit.id).toBe(true);
    }
  });
});
