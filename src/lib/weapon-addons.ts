/**
 * Weapon add-ons: cosmetic pieces that sit on a gun (sights, muzzle pieces,
 * grips, charms). They are part of a weapon skin design, so they are saved,
 * sold and equipped with it. They never change a weapon's stats.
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
] as const;
export type WeaponAddonType = (typeof WEAPON_ADDON_TYPES)[number];

export interface WeaponAddon {
  type: WeaponAddonType;
  color: string;
  /** Lenses, lights and trim. */
  accent: string;
  /** 0.6..1.6 */
  size: number;
  /** Metres towards the muzzle. */
  along: number;
  /** Metres away from the gun. */
  lift: number;
}

export interface WeaponAddonDef {
  type: WeaponAddonType;
  label: string;
  group: 'Sights' | 'Muzzle' | 'Under & side' | 'Decoration' | 'Charms';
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
];

export function weaponAddonDef(type: WeaponAddonType): WeaponAddonDef {
  return WEAPON_ADDONS.find((a) => a.type === type)!;
}

export function newAddon(type: WeaponAddonType): WeaponAddon {
  const d = weaponAddonDef(type);
  return { type, color: d.color, accent: d.accent, size: 1, along: 0, lift: 0 };
}

/** Only one sight and one muzzle piece fit at a time. */
export function toggleAddon(list: WeaponAddon[], type: WeaponAddonType): WeaponAddon[] {
  if (list.some((a) => a.type === type)) return list.filter((a) => a.type !== type);
  const group = weaponAddonDef(type).group;
  const single = group === 'Sights' || group === 'Muzzle' || group === 'Charms';
  return [...list.filter((a) => !single || weaponAddonDef(a.type).group !== group), newAddon(type)];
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
];

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

export function sanitizeWeaponAddons(raw: unknown): WeaponAddon[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: WeaponAddon[] = [];
  for (const item of raw as Partial<WeaponAddon>[]) {
    const type = WEAPON_ADDON_TYPES.find((t) => t === item?.type);
    if (!type || seen.has(type)) continue;
    seen.add(type);
    const base = newAddon(type);
    out.push({
      type,
      color: HEX.test(item.color ?? '') ? item.color! : base.color,
      accent: HEX.test(item.accent ?? '') ? item.accent! : base.accent,
      size: clamp(item.size, 0.6, 1.6, 1),
      along: clamp(item.along, -0.3, 0.3, 0),
      lift: clamp(item.lift, -0.08, 0.08, 0),
    });
  }
  return out;
}
