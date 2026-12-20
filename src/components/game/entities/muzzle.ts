/**
 * Where a held gun's barrel ends. A weapon holder is turned so that its own +Z
 * runs along the barrel, so the tip is the far end of the model on that axis.
 */
import * as THREE from 'three';

interface Tip {
  /** The model this was measured from, so a swapped weapon is measured again. */
  key: string;
  point: THREE.Vector3;
}

function measureBox(holder: THREE.Object3D): THREE.Box3 | null {
  holder.updateWorldMatrix(true, true);
  const toHolder = holder.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  holder.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    part.copy(mesh.geometry.boundingBox!).applyMatrix4(toHolder.clone().multiply(mesh.matrixWorld));
    box.union(part);
  });
  return box.isEmpty() ? null : box;
}

function measure(holder: THREE.Object3D): THREE.Vector3 | null {
  const box = measureBox(holder);
  if (!box) return null;
  const centre = box.getCenter(new THREE.Vector3());
  // The barrel sits in the upper part of a gun; the grip hangs below it.
  const height = box.max.y - box.min.y;
  return new THREE.Vector3(centre.x, centre.y + height * 0.22, box.max.z);
}

/** World position of the barrel's end, and optionally the way it points. */
export function weaponMuzzle(
  holder: THREE.Object3D,
  out: THREE.Vector3,
  direction?: THREE.Vector3
): boolean {
  const key = holder.children.map((c) => c.uuid).join();
  let tip = holder.userData.muzzle as Tip | undefined;
  if (!tip || tip.key !== key) {
    const point = measure(holder);
    if (!point) return false;
    tip = { key, point };
    holder.userData.muzzle = tip;
  }
  holder.updateWorldMatrix(true, false);
  out.copy(tip.point).applyMatrix4(holder.matrixWorld);
  if (direction) direction.set(0, 0, 1).transformDirection(holder.matrixWorld);
  return true;
}

/** The weapon's size in its own frame (+Z along the barrel), measured once per model. */
export function weaponBounds(holder: THREE.Object3D): { min: THREE.Vector3; max: THREE.Vector3 } | null {
  const key = holder.children.map((c) => c.uuid).join();
  const cached = holder.userData.bounds as { key: string; min: THREE.Vector3; max: THREE.Vector3 } | undefined;
  if (cached && cached.key === key) return cached;
  const box = measureBox(holder);
  if (!box) return null;
  const bounds = { key, min: box.min.clone(), max: box.max.clone() };
  holder.userData.bounds = bounds;
  return bounds;
}
