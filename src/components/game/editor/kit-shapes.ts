/** Shared shapes and paints for the modelled skin pieces. */
import * as THREE from 'three';
import type { SkinMaterial } from '@/lib/player-skins';

/** Radius of the default character's head. */
export const R = 0.215;

export interface Paint {
  main: THREE.Material;
  trim: THREE.Material;
  accent: THREE.Material;
  glow: THREE.Material;
  dark: THREE.Material;
  glass: THREE.Material;
}

export type Build = (g: THREE.Group, p: Paint) => void;

export function paint(src: Partial<SkinMaterial> | undefined): Paint {
  const metalness = src?.metalness ?? 0.2;
  const roughness = src?.roughness ?? 0.55;
  const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide, ...extra });
  const accent = src?.emissive && src.emissive !== '#000000' ? src.emissive : '#e8b23a';
  return {
    main: std(src?.color || '#2f3b4c'),
    trim: std(src?.patternColor || '#161a21'),
    accent: std(accent, { metalness: 0.7, roughness: 0.3 }),
    glow: std(accent, { emissive: new THREE.Color(accent), emissiveIntensity: 1.1, roughness: 0.4 }),
    dark: std('#0d0f13', { metalness: 0.2, roughness: 0.7 }),
    glass: std(accent, { metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.82 }),
  };
}

// ── Shapes ──────────────────────────────────────────────────────────────────

export function add(
  g: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  // Authored finishes: the pack-model clean-up must not flatten the metal.
  mesh.userData.keepFinish = true;
  g.add(mesh);
  return mesh;
}

/** A box with rounded edges. */
export function rounded(w: number, h: number, d: number, r = 0.02) {
  const s = new THREE.Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2, false);
  s.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
  s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2, false);
  const depth = Math.max(0.001, d - r * 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r * 0.6, bevelThickness: r, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Top part of a sphere, down to `theta` radians from the crown. */
export const dome = (r: number, theta: number) => new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, theta);

/** A band of a sphere across the front, `wide` radians to each side. */
export const frontBand = (r: number, wide: number, from: number, to: number) =>
  new THREE.SphereGeometry(r, 40, 12, Math.PI / 2 - wide, wide * 2, from, to - from);

export const ring = (r: number, tube: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 12, 56, arc);
export const tubeWall = (top: number, bottom: number, h: number) => new THREE.CylinderGeometry(top, bottom, h, 48, 1, true);
export const disc = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 36);
export const ball = (r: number) => new THREE.SphereGeometry(r, 20, 16);
export const cone = (r: number, h: number, sides = 20) => new THREE.ConeGeometry(r, h, sides);

/** A tube through points that narrows from `r0` to `r1`. */
export function taper(points: [number, number, number][], r0: number, r1: number, swell = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const segments = 32;
  const sides = 14;
  const geo = new THREE.TubeGeometry(curve, segments, 1, sides, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const centre = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, centre);
    const r = THREE.MathUtils.lerp(r0, r1, t) + swell * Math.sin(Math.PI * t);
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j;
      v.fromBufferAttribute(pos, n).sub(centre).multiplyScalar(r).add(centre);
      pos.setXYZ(n, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** A flat shape given depth, for feathers, crests and visors. */
export function slab(points: [number, number][], depth: number) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: depth * 0.4, bevelThickness: depth * 0.4, bevelSegments: 2 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}
