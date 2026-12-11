/**
 * Heavier weapons slow you down and cut your jump. Shared by the game server,
 * client prediction and Play Test so all three move the same.
 */
import { findWeaponPackDef } from './weapon-pack.js';

export interface WeaponWeight {
  /** Multiplies ground speed. */
  speed: number;
  /** Multiplies jump velocity. */
  jump: number;
}

/** A pistol is the baseline, so maps built before this keep their jumps. */
const NEUTRAL: WeaponWeight = { speed: 1, jump: 1 };

export const WEAPON_WEIGHTS: Record<string, WeaponWeight> = {
  hands: { speed: 1.1, jump: 1.03 },
  melee: { speed: 1.06, jump: 1.02 },
  pistol: NEUTRAL,
  smg: { speed: 0.96, jump: 0.98 },
  rifle: { speed: 0.91, jump: 0.95 },
  shotgun: { speed: 0.89, jump: 0.93 },
  sniper: { speed: 0.82, jump: 0.89 },
};

/**
 * How hard each shot throws the view up, as a multiple of the map's recoil
 * setting (2° by default). Autos kick little but stack; bolt rifles jump.
 */
export function weaponKick(weaponId?: string | null, kind?: string | null): number {
  const id = weaponId ?? '';
  if (id === 'hands' || kind === 'melee') return 0;
  if (/revolver/i.test(id)) return 2;
  if (id === 'pack_sniper_5') return 4.5; // heavy sniper
  if (id === 'pack_sniper_3') return 3; // marksman
  if (id === 'pack_sniper_4') return 2.5; // scout
  const weight = weaponWeight(id, kind);
  if (weight === WEAPON_WEIGHTS.sniper) return 3.5;
  if (weight === WEAPON_WEIGHTS.shotgun) return 2.4;
  if (weight === WEAPON_WEIGHTS.rifle) return 0.7;
  if (weight === WEAPON_WEIGHTS.smg) return 0.4;
  if (weight === WEAPON_WEIGHTS.melee) return 0;
  return 0.9;
}

export function weaponWeight(weaponId?: string | null, kind?: string | null): WeaponWeight {
  const id = weaponId ?? '';
  if (id === 'hands') return WEAPON_WEIGHTS.hands!;
  const category =
    findWeaponPackDef(id)?.category ??
    (/sniper/i.test(id)
      ? 'sniper'
      : /shot/i.test(id)
        ? 'shotgun'
        : /smg/i.test(id)
          ? 'smg'
          : /rifle|bullpup|carbine|ar_/i.test(id)
            ? 'rifle'
            : /knife|fists|sword|axe|bayonet/i.test(id) || kind === 'melee'
              ? 'melee'
              : 'pistol');
  return WEAPON_WEIGHTS[category] ?? NEUTRAL;
}
