/**
 * Which body animation set a held weapon uses. Derived from the model so shop
 * buys, skins and map weapons all match without extra authoring; the Weapon
 * Editor (per map) and Admin → weapon catalog (global) can override it.
 */
import { WEAPON_PACK, weaponPackModelUrl } from './weapon-pack.js';

export type WeaponStance = 'unarmed' | 'pistol' | 'rifle' | 'melee';
export type WeaponStanceSetting = WeaponStance | 'auto';

export const WEAPON_STANCE_OPTIONS: { id: WeaponStanceSetting; label: string }[] = [
  { id: 'auto', label: 'Auto (from model)' },
  { id: 'pistol', label: 'Pistol — one-hand / sidearm' },
  { id: 'rifle', label: 'Rifle — two-hand long gun' },
  { id: 'melee', label: 'Melee — knife / blade' },
  { id: 'unarmed', label: 'None — keep unarmed animations' },
];

function stanceForPackCategory(category: string): WeaponStance {
  if (category === 'melee') return 'melee';
  // SMGs are short two-handed guns held out front, closest to the pistol set.
  if (category === 'pistol' || category === 'smg') return 'pistol';
  return 'rifle';
}

export function resolveWeaponStance(input: {
  modelUrl?: string | null;
  /** melee | hitscan | cosmetic */
  kind?: string | null;
  override?: WeaponStanceSetting | null;
}): WeaponStance {
  const { override, kind } = input;
  if (override && override !== 'auto') return override;
  const url = (input.modelUrl ?? '').split('?')[0]!;
  if (url) {
    const pack = WEAPON_PACK.find((w) => url.endsWith(weaponPackModelUrl(w)));
    if (pack) return stanceForPackCategory(pack.category);
    const file = url.split('/').pop()!.toLowerCase();
    if (/pistol|revolver|handgun|smg|submachine/.test(file)) return 'pistol';
    if (/rifle|shotgun|sniper|bullpup|carbine|musket|bazooka|launcher/.test(file)) return 'rifle';
    if (/knife|bayonet|dagger|sword|axe|bat|stick|hammer|club|blade/.test(file)) return 'melee';
  }
  if (kind === 'melee') return 'melee';
  if (kind === 'hitscan') return 'rifle';
  return 'unarmed';
}
