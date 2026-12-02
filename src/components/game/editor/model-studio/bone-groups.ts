/** Selectable body parts of the Rigify DEF- skeleton. */
import { swapSide } from './anim-doc';

export interface BoneGroup {
  id: string;
  label: string;
  bones: string[];
}

const arm = (s: 'L' | 'R') => new RegExp(`^DEF-(shoulder|upper_arm|forearm|hand)\\.?${s}`);
const fingers = (s: 'L' | 'R') => new RegExp(`^DEF-(f_|thumb|palm).*${s}$`);
const leg = (s: 'L' | 'R') => new RegExp(`^DEF-(thigh|shin|foot|toe)\\.?${s}`);

const PARTS: [string, string, RegExp[]][] = [
  ['all', 'Whole body', [/^DEF-/, /^rig$/]],
  ['upper', 'Upper body', [/^DEF-spine\.?00[1-6]$/, arm('L'), arm('R'), fingers('L'), fingers('R')]],
  ['lower', 'Lower body', [/^DEF-spine$/, /^DEF-pelvis/, leg('L'), leg('R')]],
  ['head', 'Head & neck', [/^DEF-spine\.?00[456]$/]],
  ['torso', 'Torso', [/^DEF-spine\.?00[123]$/, /^DEF-breast/]],
  ['hips', 'Hips', [/^DEF-spine$/, /^DEF-pelvis/, /^rig$/]],
  ['armL', 'Left arm', [arm('L')]],
  ['armR', 'Right arm', [arm('R')]],
  ['handL', 'Left fingers', [fingers('L')]],
  ['handR', 'Right fingers', [fingers('R')]],
  ['legL', 'Left leg', [leg('L')]],
  ['legR', 'Right leg', [leg('R')]],
];

export function bodyParts(bones: string[]): BoneGroup[] {
  return PARTS.map(([id, label, patterns]) => ({
    id,
    label,
    bones: bones.filter((b) => patterns.some((p) => p.test(b))),
  })).filter((g) => g.bones.length);
}

/** Add the opposite-side partner of every sided bone that exists on the rig. */
export function withMirrored(selection: string[], bones: string[]): string[] {
  const out = new Set(selection);
  for (const bone of selection) {
    const other = swapSide(bone);
    if (bones.includes(other)) out.add(other);
  }
  return [...out];
}

/**
 * A plain click replaces the selection; an additive one adds (the last bone is
 * the primary, which carries the gizmo) or removes an already selected bone.
 */
export function pickBones(selection: string[], picked: string[], additive: boolean): string[] {
  if (!additive) return picked;
  if (picked.length === 1 && selection.includes(picked[0]!)) {
    return selection.filter((b) => b !== picked[0]);
  }
  return [...selection.filter((b) => !picked.includes(b)), ...picked];
}

export function shortBoneName(bone: string): string {
  return bone.replace(/^DEF-/, '').replace(/^f_/, '');
}
