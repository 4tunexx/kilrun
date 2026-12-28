/** Mesh collision for props: which ones need it, and fitting it once per model. The fitting itself is in voxelize-core.ts. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CsgLocalPad, EditorEntity } from './map-document';
import { resolveModelSrc } from './model-scan';
import { loadGltf } from '../renderer/asset-loader';
import { isFbxUrl, loadFbxModel } from '../renderer/asset-loader-fbx';
import { fitInBackground, keptPads, keepPads } from './mesh-fit-worker';
import { VOXELIZER_VERSION, effectiveVoxelizeOptions, type VoxelizeOptions } from './voxelize-core';

export {
  MAX_MESH_COLLISION_PADS,
  VOXELIZER_VERSION,
  compactCollisionPads,
  voxelizeGeometryToPads,
  type VoxelizeOptions,
} from './voxelize-core';

/**
 * Fingerprints everything `bakeMeshCollisionForEntity` actually reads: the
 * resolved model source and the voxelize options. Entity scale and
 * collisionSize are deliberately absent — pads are baked in local space at
 * scale 1 and scaled during export (see localPadsToSimPads in
 * prefab-storage.ts), so rescaling an instance cannot change the bake.
 * Returns null when the entity has no bakeable model.
 */
export function meshCollisionBakeKeyFor(
  e: Pick<EditorEntity, 'model' | 'customModelUrl'>,
  opts?: VoxelizeOptions
): string | null {
  const src = resolveModelSrc(e.model, e.customModelUrl);
  if (!src) return null;
  const { maxPads, resolution } = effectiveVoxelizeOptions(opts);
  return `v${VOXELIZER_VERSION}|r${resolution}|p${maxPads}|${src}`;
}

/** True when `e` has no usable bake for its current model/voxelizer. */
export function needsMeshCollisionBake(e: EditorEntity, opts?: VoxelizeOptions): boolean {
  if (!e.meshCollisionPads?.length) return true;
  const key = meshCollisionBakeKeyFor(e, opts);
  // No key derivable (unsupported model) — leave whatever pads exist alone.
  if (!key) return false;
  return e.meshCollisionBakeKey !== key;
}

export function isObjectVisibleInHierarchy(object: THREE.Object3D): boolean {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

/** Merge visible model meshes in the same planted local space used by the renderer. */
export function collisionGeometryFromScene(scene: THREE.Object3D): THREE.BufferGeometry {
  scene.updateMatrixWorld(true);
  const geometries: THREE.BufferGeometry[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !isObjectVisibleInHierarchy(mesh)) return;
    let g = mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position') g.deleteAttribute(key);
    }
    if (g.index) {
      const nonIndexed = g.toNonIndexed();
      g.dispose();
      g = nonIndexed;
    }
    geometries.push(g);
  });
  if (!geometries.length) throw new Error('No mesh geometry found in this model.');
  const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
  if (geometries.length > 1) geometries.forEach((g) => g.dispose());
  if (!merged) throw new Error('Could not merge model geometry.');

  // Same bottom-align + XZ-center convention every renderer applies via
  // plantLocalFeet, so voxel-space matches where the mesh visually sits
  // relative to entity.position (see map-play-preview.tsx / editor-viewport.ts).
  merged.computeBoundingBox();
  const box = merged.boundingBox!;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  merged.translate(-cx, -box.min.y, -cz);
  return merged;
}

async function entityLocalRenderGeometry(e: EditorEntity): Promise<THREE.BufferGeometry> {
  const src = resolveModelSrc(e.model, e.customModelUrl);
  if (!src) throw new Error('This model type isn\'t supported for mesh collision baking yet.');
  const scene = isFbxUrl(src) ? (await loadFbxModel(src)).scene : (await loadGltf(src)).scene;
  return collisionGeometryFromScene(scene);
}

/** Being fitted now, or done: twenty copies of a crate are fitted once. */
const fits = new Map<string, Promise<CsgLocalPad[]>>();

async function fit(e: EditorEntity, key: string | null, opts?: VoxelizeOptions): Promise<CsgLocalPad[]> {
  const kept = key ? keptPads(key) : null;
  if (kept) return kept;
  const geometry = await entityLocalRenderGeometry(e);
  try {
    const pads = await fitInBackground(geometry, opts);
    if (!pads.length) {
      throw new Error('Could not find any solid volume in this model to bake.');
    }
    if (key) keepPads(key, pads);
    return pads;
  } finally {
    geometry.dispose();
  }
}

/** Bake mesh collision for a catalog/library prop — loads its real geometry
 * and voxelizes it. Throws on unsupported model types / load failures; the
 * caller (Properties panel) is expected to catch and surface that message. */
export async function bakeMeshCollisionForEntity(
  e: EditorEntity,
  opts?: VoxelizeOptions
): Promise<CsgLocalPad[]> {
  const key = meshCollisionBakeKeyFor(e, opts);
  let pending = key ? fits.get(key) : undefined;
  if (!pending) {
    pending = fit(e, key, opts);
    if (key) {
      fits.set(key, pending);
      pending.catch(() => fits.delete(key));
    }
  }
  return (await pending).map((p) => ({ ...p }));
}
