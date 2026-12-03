/**
 * Procedural weapon motion — fire recoil / melee swing, reload, equip draw.
 *
 * Most weapon meshes (the whole FBX pack and the original GLBs) ship with no
 * animation clips, so without this they sat frozen in the hand. These curves
 * are layered on the weapon holder ONLY when the weapon has no authored clip
 * for that action. Shared by ThreeCharacter (live match) and the Weapon
 * Editor preview so authors tune exactly what players see.
 *
 * Offsets are in the holder's parent (character body) space: +Z forward,
 * +Y up. Negative rotation.x raises the muzzle.
 */

export type WeaponProcAnimSettings = {
  enabled: boolean;
  /** Gun: kick-back distance (m) per shot. */
  fireKick: number;
  /** Gun: muzzle climb per shot (degrees). */
  fireRise: number;
  /** Melee: swing arc (degrees). */
  meleeSwing: number;
  /** Reload: roll/tilt toward the player (degrees). */
  reloadTilt: number;
  /** Equip: how far below the hand the weapon starts (m). */
  equipDrop: number;
};

export const DEFAULT_WEAPON_PROC_ANIM: WeaponProcAnimSettings = {
  enabled: true,
  fireKick: 0.05,
  fireRise: 7,
  meleeSwing: 70,
  reloadTilt: 35,
  equipDrop: 0.25,
};

export function resolveWeaponProcAnim(
  raw: Partial<WeaponProcAnimSettings> | null | undefined
): WeaponProcAnimSettings {
  const d = DEFAULT_WEAPON_PROC_ANIM;
  const n = (v: unknown, min: number, max: number, fb: number) => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fb;
  };
  return {
    enabled: raw?.enabled !== false,
    fireKick: n(raw?.fireKick, 0, 0.3, d.fireKick),
    fireRise: n(raw?.fireRise, 0, 45, d.fireRise),
    meleeSwing: n(raw?.meleeSwing, 0, 160, d.meleeSwing),
    reloadTilt: n(raw?.reloadTilt, 0, 90, d.reloadTilt),
    equipDrop: n(raw?.equipDrop, 0, 0.8, d.equipDrop),
  };
}

/** How hard a weapon family shoves the body, relative to a rifle or pistol. */
export function shotKickStrength(family: string | null | undefined): number {
  if (family === 'sniper' || family === 'shotgun') return 1.9;
  if (family === 'revolver') return 1.6;
  if (family === 'smg') return 0.65;
  return 1;
}

export type WeaponProcAnimState = {
  fireAt: number;
  reloadAt: number;
  reloadMs: number;
  equipAt: number;
};

export function createWeaponProcAnimState(): WeaponProcAnimState {
  return { fireAt: -1e9, reloadAt: -1e9, reloadMs: 1600, equipAt: -1e9 };
}

export type WeaponProcOffsets = { py: number; pz: number; rx: number; rz: number };

const DEG = Math.PI / 180;
const FIRE_MS = 150;
const MELEE_MS = 340;
const EQUIP_MS = 380;

/** Offsets for `now` (ms, performance.now()). All zero when idle. */
export function computeWeaponProcOffsets(
  state: WeaponProcAnimState,
  now: number,
  kind: 'hitscan' | 'melee' | string,
  s: WeaponProcAnimSettings
): WeaponProcOffsets {
  const out: WeaponProcOffsets = { py: 0, pz: 0, rx: 0, rz: 0 };
  if (!s.enabled) return out;

  // Fire / swing
  const melee = kind === 'melee';
  const fireT = (now - state.fireAt) / (melee ? MELEE_MS : FIRE_MS);
  if (fireT >= 0 && fireT < 1) {
    if (melee) {
      // Wind-up then fast follow-through, diagonal slash.
      const arc = Math.sin(Math.PI * Math.min(1, fireT * 1.15));
      out.rz -= s.meleeSwing * DEG * arc;
      out.rx -= s.meleeSwing * 0.45 * DEG * arc;
      out.pz += 0.08 * arc;
    } else {
      // Sharp attack, smooth recovery.
      const env = fireT < 0.18 ? fireT / 0.18 : Math.pow(1 - (fireT - 0.18) / 0.82, 2);
      out.pz -= s.fireKick * env;
      out.rx -= s.fireRise * DEG * env;
    }
  }

  // Reload: tilt in, mag jiggle at the midpoint, tilt back.
  const relT = (now - state.reloadAt) / Math.max(200, state.reloadMs);
  if (relT >= 0 && relT < 1) {
    const e = Math.sin(Math.PI * relT);
    const shaped = e * e * (3 - 2 * e);
    const jiggle = relT > 0.4 && relT < 0.65 ? Math.sin((relT - 0.4) * Math.PI * 12) * 0.25 : 0;
    out.rz += s.reloadTilt * DEG * shaped;
    out.rx += s.reloadTilt * 0.5 * DEG * shaped + jiggle * 4 * DEG;
    out.py -= 0.07 * shaped + jiggle * 0.015;
  }

  // Equip: rise from below the hand.
  const eqT = (now - state.equipAt) / EQUIP_MS;
  if (eqT >= 0 && eqT < 1) {
    const k = Math.pow(1 - eqT, 3);
    out.py -= s.equipDrop * k;
    out.rx += 60 * DEG * k;
  }
  return out;
}
