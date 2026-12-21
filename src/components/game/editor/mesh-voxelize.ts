/**
 * "Bake mesh collision": approximates an arbitrary (possibly concave/hollow)
 * mesh as a compact set of axis-aligned boxes that follow its visible shape.
 * The engine has no triangle-mesh physics solver (see prefab-storage.ts), so
 * the mesh is sampled on a grid and filled cells are merged into boxes.
 *
 * The grid is not uniform: its lines are placed on the mesh's own flat faces,
 * so walls, door frames, windows, steps and floors come out exact. Only sloped
 * and curved surfaces are approximated, by cells of roughly size / resolution.
 *
 * Output pads use the same local-space convention as `EditorEntity.csgPads`
 * (world units at entity.scale === 1, relative to entity.position) so they
 * flow through the exact same collision export path.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLLISION_SEAM_SKIN } from '@shared/sim-constants';
import type { CsgLocalPad, EditorEntity } from './map-document';
import { detectRamps } from './mesh-ramps';
import { resolveModelSrc } from './model-scan';
import { loadGltf } from '../renderer/asset-loader';
import { isFbxUrl, loadFbxModel } from '../renderer/asset-loader-fbx';

export interface VoxelizeOptions {
  /** Voxel count along the mesh's longest bounding-box axis. Higher = more
   * accurate silhouette but more boxes (and slower). */
  resolution?: number;
  /** Hard cap on exported boxes (live sim scans every pad). Extra detail is
   * merged / re-baked at a coarser resolution instead of exploding pad count. */
  maxPads?: number;
}

const DEFAULT_RESOLUTION = 24;

/** Default cap per Solid — enough for an arch/doorway, cheap on the server. */
export const MAX_MESH_COLLISION_PADS = 64;

/**
 * Bump this whenever a change here would produce different pads for the same
 * model (resolution defaults, containment test, pad merging). Every cached
 * `EditorEntity.meshCollisionBakeKey` stops matching, so existing maps quietly
 * re-bake at the current accuracy on their next Play Test.
 */
export const VOXELIZER_VERSION = 5;

/** Clamp exactly as voxelizeGeometryToPads does, so the key records the
 * options the bake actually ran with rather than what was requested. */
function effectiveVoxelizeOptions(opts?: VoxelizeOptions) {
  return {
    maxPads: Math.max(4, opts?.maxPads ?? MAX_MESH_COLLISION_PADS),
    resolution: Math.max(2, Math.min(32, opts?.resolution ?? DEFAULT_RESOLUTION)),
  };
}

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

/** Non-axis-aligned probes avoid grazing hits along box faces and edges. */
const PROBES = [
  new THREE.Vector3(0.998, 0.0537, 0.0261).normalize(),
  new THREE.Vector3(-0.0413, 0.0291, 0.998).normalize(),
  new THREE.Vector3(0.0317, -0.998, -0.0523).normalize(),
];

/** Some catalog GLBs export duplicate coincident triangles per face (seen on
 * wall-doorway-garage); hits this close together with the same facing are one
 * surface. */
const DUPLICATE_HIT_EPS = 1e-4;

/**
 * Winding count along one ray: +1 leaving a surface, -1 entering. Unlike plain
 * odd/even parity this stays right where a model is built from overlapping
 * closed parts (a frame sunk into a wall).
 */
function windingAlong(bvh: MeshBVH, point: THREE.Vector3, dir: THREE.Vector3): number {
  const hits = bvh.raycast(new THREE.Ray(point, dir), THREE.DoubleSide);
  if (hits.length === 0) return 0;
  hits.sort((a, b) => a.distance - b.distance);
  const surfaces: Array<{ d: number; out: boolean; into: boolean }> = [];
  for (const hit of hits) {
    const facing = hit.face?.normal.dot(dir) ?? 0;
    let surface = surfaces[surfaces.length - 1];
    if (!surface || hit.distance - surface.d > DUPLICATE_HIT_EPS) {
      surface = { d: hit.distance, out: false, into: false };
      surfaces.push(surface);
    }
    if (facing > 0) surface.out = true;
    else if (facing < 0) surface.into = true;
  }
  // Double-sided surfaces carry no direction (every doorway frame in the
  // catalog is built this way): fall back to counting crossings.
  if (surfaces.some((s) => s.out && s.into)) return surfaces.length % 2;
  return surfaces.reduce((sum, s) => sum + (s.out ? 1 : s.into ? -1 : 0), 0);
}

/** Majority vote of three probes, so a small hole in a mesh can't flip a cell. */
function isPointInside(bvh: MeshBVH, point: THREE.Vector3): boolean {
  const first = windingAlong(bvh, point, PROBES[0]) !== 0;
  const second = windingAlong(bvh, point, PROBES[1]) !== 0;
  if (first === second) return first;
  return windingAlong(bvh, point, PROBES[2]) !== 0;
}

type Axis = 0 | 1 | 2;

/** Coordinates of the mesh's flat faces on one axis, largest area first. */
function facePlanes(tris: Float32Array, axis: Axis): number[] {
  const areas = new Map<number, number>();
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  for (let i = 0; i < tris.length; i += 9) {
    const p = tris[i + axis];
    if (Math.abs(tris[i + 3 + axis] - p) > 5e-4 || Math.abs(tris[i + 6 + axis] - p) > 5e-4) continue;
    const area =
      Math.abs(
        (tris[i + 3 + u] - tris[i + u]) * (tris[i + 6 + v] - tris[i + v]) -
          (tris[i + 6 + u] - tris[i + u]) * (tris[i + 3 + v] - tris[i + v])
      ) / 2;
    const key = Math.round(p * 1000);
    areas.set(key, (areas.get(key) ?? 0) + area);
  }
  return [...areas.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key / 1000);
}

/** Grid lines for one axis: the mesh's own faces, then even fill between them. */
function gridLines(tris: Float32Array, axis: Axis, min: number, max: number, cell: number): number[] {
  const lines = [min, max];
  const closest = Math.min(cell * 0.35, 0.02);
  for (const p of facePlanes(tris, axis)) {
    if (lines.length >= 40) break;
    if (p <= min || p >= max) continue;
    if (lines.every((l) => Math.abs(l - p) >= closest)) lines.push(p);
  }
  lines.sort((a, b) => a - b);
  const out = [lines[0]];
  for (let i = 1; i < lines.length; i++) {
    const from = lines[i - 1];
    const span = lines[i] - from;
    const parts = Math.max(1, Math.ceil(span / cell - 0.05));
    for (let k = 1; k <= parts; k++) out.push(from + (span * k) / parts);
  }
  return out;
}

/** A flat sheet (floor decal, plane) has no inside: test its outline instead. */
function insideSheet(tris: Float32Array, point: THREE.Vector3, thin: Axis): boolean {
  const u = (thin + 1) % 3;
  const v = (thin + 2) % 3;
  const pu = point.getComponent(u);
  const pv = point.getComponent(v);
  for (let i = 0; i < tris.length; i += 9) {
    const side = (a: number, b: number) =>
      (tris[i + b + u] - tris[i + a + u]) * (pv - tris[i + a + v]) -
      (tris[i + b + v] - tris[i + a + v]) * (pu - tris[i + a + u]);
    const d0 = side(0, 3);
    const d1 = side(3, 6);
    const d2 = side(6, 0);
    if (Math.abs(d0) + Math.abs(d1) + Math.abs(d2) < 1e-9) continue;
    if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) return true;
  }
  return false;
}

interface Cell {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** Greedy 3D run-merge (X runs, then matching Y rows, then matching Z layers). */
function mergeOccupancyToBoxes(
  occ: Uint8Array,
  nx: number,
  ny: number,
  nz: number
): Cell[] {
  const idx = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const used = new Uint8Array(nx * ny * nz);
  const boxes: Cell[] = [];

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      let x = 0;
      while (x < nx) {
        if (!occ[idx(x, y, z)] || used[idx(x, y, z)]) {
          x++;
          continue;
        }
        let x1 = x + 1;
        while (x1 < nx && occ[idx(x1, y, z)] && !used[idx(x1, y, z)]) x1++;

        let y1 = y + 1;
        rowGrow: while (y1 < ny) {
          for (let xi = x; xi < x1; xi++) {
            if (!occ[idx(xi, y1, z)] || used[idx(xi, y1, z)]) break rowGrow;
          }
          y1++;
        }

        let z1 = z + 1;
        layerGrow: while (z1 < nz) {
          for (let yi = y; yi < y1; yi++) {
            for (let xi = x; xi < x1; xi++) {
              if (!occ[idx(xi, yi, z1)] || used[idx(xi, yi, z1)]) break layerGrow;
            }
          }
          z1++;
        }

        for (let zi = z; zi < z1; zi++) {
          for (let yi = y; yi < y1; yi++) {
            for (let xi = x; xi < x1; xi++) used[idx(xi, yi, zi)] = 1;
          }
        }
        boxes.push({ x0: x, x1, y0: y, y1, z0: z, z1 });
        x = x1;
      }
    }
  }
  return boxes;
}

/** Merge AABB pads that almost form a larger box (little empty volume). */
export function compactCollisionPads(pads: CsgLocalPad[], maxPads: number): CsgLocalPad[] {
  if (pads.length <= maxPads) return pads;
  const list = pads.map((p) => ({ ...p }));
  const vol = (p: CsgLocalPad) => p.hx * p.hy * p.hz * 8;
  let merged = true;
  while (merged && list.length > maxPads) {
    merged = false;
    outer: for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const minX = Math.min(a.cx - a.hx, b.cx - b.hx);
        const maxX = Math.max(a.cx + a.hx, b.cx + b.hx);
        const minY = Math.min(a.cy - a.hy, b.cy - b.hy);
        const maxY = Math.max(a.cy + a.hy, b.cy + b.hy);
        const minZ = Math.min(a.cz - a.hz, b.cz - b.hz);
        const maxZ = Math.max(a.cz + a.hz, b.cz + b.hz);
        const unionVol = (maxX - minX) * (maxY - minY) * (maxZ - minZ);
        if (unionVol > (vol(a) + vol(b)) * 1.2) continue;
        list[i] = {
          cx: (minX + maxX) / 2,
          cy: (minY + maxY) / 2,
          cz: (minZ + maxZ) / 2,
          hx: (maxX - minX) / 2,
          hy: (maxY - minY) / 2,
          hz: (maxZ - minZ) / 2,
        };
        list.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }
  if (list.length <= maxPads) return list;
  list.sort((a, b) => vol(b) - vol(a));
  return list.slice(0, maxPads);
}

function voxelizeAtResolution(
  geometry: THREE.BufferGeometry,
  resolution: number
): CsgLocalPad[] {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box || box.isEmpty()) return [];
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim <= 1e-6) return [];
  const cell = maxDim / resolution;

  // Work on a private copy: building the BVH reorders the index buffer.
  const soup = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const tris = new Float32Array(soup.getAttribute('position').count * 3);
  const position = soup.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    tris[i * 3] = position.getX(i);
    tris[i * 3 + 1] = position.getY(i);
    tris[i * 3 + 2] = position.getZ(i);
  }

  const extents = [size.x, size.y, size.z];
  const thinAxis = extents.findIndex((e) => e < 1e-3);
  const sheet = thinAxis < 0 ? null : (thinAxis as Axis);
  const lines = ([0, 1, 2] as Axis[]).map((axis) =>
    axis === sheet
      ? [box.min.getComponent(axis), box.max.getComponent(axis)]
      : gridLines(tris, axis, box.min.getComponent(axis), box.max.getComponent(axis), cell)
  );
  const [xs, ys, zs] = lines;
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const nz = zs.length - 1;

  const bvh = new MeshBVH(soup);
  const occ = new Uint8Array(nx * ny * nz);
  const idx = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const p = new THREE.Vector3();
  for (let zi = 0; zi < nz; zi++) {
    for (let yi = 0; yi < ny; yi++) {
      for (let xi = 0; xi < nx; xi++) {
        // A hair off centre so samples don't land exactly on diagonal faces.
        p.set(
          xs[xi] + (xs[xi + 1] - xs[xi]) * 0.5013,
          ys[yi] + (ys[yi + 1] - ys[yi]) * 0.4987,
          zs[zi] + (zs[zi + 1] - zs[zi]) * 0.5007
        );
        const filled = sheet === null ? isPointInside(bvh, p) : insideSheet(tris, p, sheet);
        if (filled) occ[idx(xi, yi, zi)] = 1;
      }
    }
  }
  // A model with no enclosed volume at all (an open shell, a single curved
  // sheet) collides where its surface is.
  if (!occ.includes(1)) {
    const probe = new THREE.Box3();
    const identity = new THREE.Matrix4();
    for (let zi = 0; zi < nz; zi++) {
      for (let yi = 0; yi < ny; yi++) {
        for (let xi = 0; xi < nx; xi++) {
          probe.min.set(xs[xi], ys[yi], zs[zi]);
          probe.max.set(xs[xi + 1], ys[yi + 1], zs[zi + 1]);
          probe.expandByScalar(-1e-4);
          if (bvh.intersectsBox(probe, identity)) occ[idx(xi, yi, zi)] = 1;
        }
      }
    }
  }
  soup.dispose();

  // Adjacent boxes get a hair of overlap so nothing slips through the seam.
  // Keep it tiny: any visible growth is an invisible wall (or, on +Y, a
  // character hovering above the surface).
  const SKIN = COLLISION_SEAM_SKIN;
  const Y_SKIN = 0.002;
  return mergeOccupancyToBoxes(occ, nx, ny, nz).map((b) => ({
    cx: (xs[b.x0] + xs[b.x1]) / 2,
    cy: (ys[b.y0] + ys[b.y1]) / 2,
    cz: (zs[b.z0] + zs[b.z1]) / 2,
    hx: Math.max(0.005, (xs[b.x1] - xs[b.x0]) / 2) + SKIN,
    hy: Math.max(0.005, (ys[b.y1] - ys[b.y0]) / 2) + Y_SKIN,
    hz: Math.max(0.005, (zs[b.z1] - zs[b.z0]) / 2) + SKIN,
  }));
}

/** Voxelize local (pre-entity-transform) geometry into a compact box list. */
export function voxelizeGeometryToPads(
  geometry: THREE.BufferGeometry,
  opts?: VoxelizeOptions
): CsgLocalPad[] {
  const { maxPads, resolution: startResolution } = effectiveVoxelizeOptions(opts);
  let resolution = startResolution;
  let pads = voxelizeAtResolution(geometry, resolution);
  while (pads.length > maxPads && resolution > 6) {
    resolution = Math.max(6, Math.floor(resolution * 0.8));
    pads = voxelizeAtResolution(geometry, resolution);
  }
  // Flat walkable slopes are baked as smooth ramp pads alongside the boxes (trimmed to them at export).
  return [...compactCollisionPads(pads, maxPads), ...detectRamps(geometry)];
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

/** Bake mesh collision for a catalog/library prop — loads its real geometry
 * and voxelizes it. Throws on unsupported model types / load failures; the
 * caller (Properties panel) is expected to catch and surface that message. */
export async function bakeMeshCollisionForEntity(
  e: EditorEntity,
  opts?: VoxelizeOptions
): Promise<CsgLocalPad[]> {
  const geometry = await entityLocalRenderGeometry(e);
  try {
    const pads = voxelizeGeometryToPads(geometry, opts);
    if (!pads.length) {
      throw new Error('Could not find any solid volume in this model to bake.');
    }
    return pads;
  } finally {
    geometry.dispose();
  }
}
