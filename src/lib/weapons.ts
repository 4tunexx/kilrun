/**
 * Weapon skins = visual mesh on the hand (Model Editor) + combat stats.
 *
 * Recommended pipeline (fits Kilrun today):
 * 1. Model Editor → Weapon slot → sculpt / upload GLB / catalog sword
 * 2. Place with Offset on the right hand (Follow bone) — same spot in play
 * 3. Set combat: Melee / Hitscan / Cosmetic-only
 * 4. Character plays attack/punch clip on swing (not a second animated weapon rig)
 *
 * Why not full animated weapon GLBs as the main path?
 * - Combat is cone/hitscan abstract (server already does this for trappers)
 * - Skins already parent to hand bones; character AnimationMixer drives the swing
 * - Dual mixers + retargeting is heavy for little gameplay gain
 *
 * Optional later: idle fidget / reload VFX clips on the weapon mesh only.
 */

export type WeaponCombatKind = 'melee' | 'hitscan' | 'cosmetic';

export type WeaponAttackStyle = 'attack' | 'punch';

/** How the trigger behaves while the fire button is held. */
export type WeaponFireMode = 'auto' | 'semi' | 'bolt';

export interface WeaponCombatConfig {
  /** melee = short cone; hitscan = longer aim cone; cosmetic = looks only */
  kind: WeaponCombatKind;
  range: number;
  damage: number;
  cooldownMs: number;
  /** Aim cone half-angle (radians). */
  coneRadians?: number;
  /**
   * Tip / muzzle offset from the weapon grip (local).
   * Used for VFX / future ray origin — not mesh collision.
   */
  muzzleOffset?: [number, number, number];
  /** Which character anim slot to prefer when swinging. */
  attackStyle?: WeaponAttackStyle;
  /**
   * auto = hold to spray · semi = one shot per click · bolt = one shot per click
   * (sniper-style; pair with adsZoomFov).
   */
  fireMode?: WeaponFireMode;
  /** Hitscan pellet count (shotgun). Each pellet is a separate cone sample. */
  pellets?: number;
  /**
   * When ADS (RMB), camera FOV eases toward this value (e.g. sniper ~28).
   * 0 / omitted = no extra FOV zoom (boom tighten only).
   */
  adsZoomFov?: number;
  /** Multiply base cone while ADS (sniper < 1 = tighter). */
  adsConeScale?: number;
  /** Multiply base cone while hip-firing (sniper > 1 = worse hipfire). */
  hipfireConeScale?: number;
  /** Magazine size (0 = unlimited). */
  magSize?: number;
  /** Reserve ammo granted on equip. */
  reserveAmmo?: number;
  /** Reload duration ms. */
  reloadMs?: number;
  /** Body animation set while held (default: derived from the model). */
  stance?: import('@shared/weapon-stance').WeaponStanceSetting;
  /** Clip name on the weapon GLB (optional). */
  fireClip?: string;
  /** Clip name on the weapon GLB for reload (optional). */
  reloadClip?: string;
  /** Clip name on the weapon GLB for equip/draw (optional). */
  equipClip?: string;
  /** Aim (RMB) screen overlay. Omitted fields use the style's defaults. */
  aimOverlay?: AimOverlayConfig;
}

export type AimOverlayStyle = 'auto' | 'none' | 'blur' | 'scope';

export interface AimOverlayConfig {
  /** auto = scope for bolt-action, light blur otherwise. */
  style?: AimOverlayStyle;
  /** Backdrop blur in px at the screen edge (0–12). */
  blurPx?: number;
  /** Edge darkening 0–1 (0 = none, 1 = black). */
  darken?: number;
  /** Percent from centre where the effect starts (0–90). */
  edgeStart?: number;
}

export interface ResolvedAimOverlay {
  style: Exclude<AimOverlayStyle, 'auto'>;
  blurPx: number;
  darken: number;
  edgeStart: number;
}

const AIM_OVERLAY_DEFAULTS: Record<
  Exclude<AimOverlayStyle, 'auto'>,
  { blurPx: number; darken: number; edgeStart: number }
> = {
  none: { blurPx: 0, darken: 0, edgeStart: 45 },
  blur: { blurPx: 1.5, darken: 0, edgeStart: 45 },
  scope: { blurPx: 3, darken: 0.88, edgeStart: 14 },
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

/** Concrete aim overlay values for a weapon's combat config. */
export function resolveAimOverlay(
  combat: Pick<WeaponCombatConfig, 'fireMode' | 'aimOverlay'> | null | undefined
): ResolvedAimOverlay {
  const o = combat?.aimOverlay ?? {};
  const requested = o.style ?? 'auto';
  const style: ResolvedAimOverlay['style'] =
    requested === 'auto'
      ? combat?.fireMode === 'bolt'
        ? 'scope'
        : 'blur'
      : requested;
  const d = AIM_OVERLAY_DEFAULTS[style];
  return {
    style,
    blurPx: clampNum(o.blurPx, 0, 12, d.blurPx),
    darken: clampNum(o.darken, 0, 1, d.darken),
    edgeStart: clampNum(o.edgeStart, 0, 90, d.edgeStart),
  };
}

export const WEAPON_COMBAT_KINDS: {
  id: WeaponCombatKind;
  label: string;
  hint: string;
}[] = [
  {
    id: 'melee',
    label: 'Melee',
    hint: 'Sword / punch — short range cone in front',
  },
  {
    id: 'hitscan',
    label: 'Hitscan',
    hint: 'Gun / staff — longer aim cone (trapper-style)',
  },
  {
    id: 'cosmetic',
    label: 'Look only',
    hint: 'Shows on character but does not change combat',
  },
];

export const DEFAULT_MELEE_COMBAT: WeaponCombatConfig = {
  kind: 'melee',
  range: 2.4,
  damage: 20,
  /** Foundry MeleeDurationTimer 0.5s; cooldown ~same cadence. */
  cooldownMs: 500,
  coneRadians: 0.5,
  muzzleOffset: [0, 0.35, 0],
  attackStyle: 'attack',
  fireMode: 'semi',
  pellets: 1,
};

export const DEFAULT_HITSCAN_COMBAT: WeaponCombatConfig = {
  kind: 'hitscan',
  range: 14,
  damage: 25,
  cooldownMs: 280,
  coneRadians: 0.18,
  muzzleOffset: [0, 0.05, 0.45],
  attackStyle: 'attack',
  fireMode: 'semi',
  pellets: 1,
  adsZoomFov: 0,
  adsConeScale: 0.85,
  hipfireConeScale: 1,
  magSize: 12,
  reserveAmmo: 48,
  reloadMs: 1600,
};

export const DEFAULT_COSMETIC_COMBAT: WeaponCombatConfig = {
  kind: 'cosmetic',
  range: 0,
  damage: 0,
  cooldownMs: 500,
  attackStyle: 'punch',
  fireMode: 'semi',
  pellets: 1,
};

export function defaultCombatForKind(kind: WeaponCombatKind): WeaponCombatConfig {
  if (kind === 'hitscan') return { ...DEFAULT_HITSCAN_COMBAT };
  if (kind === 'cosmetic') return { ...DEFAULT_COSMETIC_COMBAT };
  return { ...DEFAULT_MELEE_COMBAT };
}

/** Resolve combat from a weapon skin attachment (or defaults). */
export function resolveWeaponCombat(
  weaponAtt:
    | {
        weapon?: WeaponCombatConfig | null;
        slot?: string;
      }
    | null
    | undefined
): WeaponCombatConfig {
  if (weaponAtt?.weapon?.kind) {
    const base = defaultCombatForKind(weaponAtt.weapon.kind);
    return {
      ...base,
      ...weaponAtt.weapon,
      muzzleOffset: weaponAtt.weapon.muzzleOffset ?? base.muzzleOffset,
    };
  }
  return { ...DEFAULT_MELEE_COMBAT };
}

/** Pick the active weapon attachment from a skin list. */
export function findWeaponAttachment<T extends { slot: string; finishFor?: string }>(
  attachments: T[] | null | undefined
): T | undefined {
  // Finishes paint a weapon; they are not one.
  return attachments?.find((a) => a.slot === 'weapon' && !a.finishFor);
}
