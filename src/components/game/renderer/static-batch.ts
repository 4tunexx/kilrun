/**
 * Draws still scenery in as few calls as possible: meshes that look the same
 * are merged into one per area of the map. The originals stay where they are,
 * undrawn, so camera and shot raycasts behave exactly as before.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EditorEntity } from '../editor/map-document';
import { ensurePlatformMotion } from '../editor/map-document';

/** Side of one merge area, so what is off screen can still be culled. */
const CELL = 40;

/** Every string any entity mentions, so triggers' targets are left alone. */
export function mentionedStrings(entities: EditorEntity[]): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (typeof value === 'string') found.add(value);
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) if (key !== 'id') walk(inner);
    }
  };
  entities.forEach(walk);
  return found;
}

/** True when nothing in the game ever moves, hides or restyles this entity. */
export function isStaticScenery(ent: EditorEntity, mentioned: Set<string>): boolean {
  return (
    ent.kind === 'prop' &&
    !mentioned.has(ent.id) &&
    !ent.reactive?.enabled &&
    !ent.solidFx?.enabled &&
    !ent.spinHazard?.enabled &&
    !ent.ambient &&
    !ent.animation?.defaultClip &&
    (ent.animation?.trigger ?? 'none') === 'none' &&
    !(ent.glow?.enabled && ent.glow.pulse && ent.glow.pulse !== 'none') &&
    (ent.opacity ?? 1) >= 1 &&
    !ensurePlatformMotion(ent).enabled
  );
}

const textureKey = (tex: THREE.Texture | null): string => {
  if (!tex) return '';
  const image = tex.image as { src?: string } | undefined;
  return `${image?.src || tex.source.uuid}|${tex.wrapS}|${tex.wrapT}|${tex.colorSpace}`;
};

/** What two meshes must share to be drawn together, or null if this one must stay alone. */
function lookKey(mesh: THREE.Mesh): string | null {
  const m = mesh.material;
  if (Array.isArray(m) || !(m instanceof THREE.MeshStandardMaterial)) return null;
  if (m.transparent || m.opacity < 1) return null;
  if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return null;
  if (Object.keys(mesh.geometry.morphAttributes).length) return null;
  const extras = [m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap, m.aoMap, m.alphaMap, m.lightMap];
  if (m.map && extras.some(Boolean)) {
    m.map.updateMatrix();
    // The extra maps read the same UVs, so those cannot be rewritten.
    if (!m.map.matrix.equals(new THREE.Matrix3())) return null;
  }
  const { bloom, bloomStrength, bloomColor, skipBloom } = mesh.userData;
  return [
    m.type, m.color.getHex(), m.emissive.getHex(), m.emissiveIntensity, m.roughness, m.metalness,
    m.side, m.flatShading, m.vertexColors, m.alphaTest, m.toneMapped, m.envMapIntensity,
    textureKey(m.map), ...extras.map(textureKey),
    mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, bloom, bloomStrength, bloomColor, skipBloom,
  ].join(',');
}

/** A world-space float copy of a mesh's geometry with its texture placement written into the UVs. */
function worldGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const source = mesh.geometry;
  const material = mesh.material as THREE.MeshStandardMaterial;
  const count = source.getAttribute('position').count;
  const out = new THREE.BufferGeometry();
  const copy = (name: string, size: number, fill: number) => {
    const from = source.getAttribute(name);
    const data = new Float32Array(count * size).fill(fill);
    if (from) {
      for (let i = 0; i < count; i += 1) {
        for (let k = 0; k < Math.min(size, from.itemSize); k += 1) data[i * size + k] = from.getComponent(i, k);
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  };
  copy('position', 3, 0);
  copy('normal', 3, 0);
  copy('uv', 2, 0);
  if (material.vertexColors) copy('color', 3, 1);
  out.setIndex(source.index ? Array.from(source.index.array) : Array.from({ length: count }, (_, i) => i));
  if (material.map) {
    material.map.updateMatrix();
    (out.getAttribute('uv') as THREE.BufferAttribute).applyMatrix3(material.map.matrix);
  }
  out.applyMatrix4(mesh.matrixWorld);
  return out;
}

export interface StaticBatch {
  /** How many meshes were merged, and into how many. */
  merged: number;
  batches: number;
  dispose(): void;
}

/** Merge the meshes under `roots` (already filtered with {@link isStaticScenery}) into `parent`. */
export function batchStaticScenery(parent: THREE.Object3D, roots: THREE.Object3D[]): StaticBatch {
  const groups = new Map<string, THREE.Mesh[]>();
  const at = new THREE.Vector3();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      // A mirrored mesh would merge inside out.
      if (!mesh.isMesh || mesh.matrixWorld.determinant() < 0) return;
      const key = lookKey(mesh);
      if (key === null) return;
      at.setFromMatrixPosition(mesh.matrixWorld);
      const cell = `${key}@${Math.round(at.x / CELL)},${Math.round(at.z / CELL)}`;
      const list = groups.get(cell);
      if (list) list.push(mesh);
      else groups.set(cell, [mesh]);
    });
  }

  const holder = new THREE.Group();
  holder.name = 'static-scenery';
  const hidden: THREE.Mesh[] = [];
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(worldGeometry);
    const geometry = mergeGeometries(parts, false);
    parts.forEach((part) => part.dispose());
    if (!geometry) continue;
    const first = meshes[0];
    const material = (first.material as THREE.MeshStandardMaterial).clone();
    if (material.map) {
      const map = material.map.clone();
      map.repeat.set(1, 1);
      map.offset.set(0, 0);
      map.center.set(0, 0);
      map.rotation = 0;
      map.needsUpdate = true;
      material.map = map;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    const { bloom, bloomStrength, bloomColor, skipBloom } = first.userData;
    mesh.userData = { bloom, bloomStrength, bloomColor, skipBloom };
    holder.add(mesh);
    for (const original of meshes) {
      original.visible = false;
      hidden.push(original);
    }
  }
  parent.add(holder);

  return {
    merged: hidden.length,
    batches: holder.children.length,
    dispose() {
      for (const mesh of holder.children as THREE.Mesh[]) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        mesh.geometry.dispose();
        material.map?.dispose();
        material.dispose();
      }
      holder.clear();
      holder.removeFromParent();
      hidden.forEach((mesh) => (mesh.visible = true));
      hidden.length = 0;
    },
  };
}
