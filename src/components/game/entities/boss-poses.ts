/**
 * Hero poses for a boss's introduction. Each arm bone is aimed in a direction
 * (body space: x = outward from that side, y = up, z = forward), so a pose does
 * not depend on how the rig's bones happen to be rolled.
 */
import * as THREE from 'three';

type Dir = [number, number, number];
type Arm = [upper: Dir, lower: Dir];

export interface BossPose {
  name: string;
  left: Arm;
  right: Arm;
  /** Chin up (negative) or lowered glare (positive), radians. */
  lean: number;
}

export const BOSS_POSES: BossPose[] = [
  { name: 'arms crossed', left: [[0.3, -0.8, 0.5], [-1, 0.08, 0.45]], right: [[0.3, -0.75, 0.6], [-1, 0.22, 0.6]], lean: -0.1 },
  { name: 'flex', left: [[1, 0.1, 0], [-0.15, 1, 0.15]], right: [[1, 0.1, 0], [-0.15, 1, 0.15]], lean: -0.05 },
  { name: 'hands on hips', left: [[0.8, -0.6, -0.1], [-0.75, -0.6, 0.25]], right: [[0.8, -0.6, -0.1], [-0.75, -0.6, 0.25]], lean: -0.16 },
  { name: 'pointing', left: [[0.75, -0.65, 0], [-0.7, -0.6, 0.3]], right: [[0.15, 0.02, 1], [0.05, 0.02, 1]], lean: 0.14 },
  { name: 'fist in palm', left: [[0.35, -0.7, 0.6], [-0.75, 0.2, 0.65]], right: [[0.35, -0.7, 0.6], [-0.75, 0.2, 0.65]], lean: 0.18 },
  { name: 'fist raised', left: [[0.35, -0.95, 0], [0.15, -1, 0.1]], right: [[0.45, 0.9, 0.1], [0, 1, 0.1]], lean: -0.14 },
  { name: 'arms wide', left: [[1, 0.3, 0.15], [0.85, 0.5, 0.25]], right: [[1, 0.3, 0.15], [0.85, 0.5, 0.25]], lean: -0.24 },
];

const BONE = /^DEF-(upper_?arm|forearm|hand)\.?([LR])$/i;
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const want = new THREE.Vector3();
const turn = new THREE.Quaternion();
const world = new THREE.Quaternion();
const parent = new THREE.Quaternion();
const facing = new THREE.Quaternion();

/** Point `bone` (towards its `child`) along `dir`, given in the space of `body`. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, body: THREE.Object3D, dir: Dir, side: number, weight: number) {
  bone.updateWorldMatrix(true, true);
  bone.getWorldPosition(from);
  child.getWorldPosition(to);
  to.sub(from).normalize();
  want.set(dir[0] * side, dir[1], dir[2]).normalize().applyQuaternion(body.getWorldQuaternion(facing));
  turn.setFromUnitVectors(to, want);
  if (weight < 1) turn.slerp(world.identity(), 1 - weight);
  bone.getWorldQuaternion(world).premultiply(turn);
  bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(world));
}

/** Call after the animation has posed the skeleton for this frame. */
export function applyBossPose(body: THREE.Object3D, pose: BossPose, weight: number) {
  const bones = new Map<string, THREE.Object3D>();
  body.traverse((o) => {
    const match = BONE.exec(o.name);
    if (match) bones.set(`${match[1]!.toLowerCase().replace('_', '')}.${match[2]!.toUpperCase()}`, o);
  });
  body.updateWorldMatrix(true, true);
  for (const [letter, arm] of [['L', pose.left], ['R', pose.right]] as const) {
    const upper = bones.get(`upperarm.${letter}`);
    const lower = bones.get(`forearm.${letter}`);
    const hand = bones.get(`hand.${letter}`);
    if (!upper || !lower || !hand) continue;
    // Which way is "outward" for this arm, measured rather than assumed.
    const side = Math.sign(body.worldToLocal(upper.getWorldPosition(new THREE.Vector3())).x) || 1;
    aim(upper, lower, body, arm[0], side, weight);
    aim(lower, hand, body, arm[1], side, weight);
  }
}
