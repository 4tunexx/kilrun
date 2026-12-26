/**
 * Inspect (F) and flourish (F F) animations authored in Model Studio: keys over
 * 0..1 of the move, each moving the weapon from its normal hold and bending the
 * arms. The move always starts and ends in the normal hold.
 */
import type { ArmPart, ArmPose, WeaponMove, WeaponMoveKey, WeaponMoveKind } from '../editor/map-document';

type Vec3 = [number, number, number];

export interface WeaponMoveSample {
  /** Weapon shift from the hold, avatar space (metres). */
  pos: Vec3;
  /** Weapon turn in its own frame: [nose up/down, left/right, roll] degrees. */
  rot: Vec3;
  arms: ArmPose;
  hand: Vec3;
}

export const ARM_PART_IDS: ArmPart[] = ['rightUpper', 'rightLower', 'rightHand', 'leftUpper', 'leftLower', 'leftHand'];
export const MIN_MOVE_MS = 300;
export const MAX_MOVE_MS = 10_000;
/** Keys closer than this are the same key. */
export const KEY_SNAP = 0.015;

const ZERO: Vec3 = [0, 0, 0];
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export const restKey = (t: number): WeaponMoveKey => ({ t, pos: [0, 0, 0], rot: [0, 0, 0] });

export function moveLength(move: WeaponMove): number {
  return Math.min(MAX_MOVE_MS, Math.max(MIN_MOVE_MS, Number(move.ms) || MIN_MOVE_MS));
}

export function sampleMove(move: WeaponMove, t: number): WeaponMoveSample {
  const keys = [...move.keys].sort((a, b) => a.t - b.t);
  // Without a key at an end, that end is the normal hold.
  if (!keys.length || keys[0]!.t > KEY_SNAP) keys.unshift(restKey(0));
  if (keys[keys.length - 1]!.t < 1 - KEY_SNAP) keys.push(restKey(1));
  const x = Math.min(1, Math.max(0, t));
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1]!.t <= x) i++;
  const a = keys[i]!;
  const b = keys[i + 1] ?? a;
  const span = b.t - a.t;
  const u = span > 0 ? Math.min(1, Math.max(0, (x - a.t) / span)) : 1;
  const s = u * u * (3 - 2 * u);
  const arms: ArmPose = {};
  for (const part of ARM_PART_IDS) {
    if (!a.arms?.[part] && !b.arms?.[part]) continue;
    arms[part] = lerp3(a.arms?.[part] ?? ZERO, b.arms?.[part] ?? ZERO, s);
  }
  return { pos: lerp3(a.pos, b.pos, s), rot: lerp3(a.rot, b.rot, s), arms, hand: lerp3(a.hand ?? ZERO, b.hand ?? ZERO, s) };
}

/** Add the key, replacing any at (nearly) the same time. */
export function upsertKey(move: WeaponMove, key: WeaponMoveKey): WeaponMove {
  const keys = move.keys.filter((k) => Math.abs(k.t - key.t) > KEY_SNAP);
  keys.push(key);
  return { ...move, keys: keys.sort((a, b) => a.t - b.t) };
}

const key = (t: number, pos: Vec3, rot: Vec3): WeaponMoveKey => ({ t, pos, rot });

const SHOW_OFF: WeaponMoveKind[] = ['inspect', 'flourish'];

/** Starting points to edit from. */
export const MOVE_PRESETS: { id: string; label: string; kinds: WeaponMoveKind[]; move: WeaponMove }[] = [
  {
    id: 'kick',
    label: 'Kick back',
    kinds: ['fire'],
    move: { ms: 220, keys: [restKey(0), key(0.25, [0, 0.02, -0.07], [-10, 0, 0]), restKey(1)] },
  },
  {
    id: 'stab',
    label: 'Lunge',
    kinds: ['fire'],
    move: { ms: 350, keys: [restKey(0), key(0.35, [0, 0.02, 0.18], [15, 0, 0]), restKey(1)] },
  },
  {
    id: 'raise',
    label: 'Raise from hip',
    kinds: ['equip'],
    move: { ms: 600, keys: [key(0, [0, -0.25, -0.05], [55, 0, 20]), key(0.7, [0, 0.02, 0], [-6, 0, 0]), restKey(1)] },
  },
  {
    id: 'tip',
    label: 'Tip to load',
    kinds: ['reload'],
    move: { ms: 1700, keys: [restKey(0), key(0.2, [0, -0.03, 0], [-20, 0, 40]), key(0.75, [0, -0.03, 0], [-20, 0, 40]), restKey(1)] },
  },
  {
    id: 'look',
    label: 'Tilt and look',
    kinds: SHOW_OFF,
    move: {
      ms: 3200,
      keys: [
        restKey(0),
        key(0.2, [0, 0.03, 0], [-12, 0, 55]),
        key(0.45, [0, 0.03, 0], [-12, 0, 55]),
        key(0.65, [0, 0.02, 0], [-8, 0, -50]),
        key(0.85, [0, 0.02, 0], [-8, 0, -50]),
        restKey(1),
      ],
    },
  },
  {
    id: 'spin',
    label: 'Spin',
    kinds: SHOW_OFF,
    move: { ms: 1500, keys: [restKey(0), key(0.5, [0, 0.02, 0], [-360, 0, 0]), key(0.92, [0, 0, 0], [-720, 0, 0]), key(1, [0, 0, 0], [-720, 0, 0])] },
  },
  {
    id: 'roll',
    label: 'Roll show-off',
    kinds: SHOW_OFF,
    move: { ms: 1400, keys: [restKey(0), key(0.3, [0, 0.02, 0], [-15, 0, 45]), key(0.7, [0, 0.02, 0], [-15, 0, -45]), restKey(1)] },
  },
];
