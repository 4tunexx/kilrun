/**
 * Team / gameplay readability overlays for premium FullBody skins.
 * Default bodies use solid albedo tint; premium skins keep detail via emissive accent.
 */

import * as THREE from 'three';
import { getBodyColor, BODY_COLOR_NONE } from './body-colors';
import { paintedBodyMap } from './body-paint';

export interface AppliedTintState {
  bodyColorIndex: number;
  mode: 'albedo' | 'emissive' | 'none';
}

/**
 * Apply gameplay body color to a character scene.
 * - Default mannequin / simple meshes: multiply albedo color
 * - Premium / textured skins (`preferEmissive`): soft emissive rim so teams stay readable
 */
export function applyTeamTint(
  scene: THREE.Object3D,
  bodyColorIndex: number,
  opts?: { preferEmissive?: boolean; intensity?: number }
): AppliedTintState {
  if (bodyColorIndex === BODY_COLOR_NONE || bodyColorIndex < 0) {
    clearTeamTint(scene);
    return { bodyColorIndex: BODY_COLOR_NONE, mode: 'none' };
  }
  const def = getBodyColor(bodyColorIndex);
  if (!def) {
    clearTeamTint(scene);
    return { bodyColorIndex: BODY_COLOR_NONE, mode: 'none' };
  }

  wanted.set(scene, bodyColorIndex);
  const preferEmissive = opts?.preferEmissive ?? false;
  const intensity = opts?.intensity ?? (preferEmissive ? 0.35 : 0);

  for (const mesh of tintTargets(scene, preferEmissive)) {
    const saved = ownMaterials(mesh);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((mat, i) => {
      const std = mat as THREE.MeshStandardMaterial;
      const before = saved[i];
      if (!before || !std.color) return;
      std.color.copy(before.color);
      std.map = before.map;
      if (std.emissive) std.emissive.copy(before.emissive);
      std.emissiveIntensity = before.emissiveIntensity;
      if (preferEmissive) {
        std.emissive?.setHex(def.emissiveAccent);
        std.emissiveIntensity = Math.max(before.emissiveIntensity, intensity);
      } else {
        const painted = before.map && paintedBodyMap(before.map, mesh.geometry, def.materialColor);
        if (painted) {
          std.map = painted;
          std.color.setHex(0xffffff);
        } else {
          // Plain colour meanwhile: over the blue texture it would turn black.
          std.map = null;
          std.color.setHex(def.materialColor);
          // The texture's picture is not in yet: paint again once it is.
          if (before.map && before.tries < 20) {
            before.tries += 1;
            setTimeout(() => {
              if (wanted.get(scene) === bodyColorIndex) applyTeamTint(scene, bodyColorIndex, opts);
            }, 300);
          }
        }
      }
      std.needsUpdate = true;
    });
  }

  return {
    bodyColorIndex,
    mode: preferEmissive ? 'emissive' : 'albedo',
  };
}

interface SavedLook {
  color: THREE.Color;
  map: THREE.Texture | null;
  emissive: THREE.Color;
  emissiveIntensity: number;
  tries: number;
}

const looks = new WeakMap<THREE.Mesh, SavedLook[]>();
/** The colour last asked for, so a late repaint cannot undo a newer one. */
const wanted = new WeakMap<THREE.Object3D, number>();

/**
 * Give the mesh its own materials before painting: characters cloned from one
 * model share them, and a shared material would colour every player alike.
 */
function ownMaterials(mesh: THREE.Mesh): SavedLook[] {
  const known = looks.get(mesh);
  if (known) return known;
  const copy = (m: THREE.Material) => m.clone();
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copy) : copy(mesh.material);
  const saved = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
    const std = m as THREE.MeshStandardMaterial;
    return {
      color: std.color?.clone() ?? new THREE.Color(1, 1, 1),
      map: std.map ?? null,
      emissive: std.emissive?.clone() ?? new THREE.Color(0, 0, 0),
      emissiveIntensity: std.emissiveIntensity ?? 0,
      tries: 0,
    };
  });
  looks.set(mesh, saved);
  return saved;
}

/**
 * Which meshes show the player's colour: the body only, so shop items and the
 * held weapon keep their own. A full costume hides the body, so it glows instead.
 */
function tintTargets(scene: THREE.Object3D, costume: boolean): THREE.Mesh[] {
  const body: THREE.Mesh[] = [];
  const worn: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D, held: boolean) => {
    const inWeapon = held || !!o.userData.isWeaponSkin;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.material && !inWeapon && !mesh.userData.keepFinish) {
      if (mesh.userData.bodyMesh) body.push(mesh);
      worn.push(mesh);
    }
    for (const child of o.children) walk(child, inWeapon);
  };
  walk(scene, false);
  // A custom player model has nothing marked: all of it is the body.
  return costume || !body.length ? worn : body;
}

function clearTeamTint(scene: THREE.Object3D): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const saved = looks.get(mesh);
    if (!saved) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((mat, i) => {
      const std = mat as THREE.MeshStandardMaterial;
      const before = saved[i];
      if (!before || !std.color) return;
      std.color.copy(before.color);
      std.map = before.map;
      std.emissive?.copy(before.emissive);
      std.emissiveIntensity = before.emissiveIntensity;
      std.needsUpdate = true;
    });
  });
}
