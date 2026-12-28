import { isWeaponPackModelUrl, packWeaponUrl } from '@shared/weapon-pack';
import type { WeaponCombatConfig } from './weapons';
import { finishClassOfAttachment, type WeaponSkinClass } from '@/lib/weapon-skin-slots';
import { DEFAULT_MELEE_COMBAT } from './weapons';

export type SkinAttachSlot =
  | 'hat'
  | 'hair'
  | 'face'
  | 'glasses'
  | 'eyebrow'
  | 'mustache'
  | 'torso'
  | 'pants'
  | 'boots'
  | 'gloves'
  | 'weapon'
  | 'back'
  | 'tail'
  | 'horn'
  | 'addon'
  | 'body'
  // Future / registry categories (metadata + equip; rendering wired incrementally)
  | 'fullbody'
  | 'trail'
  | 'emote'
  | 'pet'
  | 'spray'
  | 'deatheffect'
  | 'victory';

/** Built-in shapes you can sculpt without uploading a GLB. */
export type SkinPrimitive =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'capsule'
  | 'cone'
  | 'torus'
  | 'plane';

/**
 * How the surface behaves / looks:
 * - solid — hard (horn, armor plate)
 * - cloth — soft fabric
 * - cape — drapey cloth that sways
 */
export type SkinMaterialFeel = 'solid' | 'cloth' | 'cape';

/** bone = follows skeleton; body = exact character-local placement (editor = gameplay). */
export type SkinAttachMode = 'bone' | 'body';

export const SKIN_PRIMITIVES: { id: SkinPrimitive; label: string }[] = [
  { id: 'box', label: 'Box / Cube' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'capsule', label: 'Capsule' },
  { id: 'cone', label: 'Cone' },
  { id: 'torus', label: 'Torus / Ring' },
  { id: 'plane', label: 'Plane / Flat' },
];

export const SKIN_MATERIAL_FEELS: {
  id: SkinMaterialFeel;
  label: string;
  hint: string;
}[] = [
  { id: 'solid', label: 'Solid', hint: 'Hard — horn, bone, metal, armor' },
  { id: 'cloth', label: 'Cloth', hint: 'Soft fabric — wraps / flaps lightly' },
  { id: 'cape', label: 'Cape', hint: 'Drapey cloth — sways like a cape/cloak' },
];

export interface SkinShapeParams {
  /** Box / plane */
  width?: number;
  height?: number;
  depth?: number;
  /** Sphere / cylinder / cone / capsule / torus */
  radius?: number;
  radiusTop?: number;
  radiusBottom?: number;
  /** Torus tube radius */
  tube?: number;
  /** Detail */
  radialSegments?: number;
  heightSegments?: number;
  tubularSegments?: number;
}

export interface SkinMaterial {
  color: string;
  metalness: number;
  roughness: number;
  opacity: number;
  emissive?: string;
  emissiveIntensity?: number;
  /** flat | stripes | checker | gradient — procedural when no textureUrl */
  pattern?: 'flat' | 'stripes' | 'checker' | 'gradient';
  patternColor?: string;
}

export const DEFAULT_SKIN_MATERIAL: SkinMaterial = {
  color: '#c4a574',
  metalness: 0.15,
  roughness: 0.65,
  opacity: 1,
  emissive: '#000000',
  emissiveIntensity: 0,
  pattern: 'flat',
  patternColor: '#8b6914',
};

/** Apply feel presets on top of (or instead of) manual metal/rough when picking a feel. */
export function materialForFeel(
  feel: SkinMaterialFeel,
  base?: Partial<SkinMaterial>
): SkinMaterial {
  const color = base?.color ?? DEFAULT_SKIN_MATERIAL.color;
  const pattern = base?.pattern ?? 'flat';
  const patternColor = base?.patternColor ?? DEFAULT_SKIN_MATERIAL.patternColor;
  if (feel === 'solid') {
    return {
      ...DEFAULT_SKIN_MATERIAL,
      ...base,
      color,
      pattern,
      patternColor,
      metalness: base?.metalness ?? 0.35,
      roughness: base?.roughness ?? 0.4,
      opacity: base?.opacity ?? 1,
    };
  }
  if (feel === 'cape') {
    return {
      ...DEFAULT_SKIN_MATERIAL,
      ...base,
      color,
      pattern,
      patternColor,
      metalness: 0,
      roughness: 0.92,
      opacity: base?.opacity ?? 0.96,
    };
  }
  // cloth
  return {
    ...DEFAULT_SKIN_MATERIAL,
    ...base,
    color,
    pattern,
    patternColor,
    metalness: 0,
    roughness: 0.88,
    opacity: base?.opacity ?? 1,
  };
}

export const SKIN_ATTACH_SLOTS: {
  id: SkinAttachSlot;
  label: string;
  hint: string;
  /** Default local offset on a ~1.75–1.8m mannequin (feet at y=0). */
  defaultOffset: [number, number, number];
  /** Preferred bone name substrings (case-insensitive). */
  boneHints: string[];
  cosmeticSlot: string;
  /** Sensible starter primitive for this slot. */
  defaultPrimitive: SkinPrimitive;
  defaultShape: SkinShapeParams;
  defaultScale: [number, number, number];
  defaultFeel: SkinMaterialFeel;
  defaultAttachMode: SkinAttachMode;
  /** Gloves / boots can auto-mirror L/R. */
  canPairMirror?: boolean;
  /** Allow multiple instances (custom addons). */
  allowMultiple?: boolean;
}[] = [
  {
    id: 'hat',
    label: 'Hat / Head',
    hint: 'Caps, helmets, crowns',
    defaultOffset: [0, 1.62, 0],
    boneHints: ['head', 'hat', 'skull'],
    cosmeticSlot: 'skin_hat',
    defaultPrimitive: 'cylinder',
    defaultShape: { radiusTop: 0.3, radiusBottom: 0.34, height: 0.24, radialSegments: 24 },
    defaultScale: [1.05, 1.05, 1.05],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'hair',
    label: 'Hair',
    hint: 'Hairstyles (clashes with hats)',
    defaultOffset: [0, 1.58, 0],
    boneHints: ['head', 'hat', 'skull'],
    cosmeticSlot: 'skin_hair',
    defaultPrimitive: 'sphere',
    defaultShape: { radius: 0.28, radialSegments: 20 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'cloth',
    defaultAttachMode: 'bone',
  },
  {
    id: 'face',
    label: 'Face',
    hint: 'Legacy face slot',
    defaultOffset: [0, 1.42, 0.12],
    boneHints: ['head', 'face', 'jaw'],
    cosmeticSlot: 'skin_face',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.42, height: 0.28, depth: 0.12 },
    defaultScale: [1.15, 1.15, 1.15],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'glasses',
    label: 'Glasses',
    hint: 'Glasses / visors (clash with helmets)',
    defaultOffset: [0, 1.42, 0.12],
    boneHints: ['head', 'face', 'jaw'],
    cosmeticSlot: 'skin_glasses',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.42, height: 0.16, depth: 0.1 },
    defaultScale: [1.1, 1.1, 1.1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'eyebrow',
    label: 'Eyebrows',
    hint: 'Eyebrow styles',
    defaultOffset: [0, 1.48, 0.14],
    boneHints: ['head', 'face'],
    cosmeticSlot: 'skin_eyebrow',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.28, height: 0.04, depth: 0.04 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'mustache',
    label: 'Mustache',
    hint: 'Facial hair',
    defaultOffset: [0, 1.34, 0.14],
    boneHints: ['head', 'face', 'jaw'],
    cosmeticSlot: 'skin_mustache',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.22, height: 0.06, depth: 0.06 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'body',
    label: 'Body',
    hint: 'Body color / mesh (Brown, Blue…) — layers still allowed',
    defaultOffset: [0, 0, 0],
    boneHints: ['hips', 'pelvis', 'root'],
    cosmeticSlot: 'skin_body',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.5, height: 1.7, depth: 0.3 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'body',
  },
  {
    id: 'torso',
    label: 'Torso / Shirt',
    hint: 'Jackets, armor, shirts',
    defaultOffset: [0, 1.05, 0],
    boneHints: ['spine', 'chest', 'torso', 'body'],
    cosmeticSlot: 'skin_torso',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.55, height: 0.55, depth: 0.28 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'cloth',
    defaultAttachMode: 'body',
  },
  {
    id: 'pants',
    label: 'Pants',
    hint: 'Legs / lower outfit',
    defaultOffset: [0, 0.72, 0],
    boneHints: ['hips', 'pelvis', 'leg'],
    cosmeticSlot: 'skin_pants',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.42, height: 0.55, depth: 0.24 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'cloth',
    defaultAttachMode: 'body',
  },
  {
    id: 'boots',
    label: 'Boots',
    hint: 'Footwear (pair mirror L/R)',
    defaultOffset: [0.12, 0.06, 0.08],
    boneHints: ['foot', 'boot', 'ankle', 'rightfoot', 'foot_r'],
    cosmeticSlot: 'skin_boots',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.22, height: 0.14, depth: 0.38 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
    canPairMirror: true,
  },
  {
    id: 'gloves',
    label: 'Gloves',
    hint: 'Hands / gauntlets (pair mirror L/R)',
    defaultOffset: [0.38, 0.95, 0.05],
    boneHints: ['hand', 'wrist', 'glove', 'righthand', 'hand_r'],
    cosmeticSlot: 'skin_gloves',
    defaultPrimitive: 'sphere',
    defaultShape: { radius: 0.12, radialSegments: 16 },
    defaultScale: [1.2, 1.2, 1.2],
    defaultFeel: 'cloth',
    defaultAttachMode: 'bone',
    canPairMirror: true,
  },
  {
    id: 'weapon',
    label: 'Weapon',
    hint: 'Sword / gun on hand — mesh + combat stats',
    // Right hand of the default pack player (body faces +Z → right side is -X).
    defaultOffset: [-0.3, 0.74, 0.14],
    boneHints: ['hand_r', 'righthand', 'hand.r', 'weapon', 'right_hand'],
    cosmeticSlot: 'skin_weapon',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.06, height: 0.7, depth: 0.06 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
  },
  {
    id: 'back',
    label: 'Back / Cape',
    hint: 'Backpacks, wings, capes',
    defaultOffset: [0, 1.15, -0.22],
    boneHints: ['spine', 'back', 'chest'],
    cosmeticSlot: 'skin_back',
    defaultPrimitive: 'plane',
    defaultShape: { width: 0.5, height: 0.7 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'cape',
    defaultAttachMode: 'body',
  },
  {
    id: 'tail',
    label: 'Tail',
    hint: 'Squish a cylinder/capsule on the back hips',
    defaultOffset: [0, 0.85, -0.28],
    boneHints: ['hips', 'pelvis', 'spine'],
    cosmeticSlot: 'skin_tail',
    defaultPrimitive: 'capsule',
    defaultShape: { radius: 0.08, height: 0.55, radialSegments: 16 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'body',
  },
  {
    id: 'horn',
    label: 'Horn',
    hint: 'Solid horns / spikes on the head',
    defaultOffset: [0.12, 1.72, 0.02],
    boneHints: ['head', 'hat', 'skull'],
    cosmeticSlot: 'skin_horn',
    defaultPrimitive: 'cone',
    defaultShape: { radius: 0.06, height: 0.28, radialSegments: 16 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'bone',
    canPairMirror: true,
  },
  {
    id: 'addon',
    label: 'Custom part',
    hint: 'Free-place anything — place once, stays in game',
    defaultOffset: [0, 1.1, 0.25],
    boneHints: ['spine', 'chest', 'hips'],
    cosmeticSlot: 'skin_addon',
    defaultPrimitive: 'cylinder',
    defaultShape: { radiusTop: 0.1, radiusBottom: 0.12, height: 0.4, radialSegments: 20 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'body',
    allowMultiple: true,
  },
  {
    id: 'fullbody',
    label: 'Full body skin',
    hint: 'Layers over the default player model (costume / outfit)',
    defaultOffset: [0, 0, 0],
    boneHints: ['hips', 'pelvis', 'root'],
    cosmeticSlot: 'skin_fullbody',
    defaultPrimitive: 'box',
    defaultShape: { width: 0.5, height: 1.7, depth: 0.3 },
    defaultScale: [1, 1, 1],
    defaultFeel: 'solid',
    defaultAttachMode: 'body',
  },
];

export interface SkinSculptData {
  /** Flat xyz vertex positions after blob sculpt. */
  positions: number[];
  /** Must match geometry vertex count or sculpt is ignored. */
  count: number;
}

export type SkinSculptBrush = 'add' | 'remove' | 'smooth';

/** Extra primitive welded onto a skin part (compound skins). */
export interface SkinBondedPart {
  id: string;
  primitive: SkinPrimitive;
  shape?: SkinShapeParams;
  material?: SkinMaterial;
  /** Local offset relative to the parent skin part. */
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  sculpt?: SkinSculptData;
}

/** A part of the player's own body that a shell can be grown over. */
export type BodyPartId =
  | 'head'
  | 'neck'
  | 'torso'
  | 'hips'
  | 'shoulder'
  | 'forearm'
  | 'hand'
  | 'thigh'
  | 'shin'
  | 'foot';

export type ShellSide = 'both' | 'left' | 'right';
export type SpikeStyle = 'cone' | 'pyramid' | 'blade' | 'ball' | 'crystal';

export const BODY_PARTS: { id: BodyPartId; label: string; sided: boolean; hint: string }[] = [
  { id: 'head', label: 'Head', sided: false, hint: 'Skull and face — helmets, masks' },
  { id: 'neck', label: 'Neck', sided: false, hint: 'Collars, scarves' },
  { id: 'torso', label: 'Chest', sided: false, hint: 'Chest and back — armor' },
  { id: 'hips', label: 'Hips', sided: false, hint: 'Belt line and pelvis' },
  { id: 'shoulder', label: 'Shoulders', sided: true, hint: 'Shoulder and upper arm — pauldrons' },
  { id: 'forearm', label: 'Forearms', sided: true, hint: 'Lower arm — bracers' },
  { id: 'hand', label: 'Hands', sided: true, hint: 'Fist and fingers — gloves, knuckles' },
  { id: 'thigh', label: 'Thighs', sided: true, hint: 'Upper leg' },
  { id: 'shin', label: 'Shins', sided: true, hint: 'Lower leg — greaves' },
  { id: 'foot', label: 'Feet', sided: true, hint: 'Foot and toes — boots' },
];

/** Spikes grown out of a shell's surface. */
export interface SkinShellSpikes {
  /** How many (0 = none). */
  count: number;
  /** Length in metres. */
  length: number;
  /** Width of the base in metres. */
  width: number;
  style: SpikeStyle;
  /** Own colour; the shell's colour when empty. */
  color?: string;
  /** Moves them around without changing how many. */
  seed: number;
}

/**
 * A layer grown over one part of the player's own body: the skin of that part
 * pushed outwards by `thickness` (like a glove), with optional spikes. It
 * follows the animation because it is skinned to the same skeleton.
 */
export interface SkinShell {
  part: BodyPartId;
  side: ShellSide;
  /** How far it stands off the body, in metres. */
  thickness: number;
  spikes?: SkinShellSpikes;
  /** Where it flares, bulges or is cut. */
  shape?: SkinShellShape;
  /** How a texture lies on it. */
  map?: SkinShellMap;
}

/** Fingers on a hand shell: all of them, cut off at the tips (fingerless), or none. */
export type ShellFingers = 'all' | 'noTips' | 'none';

/** Reshapes the shell along the part's length (0 = the near end, 1 = the far end). */
export interface SkinShellShape {
  /** Thicker (positive) or thinner (negative) towards the far end: cuffs, flared boots. */
  flare: number;
  /** Extra thickness in the middle of the part: padding that sticks out. */
  bulge: number;
  /** Cut away this much (0..0.9) from the near end. */
  trimStart: number;
  /** Cut away this much (0..0.9) from the far end. */
  trimEnd: number;
  /** Hands only. */
  fingers: ShellFingers;
}

/** Texture layout: stretched over just this part, or on the body's own layout. */
export interface SkinShellMap {
  mode: 'fit' | 'body';
  /** Bigger = the picture is larger (fewer repeats). */
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Degrees. */
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export const SHELL_FLARE_MIN = -0.8;
export const SHELL_FLARE_MAX = 3;
export const SHELL_BULGE_MAX = 2;
export const SHELL_MAP_SCALE_MIN = 0.2;
export const SHELL_MAP_SCALE_MAX = 6;

export function defaultShellShape(): SkinShellShape {
  return { flare: 0, bulge: 0, trimStart: 0, trimEnd: 0, fingers: 'all' };
}

export function defaultShellMap(): SkinShellMap {
  return { mode: 'fit', scale: 1, offsetX: 0, offsetY: 0, rotation: 0, flipX: false, flipY: false };
}

/** True when the shape changes nothing (so the original geometry path is used). */
export function shellShapeIsPlain(shape: SkinShellShape | undefined): boolean {
  if (!shape) return true;
  return (
    shape.flare === 0 && shape.bulge === 0 && shape.trimStart === 0 && shape.trimEnd === 0 && shape.fingers === 'all'
  );
}

export const SHELL_THICKNESS_MIN = 0.004;
export const SHELL_THICKNESS_MAX = 0.14;
export const SHELL_SPIKES_MAX = 160;

const finite = (n: unknown, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const clampNum = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Fit a shell read from storage or the network into safe ranges. */
export function sanitizeShell(raw: unknown): SkinShell | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const part = BODY_PARTS.find((p) => p.id === o.part)?.id;
  if (!part) return null;
  const side: ShellSide = o.side === 'left' || o.side === 'right' ? o.side : 'both';
  const shell: SkinShell = {
    part,
    side,
    thickness: clampNum(finite(o.thickness, 0.03), SHELL_THICKNESS_MIN, SHELL_THICKNESS_MAX),
  };
  const sp = o.spikes as Record<string, unknown> | undefined;
  if (sp && typeof sp === 'object') {
    const styles: SpikeStyle[] = ['cone', 'pyramid', 'blade', 'ball', 'crystal'];
    shell.spikes = {
      count: Math.round(clampNum(finite(sp.count, 0), 0, SHELL_SPIKES_MAX)),
      length: clampNum(finite(sp.length, 0.08), 0.01, 0.4),
      width: clampNum(finite(sp.width, 0.03), 0.005, 0.2),
      style: styles.includes(sp.style as SpikeStyle) ? (sp.style as SpikeStyle) : 'cone',
      color: typeof sp.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(sp.color) ? sp.color : undefined,
      seed: Math.round(finite(sp.seed, 1)) % 100000,
    };
  }
  const sh = o.shape as Record<string, unknown> | undefined;
  if (sh && typeof sh === 'object') {
    const fingers: ShellFingers = sh.fingers === 'noTips' || sh.fingers === 'none' ? sh.fingers : 'all';
    shell.shape = {
      flare: clampNum(finite(sh.flare, 0), SHELL_FLARE_MIN, SHELL_FLARE_MAX),
      bulge: clampNum(finite(sh.bulge, 0), 0, SHELL_BULGE_MAX),
      trimStart: clampNum(finite(sh.trimStart, 0), 0, 0.9),
      trimEnd: clampNum(finite(sh.trimEnd, 0), 0, 0.9),
      fingers,
    };
    // Cutting both ends must leave something.
    if (shell.shape.trimStart + shell.shape.trimEnd > 0.95) {
      shell.shape.trimEnd = Math.max(0, 0.95 - shell.shape.trimStart);
    }
  }
  const mp = o.map as Record<string, unknown> | undefined;
  if (mp && typeof mp === 'object') {
    shell.map = {
      mode: mp.mode === 'body' ? 'body' : 'fit',
      scale: clampNum(finite(mp.scale, 1), SHELL_MAP_SCALE_MIN, SHELL_MAP_SCALE_MAX),
      offsetX: clampNum(finite(mp.offsetX, 0), -2, 2),
      offsetY: clampNum(finite(mp.offsetY, 0), -2, 2),
      rotation: clampNum(finite(mp.rotation, 0), -360, 360),
      flipX: mp.flipX === true,
      flipY: mp.flipY === true,
    };
  }
  return shell;
}

export function defaultShellSpikes(): SkinShellSpikes {
  return { count: 14, length: 0.09, width: 0.035, style: 'cone', seed: 7 };
}

/** A new shell attachment over one body part (an addon carrying a shell). */
export function shellAttachment(part: BodyPartId, side: ShellSide = 'both'): SkinAttachment {
  const base = defaultAttachment('addon');
  return {
    ...base,
    primitive: undefined,
    shape: undefined,
    bonded: undefined,
    feel: 'solid',
    material: { ...DEFAULT_SKIN_MATERIAL, color: '#c8cdd6', metalness: 0.5, roughness: 0.4 },
    attachMode: 'body',
    pairMirror: false,
    shell: { part, side, thickness: 0.03, map: defaultShellMap() },
  };
}

export interface SkinAttachment {
  /** Unique instance id (required for multiple addons). Defaults to slot. */
  id?: string;
  slot: SkinAttachSlot;
  /** Catalog prototype id (optional if primitive / custom). */
  model?: string;
  customModelUrl?: string;
  /** Built-in sculptable shape — preferred over catalog when set. */
  primitive?: SkinPrimitive;
  shape?: SkinShapeParams;
  material?: SkinMaterial;
  /** solid / cloth / cape — drives look + light sway. */
  feel?: SkinMaterialFeel;
  /** bone follows skeleton; body = exact editor character-local coords in game. */
  attachMode?: SkinAttachMode;
  /** For gloves/boots/horn — also spawn mirrored L/R copy. */
  pairMirror?: boolean;
  /**
   * Equipped weapon finish: paints the held weapon of this type. Such an
   * attachment is never rendered or treated as a weapon of its own.
   */
  finishFor?: WeaponSkinClass;
  /**
   * Weapon combat (only for slot === 'weapon').
   * Visual mesh stays on the hand; this drives range/damage/anim style.
   */
  weapon?: WeaponCombatConfig;
  /** Uploaded or generated texture (data URL / path). */
  textureUrl?: string;
  /**
   * Weapon Skin Maker recipe (slot === 'weapon'). When set it replaces
   * `textureUrl` with live holo/foil/glow materials — see
   * effects/weapon-skin-material.ts.
   */
  weaponSkinDesign?: import('./weapon-skin-design').WeaponSkinDesign;
  /**
   * Bone mode only: treat `position` as an offset from the bone itself (grip
   * in the hand) instead of a character-local point. Used for shop weapons
   * equipped on maps with no Weapon Editor hold pose.
   */
  gripAtBone?: boolean;
  /** With gripAtBone: fraction of the model's length pushed forward of the grip. */
  gripAlong?: number;
  /** Runtime only: height of the grip on the model (0..1), and a last shift into the fist (metres). */
  gripUp?: number;
  gripShift?: [number, number, number];
  /** ZBrush-style blob sculpt vertex dump (primitives). */
  sculpt?: SkinSculptData;
  /** Extra shapes bonded onto this part (compound skin). */
  bonded?: SkinBondedPart[];
  /** Grown over a part of the player's own body instead of being a mesh of its own. */
  shell?: SkinShell;
  /** Character-local position (feet at y=0). Same in editor & gameplay. */
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  bone?: string;
  /** @deprecated use material.color */
  color?: string;
}

export function createBondedPart(
  primitive: SkinPrimitive = 'sphere',
  partial?: Partial<SkinBondedPart>
): SkinBondedPart {
  return {
    id: `bond_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    primitive,
    shape:
      primitive === 'box'
        ? { width: 0.18, height: 0.18, depth: 0.18, radialSegments: 10 }
        : primitive === 'cylinder'
          ? { radiusTop: 0.1, radiusBottom: 0.1, height: 0.22, radialSegments: 20 }
          : { radius: 0.12, radialSegments: 24, heightSegments: 16 },
    material: { ...DEFAULT_SKIN_MATERIAL },
    position: [0.12, 0.05, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...partial,
  };
}

export interface PlayerSkinPreset {
  id: string;
  name: string;
  /** Player base model key this skin was authored against. */
  baseModelKey: string;
  /** Primary shop slot (usually the first attachment's slot). */
  primarySlot: SkinAttachSlot;
  attachments: SkinAttachment[];
  /** Shop / inventory card — should be the skin part itself, not full avatar. */
  thumbnail?: string;
  createdAt: string;
  updatedAt: string;
  shopSku?: string;
  shopPrice?: number;
  /** When true, listed for admin shop publishing. */
  listedForShop?: boolean;
}

export function skinSlotMeta(slot: SkinAttachSlot) {
  const hit = SKIN_ATTACH_SLOTS.find((s) => s.id === slot);
  if (hit) return hit;
  // Future-only slots (trail, emote, …) — safe fallback for metadata helpers
  return SKIN_ATTACH_SLOTS.find((s) => s.id === 'addon')!;
}

export function attachmentKey(att: Pick<SkinAttachment, 'id' | 'slot'>): string {
  return att.id || att.slot;
}

export function defaultAttachment(slot: SkinAttachSlot, id?: string): SkinAttachment {
  const meta = skinSlotMeta(slot);
  const feel = meta.defaultFeel;
  const base: SkinAttachment = {
    id: id || (meta.allowMultiple ? `${slot}_${Math.random().toString(36).slice(2, 8)}` : slot),
    slot,
    primitive: meta.defaultPrimitive,
    shape: { ...meta.defaultShape },
    material: materialForFeel(feel),
    feel,
    attachMode: meta.defaultAttachMode,
    pairMirror: Boolean(meta.canPairMirror),
    position: [...meta.defaultOffset] as [number, number, number],
    rotation: slot === 'tail' ? [55, 0, 0] : slot === 'weapon' ? [0, 0, 25] : [0, 0, 0],
    scale: [...meta.defaultScale] as [number, number, number],
    model: undefined,
    customModelUrl: undefined,
  };
  if (slot === 'weapon') {
    base.weapon = { ...DEFAULT_MELEE_COMBAT };
    base.primitive = undefined;
    // No tint: pack weapons keep their own wood and metal colours.
    base.material = undefined;
    base.customModelUrl = packWeaponUrl('pack_bayonet');
    base.scale = [1, 1, 1];
  }
  return base;
}

/** Mirror of an attachment across character X (for L/R pairs). */
export function mirrorAttachmentX(att: SkinAttachment): SkinAttachment {
  return {
    ...att,
    id: `${attachmentKey(att)}_mirror`,
    position: [-att.position[0], att.position[1], att.position[2]],
    rotation: [att.rotation[0], -att.rotation[1], -att.rotation[2]],
    scale: [att.scale[0], att.scale[1], att.scale[2]],
    pairMirror: false,
  };
}

export function isSkinCosmeticSlot(slot: string | null | undefined): boolean {
  if (!slot) return false;
  return slot === 'skin' || slot.startsWith('skin_');
}

export function skinSlotFromCosmetic(slot: string): SkinAttachSlot | null {
  const hit = SKIN_ATTACH_SLOTS.find((s) => s.cosmeticSlot === slot);
  return hit?.id ?? null;
}

/** Serialize for StoreItem.cosmeticConfig / InventoryItem.cosmeticConfig. */
export function skinConfigToJson(preset: PlayerSkinPreset): Record<string, unknown> {
  return {
    kind: 'player_skin',
    version: 3,
    id: preset.id,
    name: preset.name,
    baseModelKey: preset.baseModelKey,
    primarySlot: preset.primarySlot,
    attachments: preset.attachments,
    thumbnail: preset.thumbnail,
  };
}

/**
 * A weapon attachment that carries a model always shows a pack weapon: skins
 * saved against an older weapon (or an uploaded one) resolve to its pack match.
 */
export function packWeaponAttachment(att: SkinAttachment): SkinAttachment {
  if (att?.slot !== 'weapon') return att;
  const ref = att.customModelUrl || att.model;
  if (!ref || isWeaponPackModelUrl(att.customModelUrl)) return att;
  return { ...att, model: undefined, customModelUrl: packWeaponUrl(ref, att.weapon?.kind) };
}

export function parseSkinConfig(raw: unknown): PlayerSkinPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  // Full preset from Model Editor publish
  if (o.kind === 'player_skin') {
    const attachments = Array.isArray(o.attachments)
      ? (o.attachments as SkinAttachment[]).map(packWeaponAttachment)
      : [];
    if (!attachments.length) return null;
    const primarySlot = (o.primarySlot as SkinAttachSlot) || attachments[0]?.slot || 'hat';
    return {
      id: String(o.id || 'skin'),
      name: String(o.name || 'Skin'),
      baseModelKey: String(o.baseModelKey || 'default-mannequin'),
      primarySlot,
      attachments,
      thumbnail: typeof o.thumbnail === 'string' ? o.thumbnail : undefined,
      createdAt: String(o.createdAt || new Date().toISOString()),
      updatedAt: String(o.updatedAt || new Date().toISOString()),
    };
  }
  // Inventory equip sometimes stores { attachments, primarySlot } without kind
  if (Array.isArray(o.attachments) && o.attachments.length) {
    const attachments = (o.attachments as SkinAttachment[]).map(packWeaponAttachment);
    const primarySlot = (o.primarySlot as SkinAttachSlot) || attachments[0]?.slot || 'hat';
    return {
      id: String(o.id || 'skin'),
      name: String(o.name || 'Skin'),
      baseModelKey: String(o.baseModelKey || 'default-mannequin'),
      primarySlot,
      attachments,
      thumbnail: typeof o.thumbnail === 'string' ? o.thumbnail : undefined,
      createdAt: String(o.createdAt || new Date().toISOString()),
      updatedAt: String(o.updatedAt || new Date().toISOString()),
    };
  }
  return null;
}

/**
 * Flatten User.equippedSkins map (cosmeticSlot → cosmeticConfig) into
 * SkinAttachment[] for ThreeCharacter / play preview.
 */
export function flattenEquippedSkinsMap(
  equipped: Record<string, unknown> | null | undefined
): SkinAttachment[] {
  if (!equipped || typeof equipped !== 'object') return [];
  const byKey = new Map<string, SkinAttachment>();
  // The old single 'skin_weapon' key sorts first, so per-type slots win over it.
  const entries = Object.entries(equipped).sort(([a], [b]) => a.localeCompare(b));
  for (const [slotKey, cfg] of entries) {
    if (!isSkinCosmeticSlot(slotKey)) continue;
    const preset = parseSkinConfig(cfg);
    if (!preset?.attachments?.length) continue;
    for (const att of preset.attachments) {
      const finishFor = finishClassOfAttachment(att);
      if (finishFor) {
        byKey.set(`finish:${finishFor}`, { ...att, finishFor, weapon: undefined });
      } else {
        byKey.set(attachmentKey(att), att);
      }
    }
  }
  return Array.from(byKey.values());
}

export function baseModelKeyFromEntity(entity: {
  model?: string;
  customModelUrl?: string;
} | null | undefined): string {
  if (entity?.customModelUrl) return `custom:${entity.customModelUrl.slice(0, 48)}`;
  if (entity?.model) return entity.model;
  return 'default-mannequin';
}

/** True when attachment is a sculptable primitive (no external mesh required). */
export function isPrimitiveSkin(att: SkinAttachment): boolean {
  return Boolean(att.primitive) && !att.customModelUrl && !att.model;
}
