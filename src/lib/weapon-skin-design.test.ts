import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEAPON_SKIN_DESIGN,
  WEAPON_SKIN_LOOKS,
  WEAPON_SKIN_PRESETS,
  sanitizeWeaponSkinDesign,
  weaponSkinDesignKey,
} from './weapon-skin-design';
import { sanitizeShopSkin, shopSkinsForMode } from '@/components/game/editor/map-document';

describe('weapon skin design', () => {
  it('round-trips presets unchanged through sanitize', () => {
    for (const p of WEAPON_SKIN_PRESETS) {
      expect(sanitizeWeaponSkinDesign(p.design)).toEqual(p.design);
    }
    const all = [...WEAPON_SKIN_PRESETS, ...WEAPON_SKIN_LOOKS];
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
    for (const p of WEAPON_SKIN_LOOKS) {
      const clean = sanitizeWeaponSkinDesign(p.design)!;
      expect(clean.addons, p.id).toEqual(p.design.addons);
      expect(clean.decals.length, p.id).toBe(p.design.decals.length);
    }
  });

  it('clamps hostile values and drops bad colors / urls', () => {
    const d = sanitizeWeaponSkinDesign({
      base: { mode: 'evil', colorA: 'red', colorB: '#00ff00', angle: 9999 },
      pattern: { type: 'nope', opacity: 5, scale: 100 },
      finish: { type: 'holo', glowIntensity: 1e9, roughness: -1 },
      decals: [
        { id: 'a', imageUrl: 'javascript:alert(1)', x: 4, size: 0, text: 'x'.repeat(100) },
        ...Array.from({ length: 30 }, (_, i) => ({ id: `d${i}` })),
      ],
      tileSize: 0,
    })!;
    expect(d.base.mode).toBe(DEFAULT_WEAPON_SKIN_DESIGN.base.mode);
    expect(d.base.colorA).toBe(DEFAULT_WEAPON_SKIN_DESIGN.base.colorA);
    expect(d.base.colorB).toBe('#00ff00');
    expect(d.base.angle).toBe(360);
    expect(d.pattern.type).toBe('none');
    expect(d.pattern.opacity).toBe(1);
    expect(d.pattern.scale).toBe(4);
    expect(d.finish.glowIntensity).toBe(5);
    expect(d.finish.roughness).toBeGreaterThan(0);
    expect(d.decals).toHaveLength(24);
    expect(d.decals[0]!.imageUrl).toBeUndefined();
    expect(d.decals[0]!.text).toHaveLength(24);
    expect(d.decals[0]!.x).toBe(1);
    expect(d.tileSize).toBeGreaterThan(0);
    expect(sanitizeWeaponSkinDesign(null)).toBeNull();
  });

  it('texture cache key ignores finish-only changes (except wear)', () => {
    const a = WEAPON_SKIN_PRESETS[0]!.design;
    const b = { ...a, finish: { ...a.finish, holoStrength: 0.1 } };
    expect(weaponSkinDesignKey(a)).toBe(weaponSkinDesignKey(b));
    const c = { ...a, finish: { ...a.finish, wear: 0.9 } };
    expect(weaponSkinDesignKey(a)).not.toBe(weaponSkinDesignKey(c));
  });
});

describe('shop skins with Skin Maker designs', () => {
  it('keeps design-only skins (no texture) and deathrun mode', () => {
    const s = sanitizeShopSkin({
      id: 'holo',
      label: 'Holo',
      shopPrice: 50,
      design: WEAPON_SKIN_PRESETS[0]!.design,
      modes: ['deathrun'],
    });
    expect(s).not.toBeNull();
    expect(s!.modes).toEqual(['deathrun']);
    expect(s!.design?.finish.type).toBe('holo');
  });

  it('still rejects skins with neither texture nor design', () => {
    expect(sanitizeShopSkin({ id: 'x', label: 'x' })).toBeNull();
  });

  it('filters skins by deathrun mode', () => {
    const doc = {
      shopSettings: {
        skins: [
          { id: 'a', label: 'A', textureUrl: '/a.png', modes: ['deathrun'], enabled: true },
          { id: 'b', label: 'B', textureUrl: '/b.png', modes: ['horde'], enabled: true },
        ],
      },
    } as unknown as Parameters<typeof shopSkinsForMode>[0];
    expect(shopSkinsForMode(doc, 'deathrun').map((s) => s.id)).toEqual(['a']);
  });
});
