/**
 * How a weapon attaches once the avatar has stance takes: the live match, Play
 * Test and the Weapon Editor all resolve it here so they agree.
 */
import { packWeaponUrl } from '@shared/weapon-pack';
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
 * Authored hold positions are read relative to the default hold (or the bind
 * palm, for Model Editor skins), so the default sits exactly in the hand and a
 * tweak shifts it by the same amount in every pose.
 */
export function resolveWeaponGrip(
  position: Vec3 | undefined,
  stance: WeaponStance,
  bindPalm?: Vec3 | null
): WeaponGrip {
  const seated: WeaponGrip = { offset: [0, 0, 0], seatInPalm: true, along: GRIP_ALONG[stance] };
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
  const stance = stanceForWeapon({
    modelUrl: resolveModelSrc(att.model, att.customModelUrl),
    kind: att.weapon?.kind,
    override: authored?.stance ?? stanceOverride,
  });
  if (stance === 'unarmed' || !anim?.has(`${stance}_idle`)) return { att, stance, grip: null };
  // A Model Studio grip is a nudge on top of the seated grip, so small edits
  // move the weapon by exactly that much.
  const grip: WeaponGrip = authored
    ? { offset: authored.offset, seatInPalm: true, along: GRIP_ALONG[stance], arms: authored.arms, moves: authored.moves }
    : resolveWeaponGrip(att.position, stance, anim.bindPalm());
  const posed: SkinAttachment = authored
    ? { ...att, rotation: authored.rotation, scale: [authored.scale, authored.scale, authored.scale] }
    : att;
  return {
    att: { ...posed, attachMode: 'body', gripAtBone: grip.seatInPalm, gripAlong: grip.along },
    stance,
    grip,
  };
}
