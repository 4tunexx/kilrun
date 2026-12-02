import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isWeaponPackModelUrl,
  packWeaponFor,
  packWeaponUrl,
  RETIRED_WEAPON_ALIASES,
  WEAPON_PACK,
  weaponPackModelUrl,
} from '@shared/weapon-pack';
import { weaponSfxFamily } from '@shared/sound-events';
import { parseSkinConfig } from '@/lib/player-skins';
import {
  applyDynamicWeaponDefinitions,
  CATALOG_WEAPONS,
  catalogWeaponUrl,
  resetToStaticWeaponDefinitions,
  SHOP_PRESET_TO_CATALOG,
} from '@/lib/weapon-catalog';
import { ensureShopSettings, weaponDefAttachment, DEFAULT_WEAPON_DEF, type MapDocument } from '@/components/game/editor/map-document';

describe('the weapon pack is the only weapon set', () => {
  it('has a model file for every weapon', () => {
    for (const w of WEAPON_PACK) {
      expect(existsSync(join(process.cwd(), 'public/game/weapons/Weapons', w.file)), w.file).toBe(true);
    }
  });

  it('serves only pack models from the catalog and shop presets', () => {
    expect(CATALOG_WEAPONS.every((w) => isWeaponPackModelUrl(w.modelUrl))).toBe(true);
    for (const id of Object.values(SHOP_PRESET_TO_CATALOG)) expect(catalogWeaponUrl(id)).toBeTruthy();
  });

  it('points every retired weapon, upload and old URL at a pack weapon', () => {
    for (const id of Object.keys(RETIRED_WEAPON_ALIASES)) {
      expect(WEAPON_PACK.some((w) => w.id === packWeaponFor(id).id)).toBe(true);
    }
    expect(packWeaponFor('/game/weapons/sniper_rifle_001.glb').id).toBe('pack_sniper_1');
    expect(packWeaponFor('data:model/gltf-binary;base64,xx', 'melee').id).toBe('pack_bayonet');
    expect(packWeaponUrl('https://x.test/game/weapons/pistol_001.glb')).toBe(
      'https://x.test' + weaponPackModelUrl('Pistol/Pistol_1.fbx')
    );
  });

  it('ignores database rows for retired weapons', () => {
    applyDynamicWeaponDefinitions([
      { id: 'pistol_001', label: 'Old', modelUrl: '/game/weapons/pistol_001.glb', kind: 'hitscan', combat: {}, modes: ['horde'], gripHint: '' },
    ]);
    expect(CATALOG_WEAPONS.some((w) => w.id === 'pistol_001')).toBe(false);
    expect(CATALOG_WEAPONS).toHaveLength(WEAPON_PACK.length);
    resetToStaticWeaponDefinitions();
  });

  it('upgrades saved maps and owned skins', () => {
    const doc = {
      shopSettings: {
        items: [
          { id: 'rifle_001', label: 'Rifle', kind: 'hitscan', modelUrl: '/game/weapons/rifle_001.glb', modes: ['horde'], enabled: true },
          { id: 'knife_001', label: 'Knife', kind: 'melee', modes: ['horde'], enabled: true },
          { id: 'axe_001', label: 'Axe', kind: 'melee', modes: ['horde'], enabled: true },
        ],
      },
    } as unknown as MapDocument;
    const items = ensureShopSettings(doc).items;
    expect(items.map((i) => i.id).sort()).toEqual(['pack_ar_4', 'pack_bayonet']);
    expect(items.every((i) => isWeaponPackModelUrl(i.modelUrl))).toBe(true);

    const held = weaponDefAttachment({ ...DEFAULT_WEAPON_DEF, model: 'weapon-sword' });
    expect(isWeaponPackModelUrl(held?.customModelUrl)).toBe(true);

    const skin = parseSkinConfig({
      primarySlot: 'weapon',
      attachments: [{ id: 'weapon', slot: 'weapon', customModelUrl: '/game/weapons/shotgun_001.glb' }],
    });
    expect(skin?.attachments[0]?.customModelUrl).toBe(weaponPackModelUrl('Shotgun/Shotgun_2.fbx'));
  });

  it('gives every pack weapon a sound family', () => {
    for (const w of WEAPON_PACK) {
      expect(weaponSfxFamily(w.id), w.id).toBeTruthy();
      expect(weaponSfxFamily(weaponPackModelUrl(w)), w.file).toBeTruthy();
    }
  });
});
