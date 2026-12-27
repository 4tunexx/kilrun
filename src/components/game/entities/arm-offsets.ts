/**
 * The maths of a weapon's arm offsets: degrees of [raise, out, twist] added to a
 * joint's animated rotation. `applyArmTurn` is what the game draws; `solveArmTurn`
 * is its inverse, so a joint can be dragged in Model Studio and saved as numbers.
 */
import * as THREE from 'three';

export type Turn = [number, number, number];

const SIDEWAYS = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const rad = THREE.MathUtils.degToRad;
const LIMIT = 180;

/** How the parent bones turn this one, up to (not including) the avatar root. */
export function parentTurn(bone: THREE.Object3D, root: THREE.Object3D): THREE.Quaternion {
  const out = new THREE.Quaternion();
  for (let n = bone.parent; n && n !== root; n = n.parent) out.premultiply(n.quaternion);
  return out;
}

/** Raise and out, as a turn in avatar space. `outward` is which way "out" goes on this side. */
function swing(turn: Turn, outward: number): THREE.Quaternion {
  return new THREE.Quaternion()
    .setFromAxisAngle(UP, rad(turn[1]) * outward)
    .multiply(new THREE.Quaternion().setFromAxisAngle(SIDEWAYS, -rad(turn[0])));
}

/** A bone's own Y runs along its length. */
const roll = (turn: Turn) => new THREE.Quaternion().setFromAxisAngle(UP, rad(turn[2]));

/** The joint's rotation with the offsets on it. */
export function applyArmTurn(animated: THREE.Quaternion, parent: THREE.Quaternion, turn: Turn, outward: number): THREE.Quaternion {
  return parent.clone().invert().multiply(swing(turn, outward)).multiply(parent).multiply(animated).multiply(roll(turn));
}

/** The animated rotation underneath a joint that already carries `turn`. */
export function withoutArmTurn(final: THREE.Quaternion, parent: THREE.Quaternion, turn: Turn, outward: number): THREE.Quaternion {
  return parent.clone().invert().multiply(swing(turn, outward).invert()).multiply(parent).multiply(final).multiply(roll(turn).invert());
}

/** The rotation from `from` to `to` as a vector (axis × angle). */
function difference(to: THREE.Quaternion, from: THREE.Quaternion): THREE.Vector3 {
  const d = to.clone().multiply(from.clone().invert());
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const length = Math.hypot(d.x, d.y, d.z);
  if (length < 1e-9) return new THREE.Vector3();
  return new THREE.Vector3(d.x, d.y, d.z).multiplyScalar((2 * Math.atan2(length, d.w)) / length);
}

/**
 * The offsets that bring the joint from `animated` to `wanted`, starting the
 * search at `from` so a small drag gives a small change.
 */
export function solveArmTurn(
  wanted: THREE.Quaternion,
  animated: THREE.Quaternion,
  parent: THREE.Quaternion,
  outward: number,
  from: Turn = [0, 0, 0]
): Turn {
  const at: Turn = [...from];
  const reached = (t: Turn) => applyArmTurn(animated, parent, t, outward);
  const STEP = 0.5;
  for (let i = 0; i < 30; i += 1) {
    const now = reached(at);
    const miss = difference(wanted, now);
    if (miss.length() < 1e-4) break;
    // How each of the three numbers moves the joint from here.
    const [a, b, c] = [0, 1, 2].map((k) => {
      const next: Turn = [...at];
      next[k]! += STEP;
      return difference(reached(next), now).divideScalar(STEP);
    }) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    // Damped least squares: stays calm when two numbers do the same thing.
    const j = new THREE.Matrix3().set(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z);
    const jt = j.clone().transpose();
    const normal = jt.clone().multiply(j);
    const e = normal.elements;
    const damp = 1e-6;
    e[0]! += damp;
    e[4]! += damp;
    e[8]! += damp;
    const stepBy = miss.applyMatrix3(jt).applyMatrix3(normal.invert());
    const size = Math.max(1, stepBy.length() / 25);
    at[0] = THREE.MathUtils.clamp(at[0] + stepBy.x / size, -LIMIT, LIMIT);
    at[1] = THREE.MathUtils.clamp(at[1] + stepBy.y / size, -LIMIT, LIMIT);
    at[2] = THREE.MathUtils.clamp(at[2] + stepBy.z / size, -LIMIT, LIMIT);
  }
  return at.map((v) => Math.round(v * 10) / 10) as Turn;
}
