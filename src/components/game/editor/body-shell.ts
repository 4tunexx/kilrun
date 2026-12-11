/**
 * Body shells: a layer grown over one part of the player's own body (a glove
 * over the hand, a greave over the shin…) by pushing that part's skin outwards,
 * with optional spikes. The shell is skinned to the avatar's own skeleton, so
 * it follows every animation; spikes ride on the bones.
 */
import * as THREE from 'three';
import type { BodyPartId, ShellSide, SkinShell, SkinShellSpikes } from '@/lib/player-skins';
import { BODY_PARTS } from '@/lib/player-skins';

/** Names of the objects this file adds, so a rebuild can remove them. */
export const SHELL_NAME_PREFIX = 'skin_shell_';

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Which side a bone belongs to (Rigify "…L" / Mixamo "Left…"), if any. */
export function boneSide(name: string): 'left' | 'right' | null {
  const n = normName(name);
  if (n.includes('left')) return 'left';
  if (n.includes('right')) return 'right';
  if (n.startsWith('def') && /[a-z]l$/.test(n)) return 'left';
  if (n.startsWith('def') && /[a-z]r$/.test(n)) return 'right';
  return null;
}

/** Normalised bone name → does it belong to this body part (either side). */
const PART_TESTS: Record<BodyPartId, (n: string) => boolean> = {
  head: (n) => /spine00[56]$/.test(n) || /head(top)?(end)?$/.test(n),
  neck: (n) => /spine004$/.test(n) || /neck\d?$/.test(n),
  torso: (n) => /spine00[123]$/.test(n) || /breast/.test(n) || /^mixamorigspine[12]?$/.test(n) || /chest/.test(n),
  hips: (n) => /^defspine$/.test(n) || /defpelvis/.test(n) || /hips$/.test(n),
  shoulder: (n) => /shoulder|upperarm/.test(n) || /^mixamorig(left|right)arm$/.test(n),
  forearm: (n) => /forearm/.test(n),
  hand: (n) =>
    /^def(hand|palm|thumb|f(index|middle|ring|pinky))/.test(n) || /^mixamorig(left|right)hand/.test(n),
  thigh: (n) => /thigh|upleg/.test(n),
  shin: (n) => /shin/.test(n) || /^mixamorig(left|right)leg$/.test(n),
  foot: (n) => /foot|toe/.test(n),
};

export function boneInPart(boneName: string, part: BodyPartId, side: ShellSide = 'both'): boolean {
  if (!PART_TESTS[part](normName(boneName))) return false;
  const sided = BODY_PARTS.find((p) => p.id === part)?.sided ?? false;
  if (!sided || side === 'both') return true;
  return boneSide(boneName) === side;
}

/** Triangles of a skinned mesh that belong to a part, with smoothed normals. */
interface Selection {
  /** Three vertex indices per kept triangle. */
  tris: Uint32Array;
  /** Normals averaged across seams so the offset surface stays closed. */
  normals: Float32Array;
  /** Which bones count as the part. */
  boneOk: boolean[];
}

const selectionCache = new WeakMap<THREE.SkinnedMesh, Map<string, Selection | null>>();

function smoothNormals(geo: THREE.BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  let nor = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!nor) {
    const copy = geo.clone();
    copy.computeVertexNormals();
    nor = copy.getAttribute('normal') as THREE.BufferAttribute;
  }
  const sums = new Map<string, [number, number, number]>();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    const s = sums.get(k) ?? [0, 0, 0];
    s[0] += nor.getX(i);
    s[1] += nor.getY(i);
    s[2] += nor.getZ(i);
    sums.set(k, s);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(keyOf(i))!;
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i * 3] = s[0] / len;
    out[i * 3 + 1] = s[1] / len;
    out[i * 3 + 2] = s[2] / len;
  }
  return out;
}

function selectPart(
  mesh: THREE.SkinnedMesh,
  part: BodyPartId,
  side: ShellSide
): Selection | null {
  let perMesh = selectionCache.get(mesh);
  if (!perMesh) {
    perMesh = new Map();
    selectionCache.set(mesh, perMesh);
  }
  const cacheKey = `${part}:${side}`;
  if (perMesh.has(cacheKey)) return perMesh.get(cacheKey)!;

  const geo = mesh.geometry;
  const skinIndex = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWeight = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  let result: Selection | null = null;
  if (skinIndex && skinWeight && pos && mesh.skeleton) {
    const boneOk = mesh.skeleton.bones.map((b) => boneInPart(b.name, part, side));
    if (boneOk.some(Boolean)) {
      const member = new Float32Array(pos.count);
      for (let v = 0; v < pos.count; v++) {
        let m = 0;
        for (let k = 0; k < 4; k++) {
          const w = skinWeight.getComponent(v, k);
          if (w > 0 && boneOk[skinIndex.getComponent(v, k)]) m += w;
        }
        member[v] = m;
      }
      const idx = geo.index;
      const triCount = idx ? idx.count / 3 : pos.count / 3;
      const kept: number[] = [];
      for (let t = 0; t < triCount; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3;
        const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        if ((member[a]! + member[b]! + member[c]!) / 3 >= 0.5) kept.push(a, b, c);
      }
      if (kept.length) {
        result = { tris: Uint32Array.from(kept), normals: smoothNormals(geo), boneOk };
      }
    }
  }
  perMesh.set(cacheKey, result);
  return result;
}

/** Skinned meshes of the avatar itself (never our own shells or worn parts). */
export function bodyMeshes(avatarRoot: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  const ours = (o: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = o; p && p !== avatarRoot; p = p.parent) {
      if (p.name === '__skin_attachments' || p.name.startsWith('skin_')) return true;
    }
    return false;
  };
  avatarRoot.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && m.visible && !ours(m)) out.push(m);
  });
  return out;
}

/** The part's mesh: the same triangles, pushed `local` units along the normals. */
function shellGeometry(mesh: THREE.SkinnedMesh, sel: Selection, local: number): THREE.BufferGeometry {
  const src = mesh.geometry;
  const remap = new Map<number, number>();
  const order: number[] = [];
  const index = new Uint32Array(sel.tris.length);
  for (let i = 0; i < sel.tris.length; i++) {
    const v = sel.tris[i]!;
    let n = remap.get(v);
    if (n === undefined) {
      n = order.length;
      remap.set(v, n);
      order.push(v);
    }
    index[i] = n;
  }
  const geo = new THREE.BufferGeometry();
  const count = order.length;
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const v = order[i]!;
    const nx = sel.normals[v * 3]!;
    const ny = sel.normals[v * 3 + 1]!;
    const nz = sel.normals[v * 3 + 2]!;
    position[i * 3] = pos.getX(v) + nx * local;
    position[i * 3 + 1] = pos.getY(v) + ny * local;
    position[i * 3 + 2] = pos.getZ(v) + nz * local;
    normal[i * 3] = nx;
    normal[i * 3 + 1] = ny;
    normal[i * 3 + 2] = nz;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (uv) {
    const uvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uvs[i * 2] = uv.getX(order[i]!);
      uvs[i * 2 + 1] = uv.getY(order[i]!);
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  for (const name of ['skinIndex', 'skinWeight'] as const) {
    const a = src.getAttribute(name) as THREE.BufferAttribute;
    const Array4 = a.array.constructor as new (n: number) => ArrayLike<number> & { [i: number]: number };
    const data = new Array4(count * 4);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) data[i * 4 + k] = a.getComponent(order[i]!, k);
    }
    geo.setAttribute(name, new THREE.BufferAttribute(data as unknown as THREE.TypedArray, 4));
  }
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  return geo;
}

function rng(seed: number) {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const spikeGeometries = new Map<string, THREE.BufferGeometry>();

/** Unit spike: base across 1 on the XZ plane, 1 tall along +Y. */
function spikeGeometry(style: SkinShellSpikes['style']): THREE.BufferGeometry {
  let geo = spikeGeometries.get(style);
  if (geo) return geo;
  switch (style) {
    case 'pyramid':
      geo = new THREE.ConeGeometry(0.5, 1, 4);
      break;
    case 'blade':
      geo = new THREE.ConeGeometry(0.5, 1, 4);
      geo.scale(1, 1, 0.22);
      break;
    case 'ball':
      geo = new THREE.SphereGeometry(0.5, 10, 8);
      break;
    case 'crystal':
      geo = new THREE.OctahedronGeometry(0.5, 0);
      geo.scale(1, 1.8, 1);
      break;
    default:
      geo = new THREE.ConeGeometry(0.5, 1, 8);
  }
  geo.translate(0, 0.5, 0);
  spikeGeometries.set(style, geo);
  return geo;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _roll = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);

/** Scatter spikes over a shell, as one instanced mesh per bone they sit on. */
function buildSpikes(
  mesh: THREE.SkinnedMesh,
  sel: Selection,
  shell: SkinShell,
  spikes: SkinShellSpikes,
  local: number,
  worldScale: number,
  seedKey: number,
  material: THREE.Material
): THREE.Object3D[] {
  if (spikes.count <= 0) return [];
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const skinIndex = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const skinWeight = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  const triCount = sel.tris.length / 3;
  const point = (v: number, out: THREE.Vector3) =>
    out
      .set(pos.getX(v), pos.getY(v), pos.getZ(v))
      .addScaledVector(_n.set(sel.normals[v * 3]!, sel.normals[v * 3 + 1]!, sel.normals[v * 3 + 2]!), local);

  // Area-weighted triangle choice.
  const cumulative = new Float32Array(triCount);
  let total = 0;
  for (let t = 0; t < triCount; t++) {
    point(sel.tris[t * 3]!, _a);
    point(sel.tris[t * 3 + 1]!, _b);
    point(sel.tris[t * 3 + 2]!, _c);
    total += _b.clone().sub(_a).cross(_c.clone().sub(_a)).length() / 2;
    cumulative[t] = total;
  }
  if (total <= 0) return [];

  const rand = rng(spikes.seed * 7919 + seedKey);
  const bindMatrix = mesh.bindMatrix;
  const perBone = new Map<number, THREE.Matrix4[]>();
  const placed = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const nWorld = new THREE.Vector3();
  const pWorld = new THREE.Vector3();

  for (let s = 0; s < spikes.count; s++) {
    const pick = rand() * total;
    let lo = 0;
    let hi = triCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid]! < pick) lo = mid + 1;
      else hi = mid;
    }
    const v0 = sel.tris[lo * 3]!;
    const v1 = sel.tris[lo * 3 + 1]!;
    const v2 = sel.tris[lo * 3 + 2]!;
    let u = rand();
    let w = rand();
    if (u + w > 1) {
      u = 1 - u;
      w = 1 - w;
    }
    const x = 1 - u - w;
    point(v0, _a);
    point(v1, _b);
    point(v2, _c);
    const p = new THREE.Vector3()
      .addScaledVector(_a, x)
      .addScaledVector(_b, u)
      .addScaledVector(_c, w);
    const nrm = new THREE.Vector3(
      sel.normals[v0 * 3]! * x + sel.normals[v1 * 3]! * u + sel.normals[v2 * 3]! * w,
      sel.normals[v0 * 3 + 1]! * x + sel.normals[v1 * 3 + 1]! * u + sel.normals[v2 * 3 + 1]! * w,
      sel.normals[v0 * 3 + 2]! * x + sel.normals[v1 * 3 + 2]! * u + sel.normals[v2 * 3 + 2]! * w
    ).normalize();

    // The bone that moves this spot most.
    const nearest = x >= u && x >= w ? v0 : u >= w ? v1 : v2;
    let boneIdx = -1;
    let best = 0;
    // Seam triangles can have a nearest corner that is not part of the shell.
    for (const v of [nearest, v0, v1, v2]) {
      for (let k = 0; k < 4; k++) {
        const bi = skinIndex.getComponent(v, k);
        const bw = skinWeight.getComponent(v, k);
        if (bw > best && sel.boneOk[bi]) {
          best = bw;
          boneIdx = bi;
        }
      }
      if (boneIdx >= 0) break;
    }
    if (boneIdx < 0) continue;
    const bone = mesh.skeleton.bones[boneIdx];
    const inverse = mesh.skeleton.boneInverses[boneIdx];
    if (!bone || !inverse) continue;

    pWorld.copy(p).applyMatrix4(bindMatrix);
    nWorld.copy(nrm).transformDirection(bindMatrix);
    // Sink the base a little so it grows out of the shell, not onto it.
    pWorld.addScaledVector(nWorld, -0.004 * worldScale);
    _q.setFromUnitVectors(_up, nWorld);
    _roll.setFromAxisAngle(_up, rand() * Math.PI * 2);
    _q.multiply(_roll);
    const lengthJitter = 0.75 + rand() * 0.25;
    scale.set(
      spikes.width * worldScale,
      spikes.length * lengthJitter * worldScale,
      spikes.width * worldScale
    );
    placed.compose(pWorld, _q, scale);
    // Into the bone's own space, so it follows the animation.
    placed.premultiply(inverse);
    const list = perBone.get(boneIdx) ?? [];
    list.push(placed.clone());
    perBone.set(boneIdx, list);
  }

  const out: THREE.Object3D[] = [];
  for (const [boneIdx, matrices] of perBone) {
    const inst = new THREE.InstancedMesh(spikeGeometry(spikes.style), material, matrices.length);
    matrices.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.name = `${SHELL_NAME_PREFIX}spikes_${shell.part}_${boneIdx}`;
    inst.userData.skinShell = true;
    mesh.skeleton.bones[boneIdx]!.add(inst);
    out.push(inst);
  }
  return out;
}

function stringSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Grow one shell over the avatar's body. Adds the shell meshes beside the
 * body mesh and the spikes onto the bones; both are removed again by
 * clearSkinAttachments (names start with `skin_`).
 * Returns how many body meshes got a shell.
 */
export function attachBodyShell(
  avatarRoot: THREE.Object3D,
  id: string,
  shell: SkinShell,
  shellMaterial: THREE.Material,
  spikeMaterial: THREE.Material
): number {
  avatarRoot.updateMatrixWorld(true);
  const worldScale = avatarRoot.matrixWorld.getMaxScaleOnAxis() || 1;
  let made = 0;
  for (const mesh of bodyMeshes(avatarRoot)) {
    const sel = selectPart(mesh, shell.part, shell.side);
    if (!sel) continue;
    // Metres → this mesh's own units.
    const bindScale = mesh.bindMatrix.getMaxScaleOnAxis() || 1;
    const local = (shell.thickness * worldScale) / bindScale;
    const geometry = shellGeometry(mesh, sel, local);
    const skinned = new THREE.SkinnedMesh(geometry, shellMaterial);
    skinned.name = `${SHELL_NAME_PREFIX}${id}_${made}`;
    skinned.userData.skinShell = true;
    skinned.userData.ownGeometry = true;
    skinned.position.copy(mesh.position);
    skinned.quaternion.copy(mesh.quaternion);
    skinned.scale.copy(mesh.scale);
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    skinned.frustumCulled = false;
    (mesh.parent ?? avatarRoot).add(skinned);
    skinned.bindMode = mesh.bindMode;
    skinned.updateMatrixWorld(true);
    skinned.bind(mesh.skeleton, mesh.bindMatrix);
    made++;
    if (shell.spikes && shell.spikes.count > 0) {
      buildSpikes(
        mesh,
        sel,
        shell,
        shell.spikes,
        local,
        worldScale,
        stringSeed(id) + made,
        spikeMaterial
      );
    }
  }
  return made;
}
