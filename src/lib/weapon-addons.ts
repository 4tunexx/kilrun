/**
 * Weapon add-ons: cosmetic pieces that sit on a gun (sights, muzzle pieces,
 * grips, charms, effects). They are part of a weapon skin design, so they are
 * saved, sold and equipped with it. They never change a weapon's stats. Every
 * placed piece can be moved, turned, stretched, recoloured and animated.
 */

export const WEAPON_ADDON_TYPES = [
  'reddot',
  'holosight',
  'scope',
  'suppressor',
  'brake',
  'bayonet',
  'foregrip',
  'bipod',
  'drum',
  'flashlight',
  'laser',
  'shells',
  'neon',
  'spikes',
  'dice',
  'star',
  'skull',
  'heart',
  'coin',
  'bullet',
  'dogtag',
  'crystal',
  'moon',
  'bell',
  'gem',
  'wings',
  'horns',
  'chain',
  'fire',
  'smoke',
  'sparks',
  'aura',
  'frost',
  'drip',
] as const;
export type WeaponAddonType = (typeof WEAPON_ADDON_TYPES)[number];

export const WEAPON_ADDON_ANIMS = ['none', 'spin', 'pulse', 'float', 'swing', 'rainbow'] as const;
export type WeaponAddonAnim = (typeof WEAPON_ADDON_ANIMS)[number];

/** Most pieces one skin can carry. */
export const MAX_WEAPON_ADDONS = 40;

type Vec3 = [number, number, number];

export interface WeaponAddon {
  /** Unique on this skin, so the same piece can be fitted twice. */
  id: string;
  type: WeaponAddonType;
  color: string;
  /** Lenses, lights and trim. */
  accent: string;
  /** 0.2..4 */
  size: number;
  /** Metres towards the muzzle. */
  along: number;
  /** Metres away from the surface it sits on. */
  lift: number;
  /** Extra shift in metres: [forward, up, side]. */
  move: Vec3;
  /** Degrees. */
  turn: Vec3;
  /** Per-axis stretch on top of size. */
  stretch: Vec3;
  /** 0 = as built; higher lights the whole piece up. */
  glow: number;
  anim: WeaponAddonAnim;
  speed: number;
  /** A second copy on the other side of the gun. */
  mirror: boolean;
}

export interface WeaponAddonDef {
  type: WeaponAddonType;
  label: string;
  group: 'Sights' | 'Muzzle' | 'Under & side' | 'Decoration' | 'Charms' | 'Effects';
  color: string;
  accent: string;
  /** Makes sense on a knife, bat or axe. */
  melee?: boolean;
}

const def = (
  type: WeaponAddonType,
  label: string,
  group: WeaponAddonDef['group'],
  color: string,
  accent: string,
  melee?: boolean
): WeaponAddonDef => ({ type, label, group, color, accent, melee });

export const WEAPON_ADDONS: WeaponAddonDef[] = [
  def('reddot', 'Red dot', 'Sights', '#1f232b', '#ff3b3b'),
  def('holosight', 'Holo sight', 'Sights', '#2b3038', '#3ee6c1'),
  def('scope', 'Long scope', 'Sights', '#1c1f26', '#5aa9ff'),
  def('suppressor', 'Suppressor', 'Muzzle', '#23262d', '#8d97a5'),
  def('brake', 'Muzzle brake', 'Muzzle', '#4b515b', '#c9a227'),
  def('bayonet', 'Bayonet', 'Muzzle', '#c3cad3', '#3a2a1c'),
  def('foregrip', 'Foregrip', 'Under & side', '#23262d', '#e8862a'),
  def('bipod', 'Bipod', 'Under & side', '#343a44', '#1c1f26'),
  def('drum', 'Drum magazine', 'Under & side', '#2c3037', '#c9a227'),
  def('flashlight', 'Flashlight', 'Under & side', '#1f232b', '#fff1b8'),
  def('laser', 'Laser', 'Under & side', '#2b3038', '#ff2d55'),
  def('shells', 'Shell holder', 'Under & side', '#2b2118', '#d8343a'),
  def('neon', 'Neon rails', 'Decoration', '#16181d', '#22d3ee', true),
  def('spikes', 'Spikes', 'Decoration', '#8b939e', '#d9d2c0', true),
  def('dice', 'Lucky dice', 'Charms', '#f4f4f5', '#d8343a', true),
  def('star', 'Gold star', 'Charms', '#f2b824', '#fff1b8', true),
  def('skull', 'Skull tag', 'Charms', '#e8e2d0', '#6b7280', true),
  def('heart', 'Heart', 'Charms', '#e0243a', '#f7c8cf', true),
  def('coin', 'Lucky coin', 'Charms', '#d9a521', '#fff1b8', true),
  def('bullet', 'Bullet', 'Charms', '#c9a227', '#8b939e', true),
  def('dogtag', 'Dog tags', 'Charms', '#b9c0c9', '#6b7280', true),
  def('crystal', 'Crystal', 'Charms', '#7ad7ff', '#e6f7ff', true),
  def('moon', 'Crescent moon', 'Charms', '#d8dde6', '#8d97a5', true),
  def('bell', 'Bell', 'Charms', '#c9902c', '#3a2a1c', true),
  def('gem', 'Set gem', 'Decoration', '#d0162f', '#c9a227', true),
  def('wings', 'Wings', 'Decoration', '#e8e2d0', '#d8343a', true),
  def('horns', 'Horns', 'Decoration', '#2b2118', '#d8343a', true),
  def('chain', 'Chain wrap', 'Decoration', '#8b939e', '#4b515b', true),
  def('fire', 'Fire', 'Effects', '#ff5a1f', '#ffd257', true),
  def('smoke', 'Smoke', 'Effects', '#5b6270', '#1c1f26', true),
  def('sparks', 'Sparks', 'Effects', '#7dd3fc', '#ffffff', true),
  def('aura', 'Aura', 'Effects', '#a855f7', '#f0abfc', true),
  def('frost', 'Frost', 'Effects', '#bfe9ff', '#ffffff', true),
  def('drip', 'Blood drip', 'Effects', '#8f0b17', '#d0162f', true),
];

export function weaponAddonDef(type: WeaponAddonType): WeaponAddonDef {
  return WEAPON_ADDONS.find((a) => a.type === type)!;
}

function freshId(type: string, taken: readonly { id: string }[]): string {
  let n = 1;
  while (taken.some((a) => a.id === `${type}-${n}`)) n += 1;
  return `${type}-${n}`;
}

export function newAddon(type: WeaponAddonType, taken: readonly { id: string }[] = []): WeaponAddon {
  const d = weaponAddonDef(type);
  return {
    id: freshId(type, taken),
    type,
    color: d.color,
    accent: d.accent,
    size: 1,
    along: 0,
    lift: 0,
    move: [0, 0, 0],
    turn: [0, 0, 0],
    stretch: [1, 1, 1],
    glow: 0,
    anim: d.group === 'Charms' ? 'swing' : 'none',
    speed: 1,
    mirror: type === 'neon' || type === 'wings',
  };
}

/** Another piece on the gun; the list is unchanged once it is full. */
export function addAddon(list: WeaponAddon[], type: WeaponAddonType): WeaponAddon[] {
  return list.length >= MAX_WEAPON_ADDONS ? list : [...list, newAddon(type, list)];
}

/** A copy of one piece, set slightly forward so it can be seen. */
export function copyAddon(list: WeaponAddon[], id: string): WeaponAddon[] {
  const from = list.find((a) => a.id === id);
  if (!from || list.length >= MAX_WEAPON_ADDONS) return list;
  const copy = { ...structuredClone(from), id: freshId(from.type, list), along: Math.min(1, from.along + 0.06) };
  return [...list, copy];
}

/** A whole set, each piece with its own id. */
export function kitAddons(types: readonly WeaponAddonType[]): WeaponAddon[] {
  return types.reduce<WeaponAddon[]>(addAddon, []);
}

/** Ready-made sets to start from. */
export const WEAPON_ADDON_KITS: { id: string; label: string; types: WeaponAddonType[]; melee?: boolean }[] = [
  { id: 'tactical', label: 'Tactical', types: ['reddot', 'suppressor', 'foregrip'] },
  { id: 'marksman', label: 'Marksman', types: ['scope', 'suppressor', 'bipod'] },
  { id: 'assault', label: 'Assault', types: ['holosight', 'brake', 'foregrip', 'drum'] },
  { id: 'nightops', label: 'Night ops', types: ['holosight', 'suppressor', 'laser', 'flashlight'] },
  { id: 'trench', label: 'Trench', types: ['bayonet', 'shells', 'skull'] },
  { id: 'neonkit', label: 'Neon', types: ['reddot', 'neon', 'star'] },
  { id: 'raider', label: 'Raider', types: ['spikes', 'skull'], melee: true },
  { id: 'lucky', label: 'Lucky', types: ['neon', 'dice'], melee: true },
  { id: 'inferno', label: 'On fire', types: ['holosight', 'fire', 'skull'] },
  { id: 'bloodrite', label: 'Blood rite', types: ['bayonet', 'horns', 'drip', 'gem', 'skull'] },
  { id: 'stormkit', label: 'Storm', types: ['reddot', 'neon', 'sparks', 'crystal'] },
  { id: 'hellblade', label: 'Hell blade', types: ['horns', 'fire', 'chain'], melee: true },
];

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

const vec = (v: unknown, lo: number, hi: number, fallback: number): Vec3 => {
  const list = Array.isArray(v) ? v : [];
  return [0, 1, 2].map((k) => clamp(list[k], lo, hi, fallback)) as Vec3;
};

export function sanitizeWeaponAddons(raw: unknown): WeaponAddon[] {
  if (!Array.isArray(raw)) return [];
  const out: WeaponAddon[] = [];
  for (const item of raw as Partial<WeaponAddon>[]) {
    if (out.length >= MAX_WEAPON_ADDONS) break;
    const type = WEAPON_ADDON_TYPES.find((t) => t === item?.type);
    if (!type) continue;
    const base = newAddon(type, out);
    const id = typeof item.id === 'string' && /^[a-z0-9-]{1,32}$/i.test(item.id) ? item.id : base.id;
    out.push({
      id: out.some((a) => a.id === id) ? base.id : id,
      type,
      color: HEX.test(item.color ?? '') ? item.color! : base.color,
      accent: HEX.test(item.accent ?? '') ? item.accent! : base.accent,
      size: clamp(item.size, 0.2, 4, 1),
      along: clamp(item.along, -1, 1, 0),
      lift: clamp(item.lift, -0.5, 0.5, 0),
      move: vec(item.move, -1, 1, 0),
      turn: vec(item.turn, -360, 360, 0),
      stretch: vec(item.stretch, 0.2, 4, 1),
      glow: clamp(item.glow, 0, 4, 0),
      anim: WEAPON_ADDON_ANIMS.find((a) => a === item.anim) ?? base.anim,
      speed: clamp(item.speed, 0.2, 4, 1),
      mirror: typeof item.mirror === 'boolean' ? item.mirror : base.mirror,
    });
  }
  return out;
}
