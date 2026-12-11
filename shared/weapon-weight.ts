/**
 * Heavier weapons slow you down and cut your jump. Shared by the game server,
 * client prediction and Play Test so all three move the same.
 */
import { findWeaponPackDef, WEAPON_PACK, type WeaponPackDef } from './weapon-pack.js';

export interface WeaponWeight {
  /** Multiplies ground speed. */
  speed: number;
  /** Multiplies jump velocity. */
  jump: number;
  /** Share of ground speed kept while aiming or scoped. */
  aim: number;
}

/** A pistol is the baseline, so maps built before this keep their jumps. */
const NEUTRAL: WeaponWeight = { speed: 1, jump: 1, aim: 1 };

export const WEAPON_WEIGHTS: Record<string, WeaponWeight> = {
  hands: { speed: 1.1, jump: 1.03, aim: 1 },
  melee: { speed: 1.06, jump: 1.02, aim: 1 },
  pistol: NEUTRAL,
  smg: { speed: 0.96, jump: 0.98, aim: 0.95 },
  rifle: { speed: 0.91, jump: 0.95, aim: 0.85 },
  shotgun: { speed: 0.89, jump: 0.93, aim: 0.9 },
  sniper: { speed: 0.82, jump: 0.89, aim: 0.5 },
};

/** The pack weapon for an id or a model URL (Play Test hands over either). */
export function packDefFor(idOrUrl: string): WeaponPackDef | undefined {
  const direct = findWeaponPackDef(idOrUrl);
  if (direct || !idOrUrl.includes('/')) return direct;
  let path = idOrUrl.split('?')[0]!;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* keep the raw path */
  }
  return WEAPON_PACK.find((w) => path.endsWith('/' + w.file));
}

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
  const category = weaponCategory(id, kind);
  if (id === 'pack_shotgun_sawed') return 3.2; // two barrels at once
  if (category === 'sniper') return 3.5;
  if (category === 'shotgun') return 2.4;
  if (category === 'rifle') return 0.7;
  if (category === 'smg') return 0.4;
  if (category === 'melee') return 0;
  return 0.9;
}

export function weaponCategory(id: string, kind?: string | null): string {
  if (id === 'hands') return 'hands';
  return (
    packDefFor(id)?.category ??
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
              : 'pistol')
  );
}

export function weaponWeight(weaponId?: string | null, kind?: string | null): WeaponWeight {
  const id = weaponId ?? '';
  const base = WEAPON_WEIGHTS[weaponCategory(id, kind)] ?? NEUTRAL;
  const own = packDefFor(id)?.weight;
  return own ? { ...base, ...own } : base;
}
