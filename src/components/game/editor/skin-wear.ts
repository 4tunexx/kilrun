/**
 * Clothing cut from the character's own body with straight hems. A garment is
 * the body surface inside a box, pushed outwards and closed at the cut edges,
 * skinned to the same skeleton so it follows every animation.
 *
 * It travels as an ordinary model name ("wear:x=0,0.4&y=0.6,1.3&t=0.015"), so
 * saving, selling and the match server need nothing new. Measurements are
 * metres on the default character in its rest pose; x counts from the middle
 * outwards, so one box covers both arms or both legs.
 */
import * as THREE from 'three';
import { smoothNormals } from './body-shell';

export const WEAR_PREFIX = 'wear:';
/** Name start of the meshes made here; "skin_" gets them removed on rebuild. */
const WEAR_NAME = 'skin_wear_';

export interface Garment {
  /** Distance from the middle: [from, to]. */
  x: [number, number];
  y: [number, number];
  /** How far it stands off the body. */
  t: number;
  /** Extra thickness growing towards one end, as a share of `t`: [axis, amount]. */
  flare?: ['x' | 'y', number];
  /** Extra padding in the middle of the box, as a share of `t`. */
  puff?: number;
  /** Studs or spikes: [count, length, base width]. */
  studs?: [number, number, number];
  /**
   * A picture or words laid flat on one side of the body. `x` is then measured
   * from the middle with its sign, so it can sit left or right of centre.
   */
  decal?: { side: 'front' | 'back'; text?: string };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

export function garmentRef(g: Garment): string {
  const parts = [`x=${g.x.map(round).join(',')}`, `y=${g.y.map(round).join(',')}`, `t=${round(g.t)}`];
  if (g.flare) parts.push(`f=${g.flare[0]},${round(g.flare[1])}`);
  if (g.puff) parts.push(`p=${round(g.puff)}`);
  if (g.studs) parts.push(`s=${g.studs.map(round).join(',')}`);
  if (g.decal) {
    parts.push(`d=${g.decal.side}`);
    if (g.decal.text) parts.push(`txt=${encodeURIComponent(g.decal.text)}`);
  }
  return WEAR_PREFIX + parts.join('&');
}

/** Null for anything that is not a usable garment name. */
export function parseGarment(ref: string | null | undefined): Garment | null {
  if (!ref?.startsWith(WEAR_PREFIX)) return null;
  const map = new Map(ref.slice(WEAR_PREFIX.length).split('&').map((kv) => kv.split('=') as [string, string]));
  const pair = (key: string): [number, number] | null => {
    const v = map.get(key)?.split(',').map(Number);
    return v?.length === 2 && v.every(Number.isFinite) && v[1]! > v[0]! ? [v[0]!, v[1]!] : null;
  };
  const x = pair('x');
  const y = pair('y');
  const t = Number(map.get('t'));
  if (!x || !y || !Number.isFinite(t)) return null;
  const out: Garment = { x, y, t: THREE.MathUtils.clamp(t, 0.003, 0.12) };
  const [axis, amount] = map.get('f')?.split(',') ?? [];
  if ((axis === 'x' || axis === 'y') && Number.isFinite(Number(amount))) out.flare = [axis, THREE.MathUtils.clamp(Number(amount), -0.8, 3)];
  const puff = Number(map.get('p'));
  if (puff) out.puff = THREE.MathUtils.clamp(puff, 0, 2);
  const studs = map.get('s')?.split(',').map(Number);
  if (studs?.length === 3 && studs.every((n) => Number.isFinite(n) && n > 0)) {
    out.studs = [Math.min(60, Math.round(studs[0]!)), Math.min(0.15, studs[1]!), Math.min(0.06, studs[2]!)];
  }
  const side = map.get('d');
  if (side === 'front' || side === 'back') {
    let text: string | undefined;
    try {
      text = decodeURIComponent(map.get('txt') ?? '').slice(0, 24) || undefined;
    } catch {
      text = undefined;
    }
    out.decal = { side, text };
  }
  return out;
}

interface Vert {
  /** Rest pose, avatar space. */
  p: THREE.Vector3;
  /** Rest pose, mesh space (what the new geometry stores). */
  local: THREE.Vector3;
  n: THREE.Vector3;
  skin: [number, number][];
  /** Which box face the point was cut on (0 = not cut). */
  cut: number;
}

function mix(a: Vert, b: Vert, t: number, face: number): Vert {
  const weights = new Map<number, number>();
  for (const [i, w] of a.skin) weights.set(i, (weights.get(i) ?? 0) + w * (1 - t));
  for (const [i, w] of b.skin) weights.set(i, (weights.get(i) ?? 0) + w * t);
  const skin = [...weights].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const total = skin.reduce((s, [, w]) => s + w, 0) || 1;
  return {
    p: a.p.clone().lerp(b.p, t),
    local: a.local.clone().lerp(b.local, t),
    n: a.n.clone().lerp(b.n, t).normalize(),
    skin: skin.map(([i, w]) => [i, w / total]),
    cut: face,
  };
}

/** Keep the part of a polygon where `keep` is positive. */
function clip(poly: Vert[], keep: (v: Vert) => number, face: number): Vert[] {
  const out: Vert[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = keep(a);
    const db = keep(b);
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) out.push(mix(a, b, da / (da - db), face));
  }
  return out;
}

/**
 * The body triangles inside the garment's box, cut exactly at its faces.
 * Exported for tests.
 */
export function cutToBox(tris: Vert[][], g: Garment): Vert[][] {
  const planes: ((v: Vert) => number)[] = [
    (v) => (g.decal ? v.p.x : Math.abs(v.p.x)) - g.x[0],
    (v) => g.x[1] - (g.decal ? v.p.x : Math.abs(v.p.x)),
    (v) => v.p.y - g.y[0],
    (v) => g.y[1] - v.p.y,
  ];
  const out: Vert[][] = [];
  const facing = g.decal?.side === 'back' ? -1 : 1;
  for (const tri of tris) {
    // A decal only covers the side it is on.
    if (g.decal && ((tri[0]!.n.z + tri[1]!.n.z + tri[2]!.n.z) / 3) * facing < 0.2) continue;
    let poly: Vert[] = tri;
    for (let i = 0; i < planes.length && poly.length; i++) {
      // A face at the middle of the body is not a cut.
      if (i === 0 && !g.decal && g.x[0] <= 0) continue;
      poly = clip(poly, planes[i]!, i + 1);
    }
    if (poly.length >= 3) out.push(poly);
  }
  return out;
}

function bodyTriangles(avatar: THREE.Object3D, mesh: THREE.SkinnedMesh): Vert[][] {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const skinIndex = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWeight = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (!skinIndex || !skinWeight) return [];
  const normals = smoothNormals(geo);
  const toAvatar = avatar.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(toAvatar);
  const verts: Vert[] = [];
  for (let i = 0; i < pos.count; i++) {
    const local = new THREE.Vector3().fromBufferAttribute(pos, i);
    const skin: [number, number][] = [];
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w > 0) skin.push([skinIndex.getComponent(i, k), w]);
    }
    verts.push({
      p: local.clone().applyMatrix4(toAvatar),
      local,
      n: new THREE.Vector3(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]).applyMatrix3(normalMatrix).normalize(),
      skin,
      cut: 0,
    });
  }
  const index = geo.index;
  const count = (index ? index.count : pos.count) / 3;
  const tris: Vert[][] = [];
  for (let t = 0; t < count; t++) {
    tris.push([0, 1, 2].map((k) => verts[index ? index.getX(t * 3 + k) : t * 3 + k]!));
  }
  return tris;
}

function thickness(g: Garment, v: Vert): number {
  let t = g.t;
  const share = (axis: 'x' | 'y') => {
    const [lo, hi] = g[axis];
    const at = axis === 'x' ? Math.abs(v.p.x) : v.p.y;
    return THREE.MathUtils.clamp((at - lo) / (hi - lo), 0, 1);
  };
  if (g.flare) t += g.t * g.flare[1] * share(g.flare[0]) ** 2;
  if (g.puff) {
    // Padding swells along the longer side of the box.
    const axis = g.x[1] - g.x[0] > g.y[1] - g.y[0] ? 'x' : 'y';
    t += g.t * g.puff * Math.sin(Math.PI * share(axis));
  }
  return Math.max(0.002, t);
}

/** Grow the garment over every body mesh of the avatar. Returns how many meshes were made. */
export function attachGarment(
  avatar: THREE.Object3D,
  id: string,
  garment: Garment,
  material: THREE.Material,
  studMaterial: THREE.Material
): number {
  avatar.updateMatrixWorld(true);
  const bodies: THREE.SkinnedMesh[] = [];
  avatar.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh && mesh.visible && !mesh.userData.skinShell) bodies.push(mesh);
  });

  let made = 0;
  for (const body of bodies) {
    const polys = cutToBox(bodyTriangles(avatar, body), garment);
    if (!polys.length) continue;
    // Offsets are measured in metres; mesh space may be scaled.
    const toLocal = body.matrixWorld.clone().invert().multiply(avatar.matrixWorld);
    const linear = new THREE.Matrix3().setFromMatrix4(toLocal);
    const positions: number[] = [];
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];
    const uvs: number[] = [];
    const normals: number[] = [];
    // The body's own smooth normals, so the cloth shades as softly as the skin.
    const toLocalNormal = new THREE.Matrix3().getNormalMatrix(toLocal);
    const groups: number[] = [];

    const push = (at: THREE.Vector3, skin: [number, number][], n: THREE.Vector3, rest: THREE.Vector3) => {
      positions.push(at.x, at.y, at.z);
      normals.push(n.x, n.y, n.z);
      for (let k = 0; k < 4; k++) {
        skinIndices.push(skin[k]?.[0] ?? 0);
        skinWeights.push(skin[k]?.[1] ?? 0);
      }
      // Decals are laid flat across their box, reading left to right from outside.
      const u = (rest.x - garment.x[0]) / (garment.x[1] - garment.x[0]);
      const v = (rest.y - garment.y[0]) / (garment.y[1] - garment.y[0]);
      uvs.push(garment.decal?.side === 'back' ? 1 - u : u, v);
    };
    const lifted = (v: Vert, share = 1) =>
      v.n.clone().multiplyScalar(thickness(garment, v) * share).applyMatrix3(linear).add(v.local);
    /** `flat` faces (the hem and the spikes) take their own normal. */
    const tri = (a: [THREE.Vector3, Vert], b: [THREE.Vector3, Vert], c: [THREE.Vector3, Vert], flat = false) => {
      const face = flat ? new THREE.Triangle(a[0], b[0], c[0]).getNormal(new THREE.Vector3()) : null;
      for (const [at, v] of [a, b, c]) push(at, v.skin, face ?? v.n.clone().applyMatrix3(toLocalNormal).normalize(), v.p);
    };

    for (const poly of polys) {
      const top = poly.map((v) => [lifted(v), v] as [THREE.Vector3, Vert]);
      for (let i = 1; i + 1 < poly.length; i++) tri(top[0]!, top[i]!, top[i + 1]!);
      // Close the cut edges down to the skin, so a hem has thickness.
      for (let i = 0; !garment.decal && i < poly.length; i++) {
        const j = (i + 1) % poly.length;
        const a = poly[i]!;
        const b = poly[j]!;
        if (!a.cut || !b.cut || a.cut !== b.cut) continue;
        const low = (v: Vert) => [lifted(v, 0.1), v] as [THREE.Vector3, Vert];
        tri(top[i]!, low(a), low(b), true);
        tri(top[i]!, low(b), top[j]!, true);
      }
    }
    const cloth = positions.length / 3;
    groups.push(cloth);

    if (garment.studs) {
      const [count, length, width] = garment.studs;
      const centres = polys.map((poly) => poly[0]!).filter((v) => !v.cut);
      const spike = new THREE.ConeGeometry(width / 2, length, 8).toNonIndexed();
      spike.translate(0, length / 2, 0);
      const points = spike.getAttribute('position') as THREE.BufferAttribute;
      const up = new THREE.Vector3(0, 1, 0);
      // Far-apart anchors: each next one is the point furthest from those chosen.
      const chosen: Vert[] = [];
      const gap = new Array(centres.length).fill(Infinity);
      let next = 0;
      for (let n = 0; n < Math.min(count, centres.length); n++) {
        const anchor = centres[next]!;
        chosen.push(anchor);
        let far = -1;
        centres.forEach((v, i) => {
          gap[i] = Math.min(gap[i]!, v.p.distanceToSquared(anchor.p));
          if (gap[i]! > far) {
            far = gap[i]!;
            next = i;
          }
        });
      }
      for (const anchor of chosen) {
        const turn = new THREE.Quaternion().setFromUnitVectors(up, anchor.n);
        const base = anchor.p.clone().addScaledVector(anchor.n, thickness(garment, anchor) * 0.9);
        const corner = (i: number): [THREE.Vector3, Vert] => [
          new THREE.Vector3().fromBufferAttribute(points, i).applyQuaternion(turn).add(base).applyMatrix4(toLocal),
          anchor,
        ];
        for (let i = 0; i + 2 < points.count; i += 3) tri(corner(i), corner(i + 1), corner(i + 2), true);
      }
      spike.dispose();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.addGroup(0, groups[0]!, 0);
    geometry.addGroup(groups[0]!, positions.length / 3 - groups[0]!, 1);

    const skinned = new THREE.SkinnedMesh(geometry, [material, studMaterial]);
    skinned.name = `${WEAR_NAME}${id}_${made}`;
    skinned.userData.skinShell = true;
    skinned.userData.keepFinish = true;
    skinned.userData.ownGeometry = true;
    skinned.frustumCulled = false;
    skinned.castShadow = true;
    skinned.position.copy(body.position);
    skinned.quaternion.copy(body.quaternion);
    skinned.scale.copy(body.scale);
    (body.parent ?? avatar).add(skinned);
    skinned.bind(body.skeleton, body.bindMatrix);
    made += 1;
  }
  return made;
}
