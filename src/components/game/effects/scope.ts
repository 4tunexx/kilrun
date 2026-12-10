/**
 * Sniper scopes, CS style: right click steps through the zoom levels and the
 * view moves to the shooter's eye. Shared by Play Test and the live match.
 */
import * as THREE from 'three';

/** Zoom fields of view for a weapon; empty = it has no scope. */
export function scopeLevels(fireMode: string | undefined, adsZoomFov: number | undefined): number[] {
  const fov = Number(adsZoomFov) || 0;
  if (fireMode !== 'bolt' || fov <= 0 || fov >= 45) return [];
  // Light scouts get one level, the heavier rifles a second, closer one.
  return fov >= 30 ? [fov] : [fov + 8, fov / 2];
}

export const EYE_HEIGHT = 1.55;

const _eye = new THREE.Vector3();

/** Put the camera at the eye, looking along yaw / pitch. */
export function placeScopeCamera(
  camera: THREE.PerspectiveCamera,
  feet: THREE.Vector3,
  yaw: number,
  pitch: number,
  fov: number
) {
  _eye.set(feet.x, feet.y + EYE_HEIGHT, feet.z);
  camera.position.copy(_eye);
  camera.lookAt(
    _eye.x + Math.sin(yaw) * Math.cos(pitch),
    _eye.y + Math.sin(pitch),
    _eye.z + Math.cos(yaw) * Math.cos(pitch)
  );
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
