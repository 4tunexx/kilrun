/**
 * Weapon Skin Maker — design document.
 *
 * A skin is a small JSON recipe (not a baked texture), so it stays tiny in map
 * documents / shop payloads and renders identically in the editor preview and
 * in a live match via `applyWeaponSkinDesign()` (weapon-skin-material.ts).
 *
 * Mapping is triplanar in object space, so a design works on ANY weapon mesh —
 * including the FBX pack, whose meshes have no authored UV skin layout.
 */

import { kitAddons, sanitizeWeaponAddons, type WeaponAddon, type WeaponAddonType } from './weapon-addons';
import { WEAPON_STICKERS } from './weapon-stickers';

export const WEAPON_SKIN_FINISHES = [
  'matte',
  'gloss',
  'metallic',
  'chrome',
  'foil',
  'holo',
  'pearl',
  'glow',
  'glitter',
] as const;
export type WeaponSkinFinish = (typeof WEAPON_SKIN_FINISHES)[number];

export const WEAPON_SKIN_PATTERNS = [
  'none',
  'camo',
  'digital',
  'tiger',
  'stripes',
  'hex',
  'carbon',
  'marble',
  'dots',
  'circuit',
  'waves',
  'checker',
  'flames',
  'scales',
] as const;
export type WeaponSkinPattern = (typeof WEAPON_SKIN_PATTERNS)[number];

export type WeaponSkinDecal = {
  id: string;
  /** Uploaded image URL, or empty when `text` is used. */
  imageUrl?: string;
  text?: string;
  color: string;
  /** 0..1 texture space centre. */
  x: number;
  y: number;
  /** Fraction of texture width. */
  size: number;
  rotation: number;
  opacity: number;
  /** Decal pixels also glow (emissive). */
  glow: boolean;
};

export type WeaponSkinDesign = {
  version: 1;
  /** False keeps the gun's own colours (an add-ons only skin). */
  paint?: boolean;
  /** Pieces that sit on the gun. */
  addons?: WeaponAddon[];
  base: {
    mode: 'solid' | 'gradient' | 'radial';
    colorA: string;
    colorB: string;
    angle: number;
  };
  pattern: {
    type: WeaponSkinPattern;
    color: string;
    color2: string;
    opacity: number;
    scale: number;
    rotation: number;
    seed: number;
    /** Pattern lines glow (emissive mask). */
    glow: boolean;
  };
  decals: WeaponSkinDecal[];
  finish: {
    type: WeaponSkinFinish;
    metalness: number;
    roughness: number;
    /** Keep the model's own part shading (wood/metal/grip) under the paint. */
    preserveParts: number;
    /** Holographic rainbow strength / speed / band density. */
    holoStrength: number;
    holoSpeed: number;
    holoScale: number;
    /** Thin-film iridescence (foil / pearl). */
    iridescence: number;
    glowColor: string;
    glowIntensity: number;
    /** Glow breathing speed (0 = steady). */
    pulse: number;
    sparkle: number;
    /** Pattern scroll speed (animated skins). */
    scroll: number;
    /** Edge wear / battle-scarred amount. */
    wear: number;
  };
  /** World size of one texture tile on the weapon (metres). */
  tileSize: number;
};

export const DEFAULT_WEAPON_SKIN_DESIGN: WeaponSkinDesign = {
  version: 1,
  base: { mode: 'gradient', colorA: '#1e293b', colorB: '#0ea5e9', angle: 35 },
  pattern: {
    type: 'hex',
    color: '#38bdf8',
    color2: '#0f172a',
    opacity: 0.55,
    scale: 1,
    rotation: 0,
    seed: 7,
    glow: false,
  },
  decals: [],
  finish: {
    type: 'metallic',
    metalness: 0.6,
    roughness: 0.35,
    preserveParts: 0.35,
    holoStrength: 0,
    holoSpeed: 0.4,
    holoScale: 1,
    iridescence: 0,
    glowColor: '#38bdf8',
    glowIntensity: 0,
    pulse: 0,
    sparkle: 0,
    scroll: 0,
    wear: 0,
  },
  tileSize: 0.35,
};

/** Finish presets — clicking a finish applies these physical defaults. */
export const FINISH_DEFAULTS: Record<WeaponSkinFinish, Partial<WeaponSkinDesign['finish']>> = {
  matte: { metalness: 0, roughness: 0.85, holoStrength: 0, iridescence: 0, sparkle: 0 },
  gloss: { metalness: 0.05, roughness: 0.12, holoStrength: 0, iridescence: 0, sparkle: 0 },
  metallic: { metalness: 0.65, roughness: 0.32, holoStrength: 0, iridescence: 0, sparkle: 0 },
  chrome: { metalness: 1, roughness: 0.04, holoStrength: 0, iridescence: 0, sparkle: 0 },
  foil: { metalness: 0.95, roughness: 0.12, holoStrength: 0.25, iridescence: 1, sparkle: 0.25 },
  holo: { metalness: 0.7, roughness: 0.15, holoStrength: 0.9, holoSpeed: 0.6, iridescence: 0.5, sparkle: 0.4 },
  pearl: { metalness: 0.2, roughness: 0.25, holoStrength: 0.1, iridescence: 0.8, sparkle: 0.1 },
  glow: { metalness: 0.3, roughness: 0.4, glowIntensity: 1.6, pulse: 0.8 },
  glitter: { metalness: 0.75, roughness: 0.3, sparkle: 1, holoStrength: 0.15 },
};

export type WeaponSkinPreset = { id: string; label: string; design: WeaponSkinDesign };

/** Most stickers one skin can carry. */
export const MAX_WEAPON_STICKERS = 24;

function preset(
  id: string,
  label: string,
  base: Partial<WeaponSkinDesign['base']>,
  pattern: Partial<WeaponSkinDesign['pattern']>,
  finishType: WeaponSkinFinish,
  finish: Partial<WeaponSkinDesign['finish']> = {}
): WeaponSkinPreset {
  const d = DEFAULT_WEAPON_SKIN_DESIGN;
  return {
    id,
    label,
    design: {
      ...d,
      base: { ...d.base, ...base },
      pattern: { ...d.pattern, ...pattern },
      decals: [],
      finish: { ...d.finish, ...FINISH_DEFAULTS[finishType], type: finishType, ...finish },
    },
  };
}

/** Starter looks so authors never begin from a blank canvas. */
export const WEAPON_SKIN_PRESETS: WeaponSkinPreset[] = [
  preset('holo_prism', 'Holo Prism', { mode: 'gradient', colorA: '#a5b4fc', colorB: '#f0abfc' }, { type: 'hex', color: '#ffffff', opacity: 0.25 }, 'holo'),
  preset('gold_foil', 'Gold Foil', { mode: 'gradient', colorA: '#fde68a', colorB: '#b45309' }, { type: 'marble', color: '#fff7d6', opacity: 0.35 }, 'foil'),
  preset('neon_circuit', 'Neon Circuit', { mode: 'solid', colorA: '#050816' }, { type: 'circuit', color: '#22d3ee', opacity: 0.95, glow: true }, 'glow', { glowColor: '#22d3ee', glowIntensity: 2.2 }),
  preset('arctic_camo', 'Arctic Camo', { mode: 'solid', colorA: '#e2e8f0' }, { type: 'camo', color: '#94a3b8', color2: '#475569', opacity: 0.9 }, 'matte'),
  preset('jungle_digital', 'Jungle Digital', { mode: 'solid', colorA: '#3f6212' }, { type: 'digital', color: '#1a2e05', color2: '#65a30d', opacity: 0.9 }, 'matte'),
  preset('carbon_red', 'Carbon Red', { mode: 'solid', colorA: '#111827' }, { type: 'carbon', color: '#ef4444', opacity: 0.35 }, 'gloss'),
  preset('chrome_mirror', 'Mirror Chrome', { mode: 'gradient', colorA: '#f8fafc', colorB: '#94a3b8' }, { type: 'none' }, 'chrome'),
  preset('tiger_fury', 'Tiger Fury', { mode: 'solid', colorA: '#f97316' }, { type: 'tiger', color: '#0c0a09', opacity: 0.95 }, 'gloss'),
  preset('inferno', 'Inferno', { mode: 'gradient', colorA: '#7f1d1d', colorB: '#f59e0b', angle: 90 }, { type: 'flames', color: '#fde047', color2: '#dc2626', opacity: 0.85, glow: true }, 'glow', { glowColor: '#f97316', glowIntensity: 1.4, scroll: 0.25 }),
  preset('pearl_dream', 'Pearl Dream', { mode: 'radial', colorA: '#fdf2f8', colorB: '#c7d2fe' }, { type: 'waves', color: '#ffffff', opacity: 0.3 }, 'pearl'),
  preset('galaxy_glitter', 'Galaxy Glitter', { mode: 'radial', colorA: '#312e81', colorB: '#020617' }, { type: 'dots', color: '#e0e7ff', opacity: 0.6 }, 'glitter'),
  preset('dragon_scale', 'Dragon Scale', { mode: 'gradient', colorA: '#064e3b', colorB: '#34d399' }, { type: 'scales', color: '#022c22', opacity: 0.7 }, 'foil', { iridescence: 0.7 }),
  preset('comic_pop', 'Comic Pop', { mode: 'gradient', colorA: '#ffd23f', colorB: '#ff7a1a', angle: 90 }, { type: 'dots', color: '#d61f3a', opacity: 0.85 }, 'matte'),
  preset('bandit_rust', 'Bandit Rust', { mode: 'gradient', colorA: '#8a5a34', colorB: '#4a2c1a' }, { type: 'camo', color: '#c96f2f', color2: '#2d1a10', opacity: 0.6 }, 'matte', { wear: 0.8 }),
  preset('hazard', 'Hazard Stripes', { mode: 'solid', colorA: '#f2b705' }, { type: 'stripes', color: '#17181c', opacity: 0.95, rotation: 45 }, 'matte', { wear: 0.35 }),
  preset('candy', 'Candy Cane', { mode: 'solid', colorA: '#fff5f5' }, { type: 'stripes', color: '#d6203a', opacity: 0.95, rotation: 30 }, 'gloss'),
  preset('ocean', 'Deep Ocean', { mode: 'gradient', colorA: '#0b2a4a', colorB: '#17b3c4', angle: 90 }, { type: 'waves', color: '#bff6ff', opacity: 0.55 }, 'gloss'),
  preset('racer', 'Racer', { mode: 'solid', colorA: '#e7eaee' }, { type: 'checker', color: '#15161a', opacity: 0.95 }, 'gloss'),
  preset('bubblegum', 'Bubblegum', { mode: 'radial', colorA: '#ff9fce', colorB: '#ff4f9a' }, { type: 'dots', color: '#ffffff', opacity: 0.7 }, 'gloss'),
  preset('desert', 'Desert Camo', { mode: 'solid', colorA: '#d3b483' }, { type: 'camo', color: '#a37a48', color2: '#6e5230', opacity: 0.9 }, 'matte'),
  preset('blueprint', 'Blueprint', { mode: 'solid', colorA: '#12407a' }, { type: 'circuit', color: '#e6f2ff', opacity: 0.8 }, 'matte'),
  preset('lava', 'Lava Rock', { mode: 'solid', colorA: '#1a1210' }, { type: 'marble', color: '#ff5a1f', opacity: 0.95, glow: true }, 'glow', { glowColor: '#ff5a1f', glowIntensity: 2, pulse: 0.6 }),
];

type PieceTweak = [WeaponAddonType, Partial<WeaponAddon>?];

/** A finished look: paint, fitted pieces and stickers together. */
function look(
  base: WeaponSkinPreset,
  pieces: PieceTweak[],
  stickers: [string, number, number, number, number?][] = []
): WeaponSkinPreset {
  const addons = kitAddons(pieces.map(([type]) => type)).map((a, i) => ({ ...a, ...pieces[i]![1] }));
  const decals: WeaponSkinDecal[] = stickers.map(([id, x, y, size, rotation], i) => ({
    id: `look_${i}`,
    imageUrl: WEAPON_STICKERS.find((s) => s.id === id)!.url,
    color: '#ffffff',
    x,
    y,
    size,
    rotation: rotation ?? 0,
    opacity: 1,
    glow: false,
  }));
  return { ...base, design: { ...base.design, addons, decals } };
}

/** Whole skins to publish as they are or take apart. */
export const WEAPON_SKIN_LOOKS: WeaponSkinPreset[] = [
  look(
    preset('red_blood', 'Red Blood', { mode: 'gradient', colorA: '#14060a', colorB: '#a30d18', angle: 70 }, { type: 'marble', color: '#e0243a', opacity: 0.55 }, 'gloss'),
    [['drip', { glow: 0.6 }], ['drip', { along: -0.25 }], ['horns', { color: '#1a0c0e', size: 0.8 }], ['gem', { glow: 1.6 }], ['skull', { color: '#e8e2d0' }]],
    [['blood', 0.42, 0.55, 0.26], ['claws', 0.68, 0.55, 0.2, -20]]
  ),
  look(
    preset('hellfire', 'Hellfire', { mode: 'gradient', colorA: '#120604', colorB: '#7a1d06', angle: 90 }, { type: 'flames', color: '#ffb02e', color2: '#c2260a', opacity: 0.8, glow: true }, 'glow', { glowColor: '#ff5a1f', glowIntensity: 1.2, scroll: 0.3 }),
    [['fire', { size: 1.2 }], ['fire', { along: -0.3 }], ['holosight', { accent: '#ff8a1f' }], ['neon', { accent: '#ff5a1f' }], ['horns']],
    [['flame', 0.4, 0.5, 0.22]]
  ),
  look(
    preset('frostbite', 'Frostbite', { mode: 'gradient', colorA: '#e6f7ff', colorB: '#2f7fb8', angle: 20 }, { type: 'hex', color: '#ffffff', opacity: 0.45 }, 'pearl'),
    [['frost'], ['crystal', { glow: 2 }], ['reddot', { color: '#dbeafe', accent: '#38bdf8' }], ['suppressor', { color: '#cfe8f7', accent: '#38bdf8' }], ['neon', { accent: '#7ad7ff' }]]
  ),
  look(
    preset('toxic', 'Toxic', { mode: 'solid', colorA: '#111a07' }, { type: 'circuit', color: '#b6e51d', opacity: 0.9, glow: true }, 'glow', { glowColor: '#b6e51d', glowIntensity: 1.8 }),
    [['smoke', { color: '#8fbf1a', accent: '#2c3d07' }], ['neon', { accent: '#b6e51d', anim: 'pulse' }], ['drum', { accent: '#b6e51d', glow: 1 }], ['drip', { color: '#8fbf1a', accent: '#d7ff4a' }]],
    [['biohazard', 0.4, 0.55, 0.2]]
  ),
  look(
    preset('royal_gold', 'Royal Gold', { mode: 'gradient', colorA: '#fde68a', colorB: '#a8710b' }, { type: 'marble', color: '#fff7d6', opacity: 0.3 }, 'foil'),
    [['scope', { color: '#3a2a10', accent: '#f2b824' }], ['wings', { color: '#f2b824', accent: '#d0162f', glow: 0.8 }], ['coin'], ['star', { glow: 1 }], ['sparks', { color: '#ffd257' }]],
    [['crown', 0.45, 0.55, 0.2]]
  ),
  look(
    preset('void', 'Void', { mode: 'radial', colorA: '#2a0a4a', colorB: '#05020c' }, { type: 'dots', color: '#c4b5fd', opacity: 0.6, glow: true }, 'holo'),
    [['aura', { size: 1.3 }], ['crystal', { color: '#a855f7', glow: 2.5, anim: 'spin' }], ['gem', { color: '#a855f7', glow: 2, anim: 'rainbow' }], ['neon', { accent: '#a855f7' }], ['moon', { glow: 1.2 }]],
    [['eye', 0.42, 0.55, 0.18]]
  ),
  look(
    preset('comic_hero', 'Comic Hero', { mode: 'gradient', colorA: '#1f5fd6', colorB: '#123a8c', angle: 90 }, { type: 'dots', color: '#5aa9ff', opacity: 0.6 }, 'matte'),
    [['star', { size: 1.2 }], ['reddot', { color: '#d6203a', accent: '#ffd23f' }], ['foregrip', { color: '#d6203a', accent: '#ffd23f' }], ['brake', { color: '#ffd23f', accent: '#d6203a' }]],
    [['bolt', 0.4, 0.55, 0.22], ['star', 0.68, 0.55, 0.16]]
  ),
  look(
    preset('bone_reaper', 'Bone Reaper', { mode: 'gradient', colorA: '#e8dfc6', colorB: '#9a8c6c' }, { type: 'marble', color: '#5a4b33', opacity: 0.55 }, 'matte', { wear: 0.4 }),
    [['skull', { size: 1.4 }], ['spikes', { color: '#efe7cf' }], ['chain'], ['horns', { color: '#efe7cf' }], ['smoke', { color: '#3b4a3a', accent: '#121712' }]],
    [['skull', 0.42, 0.55, 0.22], ['fangs', 0.68, 0.55, 0.18]]
  ),
  look(
    preset('wasteland', 'Wasteland', { mode: 'gradient', colorA: '#a3622e', colorB: '#5b3318' }, { type: 'stripes', color: '#f2b705', opacity: 0.55, rotation: 45 }, 'matte', { wear: 0.9 }),
    [['drum'], ['shells'], ['chain'], ['bullet'], ['dogtag'], ['flashlight']],
    [['target', 0.4, 0.55, 0.18], ['claws', 0.7, 0.55, 0.18, 15]]
  ),
  look(
    preset('sakura', 'Sakura', { mode: 'gradient', colorA: '#ffe3ee', colorB: '#ff8fb8', angle: 60 }, { type: 'waves', color: '#ffffff', opacity: 0.5 }, 'pearl'),
    [['heart', { color: '#ff5a93' }], ['bell'], ['moon'], ['sparks', { color: '#ffc2d8', accent: '#ffffff' }], ['neon', { accent: '#ff8fb8' }]],
    [['heart', 0.42, 0.55, 0.18]]
  ),
  look(
    preset('storm', 'Stormbreaker', { mode: 'gradient', colorA: '#141c30', colorB: '#33508a', angle: 70 }, { type: 'tiger', color: '#8fe9ff', opacity: 0.8, glow: true }, 'glow', { glowColor: '#8fe9ff', glowIntensity: 1.8, pulse: 1.4 }),
    [['sparks', { color: '#8fe9ff', accent: '#ffffff' }], ['aura', { color: '#4aa3ff', accent: '#d8f5ff' }], ['laser', { accent: '#8fe9ff' }], ['crystal', { glow: 2, anim: 'float' }]],
    [['bolt', 0.42, 0.55, 0.24]]
  ),
  look(
    preset('high_roller', 'High Roller', { mode: 'solid', colorA: '#12151c' }, { type: 'checker', color: '#8e1526', opacity: 0.8 }, 'gloss'),
    [['dice', { size: 1.3 }], ['coin'], ['scope', { color: '#1a1c22', accent: '#f2b824' }], ['gem', { glow: 1 }], ['neon', { accent: '#f2b824' }]],
    [['ace', 0.42, 0.55, 0.24], ['one', 0.7, 0.55, 0.14]]
  ),
];

const HEX = /^#[0-9a-f]{6}$/i;
function color(v: unknown, fallback: string): string {
  return typeof v === 'string' && HEX.test(v) ? v : fallback;
}
function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function pick<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Clamp/normalise an untrusted design (map docs, shop payloads, store config). */
export function sanitizeWeaponSkinDesign(raw: unknown): WeaponSkinDesign | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<WeaponSkinDesign>;
  const d = DEFAULT_WEAPON_SKIN_DESIGN;
  const b = (o.base ?? {}) as Partial<WeaponSkinDesign['base']>;
  const p = (o.pattern ?? {}) as Partial<WeaponSkinDesign['pattern']>;
  const f = (o.finish ?? {}) as Partial<WeaponSkinDesign['finish']>;
  const decals = Array.isArray(o.decals) ? o.decals.slice(0, MAX_WEAPON_STICKERS) : [];
  return {
    version: 1,
    ...(o.paint === false ? { paint: false } : {}),
    ...(o.addons?.length ? { addons: sanitizeWeaponAddons(o.addons) } : {}),
    base: {
      mode: pick(b.mode, ['solid', 'gradient', 'radial'] as const, d.base.mode),
      colorA: color(b.colorA, d.base.colorA),
      colorB: color(b.colorB, d.base.colorB),
      angle: num(b.angle, -360, 360, d.base.angle),
    },
    pattern: {
      type: pick(p.type, WEAPON_SKIN_PATTERNS, 'none'),
      color: color(p.color, d.pattern.color),
      color2: color(p.color2, d.pattern.color2),
      opacity: num(p.opacity, 0, 1, d.pattern.opacity),
      scale: num(p.scale, 0.25, 4, 1),
      rotation: num(p.rotation, -360, 360, 0),
      seed: Math.floor(num(p.seed, 0, 9999, 7)),
      glow: !!p.glow,
    },
    decals: decals
      .filter((x): x is WeaponSkinDecal => !!x && typeof x === 'object')
      .map((x, i) => ({
        id: typeof x.id === 'string' && x.id ? x.id.slice(0, 40) : `decal_${i}`,
        imageUrl:
          typeof x.imageUrl === 'string' && x.imageUrl && !x.imageUrl.startsWith('javascript:')
            ? // A picture stored in the skin itself must not be cut short.
              x.imageUrl.slice(0, x.imageUrl.startsWith('data:image/') ? 600_000 : 2048)
            : undefined,
        text: typeof x.text === 'string' ? x.text.slice(0, 24) : undefined,
        color: color(x.color, '#ffffff'),
        x: num(x.x, 0, 1, 0.5),
        y: num(x.y, 0, 1, 0.5),
        size: num(x.size, 0.03, 1, 0.25),
        rotation: num(x.rotation, -360, 360, 0),
        opacity: num(x.opacity, 0, 1, 1),
        glow: !!x.glow,
      })),
    finish: {
      type: pick(f.type, WEAPON_SKIN_FINISHES, d.finish.type),
      metalness: num(f.metalness, 0, 1, d.finish.metalness),
      roughness: num(f.roughness, 0.02, 1, d.finish.roughness),
      preserveParts: num(f.preserveParts, 0, 1, d.finish.preserveParts),
      holoStrength: num(f.holoStrength, 0, 1.5, 0),
      holoSpeed: num(f.holoSpeed, 0, 3, d.finish.holoSpeed),
      holoScale: num(f.holoScale, 0.2, 5, 1),
      iridescence: num(f.iridescence, 0, 1, 0),
      glowColor: color(f.glowColor, d.finish.glowColor),
      glowIntensity: num(f.glowIntensity, 0, 5, 0),
      pulse: num(f.pulse, 0, 4, 0),
      sparkle: num(f.sparkle, 0, 1.5, 0),
      scroll: num(f.scroll, -2, 2, 0),
      wear: num(f.wear, 0, 1, 0),
    },
    tileSize: num(o.tileSize, 0.1, 3, d.tileSize),
  };
}

/** Stable cache key — identical designs share one generated texture. */
export function weaponSkinDesignKey(design: WeaponSkinDesign): string {
  const { base, pattern, decals, tileSize } = design;
  return JSON.stringify({ base, pattern, decals, tileSize, wear: design.finish.wear });
}

export function cloneWeaponSkinDesign(design: WeaponSkinDesign): WeaponSkinDesign {
  return JSON.parse(JSON.stringify(design)) as WeaponSkinDesign;
}
