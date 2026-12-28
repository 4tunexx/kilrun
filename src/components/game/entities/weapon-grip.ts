/**
 * How a weapon attaches once the avatar has stance takes: the live match, Play
 * Test and the Weapon Editor all resolve it here so they agree.
 */
import { WEAPON_PACK, packWeaponUrl, weaponPackModelUrl } from '@shared/weapon-pack';
import {
  DEFAULT_WEAPON_DEF,
  type ArmPose,
  type MapDocument,
  type MapWeaponDef,
  type MapWeaponGrip,
} from '../editor/map-document';
import { resolveModelSrc } from '../editor/model-scan';
import type { PlayerAnimController } from './player-anim-controller';
import type { SkinAttachment } from '@/lib/player-skins';
import { CATALOG_WEAPONS } from '@/lib/weapon-catalog';
import {
  resolveWeaponStance,
  type WeaponStance,
  type WeaponStanceSetting,
} from '@shared/weapon-stance';

type Vec3 = [number, number, number];

/** Authored positions further than this from a hand anchor aren't a grip tweak. */
const MAX_GRIP_OFFSET = 0.45;

const pathOf = (url: string) => url.split('?')[0]!.replace(/^https?:\/\/[^/]+/i, '');

/** Stance for a held model: map override → Admin catalog override → model. */
export function stanceForWeapon(input: {
  modelUrl?: string | null;
  kind?: string | null;
  override?: WeaponStanceSetting | null;
}): WeaponStance {
  let override = input.override;
  if ((!override || override === 'auto') && input.modelUrl) {
    const path = pathOf(input.modelUrl);
    override = CATALOG_WEAPONS.find((w) => pathOf(w.modelUrl) === path)?.combat.stance;
  }
  return resolveWeaponStance({ ...input, override });
}

export interface WeaponGrip {
  /** Shift from the palm, avatar space. */
  offset: Vec3;
  /** No authored tweak: seat the model's grip area in the palm. */
  seatInPalm: boolean;
  /** Fraction of the model's length to push forward so the grip sits in the hand. */
  along: number;
  /** Height of the grip on the model (0 = bottom, 1 = top); omit for the usual third. */
  up?: number;
  /** From the palm bone to the middle of the closed fist (weapon frame, metres). */
  fist?: Vec3;
  /** Where the other hand goes, from where the take leaves it (weapon frame, metres). */
  support?: Vec3;
  /** Arm adjustment authored for this weapon. */
  arms?: ArmPose;
  moves?: MapWeaponGrip['moves'];
}

/** Key a weapon model is filed under in `MapDocument.weaponGrips`. */
export function weaponGripKey(modelUrl: string): string {
  return pathOf(modelUrl);
}

export function gripFor(
  doc: Pick<MapDocument, 'weaponGrips'> | null | undefined,
  modelUrl: string | null | undefined
): MapWeaponGrip | undefined {
  return modelUrl ? doc?.weaponGrips?.[weaponGripKey(modelUrl)] : undefined;
}

export const GRIP_ALONG: Record<WeaponStance, number> = {
  unarmed: 0,
  pistol: 0.2,
  rifle: 0.16,
  melee: 0.3,
};

/**
 * Where each pack weapon is really gripped, as fractions of its side view:
 * from the rear, and from the bottom. SMGs also say where the other hand goes.
 */
const GRIP_SPOTS: Record<string, { at: [number, number]; support?: Vec3 }> = {
  pack_pistol_1: { at: [0.17, 0.38] },
  pack_pistol_3: { at: [0.17, 0.38] },
  pack_pistol_5: { at: [0.17, 0.38] },
  pack_pistol_6: { at: [0.12, 0.38] },
  pack_revolver_1: { at: [0.13, 0.4] },
  pack_revolver_3: { at: [0.13, 0.4] },
  pack_revolver_5: { at: [0.13, 0.4] },
  pack_smg_2: { at: [0.44, 0.45], support: [0, -0.02, 0.1] },
  pack_smg_3: { at: [0.47, 0.42], support: [0, 0.02, 0.19] },
  pack_ar_4: { at: [0.31, 0.5] },
  pack_ar_2: { at: [0.3, 0.5] },
  pack_ar2_1: { at: [0.31, 0.45] },
  pack_bullpup_1: { at: [0.49, 0.36] },
  pack_shotgun_2: { at: [0.28, 0.38] },
  pack_shotgun_3: { at: [0.28, 0.38] },
  pack_shotgun_sawed: { at: [0.14, 0.32] },
  pack_shotgun_short: { at: [0.15, 0.32] },
  pack_sniper_1: { at: [0.27, 0.36] },
  pack_sniper_3: { at: [0.25, 0.32] },
  pack_sniper_4: { at: [0.25, 0.38] },
  pack_sniper_5: { at: [0.24, 0.45] },
  pack_bayonet: { at: [0.2, 0.55] },
  pack_axe: { at: [0.13, 0.69] },
  pack_katana: { at: [0.13, 0.42] },
  pack_bat: { at: [0.12, 0.5] },
  pack_crowbar: { at: [0.2, 0.9] },
};

const FIST: Record<WeaponStance, Vec3> = {
  unarmed: [0, 0, 0],
  pistol: [0.02, 0, 0.045],
  rifle: [0.005, 0.02, 0.05],
  melee: [-0.016, -0.046, 0.022],
};

const spots = new Map(WEAPON_PACK.map((w) => [pathOf(weaponPackModelUrl(w)), GRIP_SPOTS[w.id]]));

function seatOf(stance: WeaponStance, modelUrl?: string | null): Pick<WeaponGrip, 'along' | 'up' | 'fist' | 'support'> {
  const spot = modelUrl ? spots.get(pathOf(modelUrl)) : undefined;
  if (!spot) return { along: GRIP_ALONG[stance] };
  return { along: spot.at[0], up: spot.at[1], fist: FIST[stance], support: spot.support };
}

/**
 * Authored hold positions are read relative to the default hold (or the bind
 * palm, for Model Editor skins), so the default sits exactly in the hand and a
 * tweak shifts it by the same amount in every pose.
 */
export function resolveWeaponGrip(
  position: Vec3 | undefined,
  stance: WeaponStance,
  bindPalm?: Vec3 | null,
  modelUrl?: string | null
): WeaponGrip {
  const seated: WeaponGrip = { offset: [0, 0, 0], seatInPalm: true, ...seatOf(stance, modelUrl) };
  if (!position) return seated;
  const anchors = [DEFAULT_WEAPON_DEF.holdPosition, ...(bindPalm ? [bindPalm] : [])];
  let best: Vec3 | null = null;
  let bestLen = Infinity;
  for (const a of anchors) {
    const d: Vec3 = [position[0] - a[0], position[1] - a[1], position[2] - a[2]];
    const len = Math.hypot(...d);
    if (len < bestLen) {
      best = d;
      bestLen = len;
    }
  }
  if (!best || bestLen < 0.02 || bestLen > MAX_GRIP_OFFSET) return seated;
  return { offset: best, seatInPalm: false, along: 0 };
}

/**
 * The map's Stance setting belongs to the map's own weapon; a bought weapon
 * with a different model keeps its own stance.
 */
export function mapStanceFor(
  def: Partial<MapWeaponDef> | null | undefined,
  modelUrl: string | null | undefined
): WeaponStanceSetting | undefined {
  if (!def?.stance || !modelUrl) return undefined;
  const ref = resolveModelSrc(def.model, def.customModelUrl);
  const own = ref && packWeaponUrl(ref, def.kind);
  return own && pathOf(own) === pathOf(modelUrl) ? def.stance : undefined;
}

/** How long a holstered weapon stays out after the last shot or swing. */
export const DRAWN_LINGER_MS = 2500;

/**
 * Stance + grip for a weapon attachment about to go on an avatar. With stance
 * takes available the weapon is driven from the hand every frame, so it is
 * returned unparented; otherwise the attachment is left exactly as authored.
 */
export function prepareHeldWeapon(
  att: SkinAttachment,
  anim: Pick<PlayerAnimController, 'has' | 'bindPalm'> | null,
  stanceOverride?: WeaponStanceSetting | null,
  authored?: MapWeaponGrip
): { att: SkinAttachment; stance: WeaponStance; grip: WeaponGrip | null } {
  const modelUrl = resolveModelSrc(att.model, att.customModelUrl);
  const stance = stanceForWeapon({
    modelUrl,
    kind: att.weapon?.kind,
    override: authored?.stance ?? stanceOverride,
  });
  if (stance === 'unarmed' || !anim?.has(`${stance}_idle`)) return { att, stance, grip: null };
  // A Model Studio grip is a nudge on top of the seated grip, so small edits
  // move the weapon by exactly that much.
  const grip: WeaponGrip = authored
    ? { offset: authored.offset, seatInPalm: true, ...seatOf(stance, authored.seat ? modelUrl : null), arms: authored.arms, moves: authored.moves }
    : resolveWeaponGrip(att.position, stance, anim.bindPalm(), modelUrl);
  const posed: SkinAttachment = authored
    ? { ...att, rotation: authored.rotation, scale: [authored.scale, authored.scale, authored.scale] }
    : att;
  return {
    att: { ...posed, attachMode: 'body', gripAtBone: grip.seatInPalm, gripAlong: grip.along, gripUp: grip.up, gripShift: grip.fist },
    stance,
    grip,
  };
}
