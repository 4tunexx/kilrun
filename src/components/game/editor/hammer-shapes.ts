/**
 * Hammer++ solid primitives — box pads plus cylinders, arches, spikes, etc.
 * Most shapes export as an AABB from collisionSize. Arch uses pillar+lintel pads.
 */
import * as THREE from 'three';
import { LAND_STEP_CLIMB } from '@shared/sim-constants';
import type { CsgLocalPad } from './map-document';
import { facetGeometry, hexGeometry, slabGeometry } from './slab-geometry';

export type HammerPrimitive =
  | 'box'
  | 'cylinder'
  | 'arch'
  | 'circle'
  | 'spike'
  | 'oval'
  | 'wedge'
  | 'ramp'
  | 'sphere'
  | 'pyramid'
  | 'slab'
  | 'hex';

export const HAMMER_PRIMITIVES: {
  id: HammerPrimitive;
  label: string;
  hint: string;
  /** Default [W, H, D] when first placing this shape. */
  defaultSize: [number, number, number];
}[] = [
  { id: 'box', label: 'Box / Pad', hint: 'Classic solid block or floor pad', defaultSize: [2, 0.25, 2] },
  { id: 'cylinder', label: 'Cylinder', hint: 'Column / pipe volume', defaultSize: [1.2, 2, 1.2] },
  { id: 'arch', label: 'Arch', hint: 'Doorway arch (walk-under opening)', defaultSize: [3, 2.4, 1] },
  { id: 'circle', label: 'Circle pad', hint: 'Round flat disc', defaultSize: [2.4, 0.2, 2.4] },
  { id: 'spike', label: 'Spike', hint: 'Cone hazard / tip', defaultSize: [1, 1.6, 1] },
  { id: 'oval', label: 'Oval', hint: 'Stretched cylinder pad', defaultSize: [3, 0.25, 1.6] },
  { id: 'wedge', label: 'Wedge', hint: 'Triangular prism', defaultSize: [2, 1, 2] },
  { id: 'ramp', label: 'Ramp', hint: 'Sloped wedge for climbs', defaultSize: [2, 1, 3] },
  { id: 'sphere', label: 'Sphere', hint: 'Ball / boulder volume', defaultSize: [1.4, 1.4, 1.4] },
  { id: 'pyramid', label: 'Pyramid', hint: 'Four-sided pyramid', defaultSize: [2, 1.5, 2] },
  { id: 'slab', label: 'Chipped slab', hint: 'Low-poly stone block with broken edges', defaultSize: [4, 1, 4] },
  { id: 'hex', label: 'Hex platform', hint: 'Six-sided low-poly stone platform', defaultSize: [5, 1, 5] },
];

export function isHammerPrimitive(v: unknown): v is HammerPrimitive {
  return typeof v === 'string' && HAMMER_PRIMITIVES.some((p) => p.id === v);
}

export function hammerPrimitiveMeta(id: HammerPrimitive | string | undefined) {
  return HAMMER_PRIMITIVES.find((p) => p.id === id) ?? HAMMER_PRIMITIVES[0];
}

export function defaultSizeForHammer(shape: HammerPrimitive): [number, number, number] {
  return [...hammerPrimitiveMeta(shape).defaultSize] as [number, number, number];
}

/** Multi-box collision matching the visual arch (pillars + lintel, open doorway). */
export function hammerArchCollisionPads(size: [number, number, number]): CsgLocalPad[] {
  const [w, h, d] = size;
  const pillarW = Math.max(0.2, w * 0.18);
  const lintelH = Math.max(0.2, h * 0.22);
  const hxP = pillarW / 2;
  const hy = h / 2;
  const hz = Math.max(0.05, d / 2);
  return [
    { cx: -w * 0.5 + hxP, cy: hy, cz: 0, hx: hxP, hy, hz },
    { cx: w * 0.5 - hxP, cy: hy, cz: 0, hx: hxP, hy, hz },
    { cx: 0, cy: h - lintelH * 0.5, cz: 0, hx: w / 2, hy: lintelH / 2, hz },
  ];
}

/**
 * Boxes filling a round (or elliptical) footprint: one strip per pair of
 * opposite edges of a regular polygon, whose union is exactly that polygon.
 */
function discPads(rx: number, rz: number, y0: number, y1: number, strips = Math.max(rx, rz) >= 1 ? 8 : 6): CsgLocalPad[] {
  const r = Math.max(rx, rz);
  const half = Math.PI / (strips * 2);
  const along = r * Math.cos(half);
  const across = r * Math.sin(half);
  const base = { cx: 0, cy: (y0 + y1) / 2, cz: 0, hy: (y1 - y0) / 2 };
  if (Math.abs(rx - rz) < 1e-6) {
    return Array.from({ length: strips }, (_, i) => ({
      ...base,
      hx: along,
      hz: across,
      yaw: (i * Math.PI) / strips,
    }));
  }
  // An ellipse can't be built from rotated strips without distorting them, so
  // nest axis-aligned boxes whose corners sit on the curve.
  const n = Math.max(5, Math.min(9, Math.ceil(r * 5)));
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * (Math.PI / 2);
    return { ...base, hx: rx * Math.cos(a), hz: rz * Math.sin(a) };
  });
}

/**
 * A slice of a steep shape. Slices are stretched downward past the step-up
 * height so walking into a cone or ball stops at its surface instead of
 * climbing it like a staircase; landing on top still works.
 */
function steepSlice(y0: number, y1: number): [number, number] {
  return [Math.min(y0, y1 - (LAND_STEP_CLIMB + 0.01)), y1];
}

const TAPER_SLICES = 8;

/**
 * Collision that follows a Hammer shape's visible silhouette, in the same local
 * space as the mesh (bottom-aligned at entity.position, scale 1). Undefined for
 * shapes the plain box (or the wedge slope) already matches.
 */
export function hammerShapeCollisionPads(
  shape: HammerPrimitive,
  size: [number, number, number]
): CsgLocalPad[] | undefined {
  const [w, h, d] = size;
  const radius = Math.max(w, d) * 0.5;
  switch (shape) {
    case 'arch':
      return hammerArchCollisionPads(size);
    case 'cylinder':
      return discPads(radius, radius, 0, h);
    case 'hex':
      return discPads(radius, radius, 0, h, 3);
    case 'circle':
      return discPads(radius, radius, 0, Math.max(0.08, h));
    case 'oval':
      return discPads(w * 0.5, d * 0.5, 0, Math.max(0.08, h));
    case 'spike':
    case 'pyramid': {
      const pads: CsgLocalPad[] = [];
      for (let i = 0; i < TAPER_SLICES; i++) {
        const [y0, y1] = steepSlice(0, (h * (i + 1)) / TAPER_SLICES);
        // Sized near each slice's base, where a standing body touches it.
        const taper = 1 - (i + 0.2) / TAPER_SLICES;
        if (shape === 'spike') {
          pads.push(...discPads(radius * taper, radius * taper, y0, y1));
        } else {
          // ConeGeometry with four sides: a diamond, i.e. a square turned 45°.
          const side = (Math.max(w, d) * 0.55 * taper) / Math.SQRT2;
          pads.push({ cx: 0, cy: (y0 + y1) / 2, cz: 0, hx: side, hy: (y1 - y0) / 2, hz: side, yaw: Math.PI / 4 });
        }
      }
      return pads;
    }
    case 'sphere': {
      const r = Math.max(w, h, d) * 0.5;
      const bands = 7;
      const pads: CsgLocalPad[] = [];
      for (let i = 0; i < bands; i++) {
        const lo = (2 * r * i) / bands;
        const hi = (2 * r * (i + 1)) / bands;
        const mid = (lo + hi) / 2 - r;
        const ring = Math.sqrt(Math.max(0, r * r - mid * mid));
        pads.push(...discPads(ring, ring, ...steepSlice(lo, hi)));
      }
      return pads;
    }
    default:
      return undefined;
  }
}

/** Pads for Hammer shapes whose visual is hollow; undefined = use the AABB. */
export function hollowHammerCollisionPads(
  shape: HammerPrimitive,
  size: [number, number, number]
): CsgLocalPad[] | undefined {
  if (shape === 'arch') return hammerArchCollisionPads(size);
  return undefined;
}

const HAMMER_SHAPE_STORAGE_KEY = 'kilrun.hammerShape';

export function loadStickyHammerShape(): HammerPrimitive {
  if (typeof window === 'undefined') return 'box';
  try {
    const raw = window.localStorage.getItem(HAMMER_SHAPE_STORAGE_KEY);
    if (isHammerPrimitive(raw)) return raw;
  } catch {
    /* ignore */
  }
  return 'box';
}

export function saveStickyHammerShape(shape: HammerPrimitive) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HAMMER_SHAPE_STORAGE_KEY, shape);
  } catch {
    /* ignore */
  }
}

/** Build a bottom-aligned Hammer mesh for the given shape + size. */
export function makeHammerGeometry(
  shape: HammerPrimitive,
  size: [number, number, number]
): THREE.BufferGeometry {
  const [w, h, d] = size;
  switch (shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(Math.max(w, d) * 0.5, Math.max(w, d) * 0.5, h, 24);
    case 'circle':
      return new THREE.CylinderGeometry(Math.max(w, d) * 0.5, Math.max(w, d) * 0.5, Math.max(0.08, h), 32);
    case 'oval': {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, Math.max(0.08, h), 32);
      geo.scale(w, 1, d);
      return geo;
    }
    case 'spike':
      return new THREE.ConeGeometry(Math.max(w, d) * 0.5, h, 16);
    case 'sphere':
      return new THREE.SphereGeometry(Math.max(w, h, d) * 0.5, 20, 16);
    case 'pyramid':
      return new THREE.ConeGeometry(Math.max(w, d) * 0.55, h, 4);
    case 'slab':
      return slabGeometry(w, h, d);
    case 'hex':
      return hexGeometry(Math.max(w, d), h);
    case 'wedge':
    case 'ramp': {
      // Triangle prism along Z (ramp rises toward +Z).
      const hw = w * 0.5;
      const hd = d * 0.5;
      const positions = new Float32Array([
        // bottom
        -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
        // top ridge at +Z
        -hw, h, hd, hw, h, hd,
      ]);
      const indices = [
        0, 1, 2, 0, 2, 3, // bottom
        0, 1, 5, 0, 5, 4, // slope
        3, 2, 5, 3, 5, 4, // back
        0, 3, 4, // left
        1, 5, 2, // right
      ];
      return facetGeometry(indices.flatMap((i) => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]));
    }
    case 'arch': {
      // Visual is built in makeHammerSolidObject (pillars + lintel + torus).
      // Collision pads come from hammerArchCollisionPads — not this box.
      return new THREE.BoxGeometry(w, h, d);
    }
    case 'box':
    default:
      return new THREE.BoxGeometry(w, h, d);
  }
}

/** Visual mesh (or group for arch) for Hammer solids. */
export function makeHammerSolidObject(
  shape: HammerPrimitive,
  size: [number, number, number],
  colorHex = '#64748b'
): THREE.Object3D {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    roughness: 0.85,
    metalness: 0.05,
  });

  if (shape === 'arch') {
    const [w, h, d] = size;
    const group = new THREE.Group();
    const pillarW = Math.max(0.2, w * 0.18);
    const opening = Math.max(0.4, w - pillarW * 2);
    const left = new THREE.Mesh(new THREE.BoxGeometry(pillarW, h, d), mat);
    left.position.set(-w * 0.5 + pillarW * 0.5, h * 0.5, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(pillarW, h, d), mat.clone());
    right.position.set(w * 0.5 - pillarW * 0.5, h * 0.5, 0);
    const lintelH = Math.max(0.2, h * 0.22);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w, lintelH, d), mat.clone());
    lintel.position.set(0, h - lintelH * 0.5, 0);
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(opening * 0.5, Math.min(d, lintelH) * 0.2, 8, 24, Math.PI),
      mat.clone()
    );
    // Upright under the lintel, inside the arch's own depth. (Laid flat it
    // stuck out past the pillars as a ring with no collision.)
    arch.position.set(0, Math.max(0, h - lintelH - opening * 0.5), 0);
    group.add(left, right, lintel, arch);
    group.userData.isHammerSolid = true;
    group.userData.hammerShape = shape;
    return group;
  }

  const geo = makeHammerGeometry(shape, size);
  const mesh = new THREE.Mesh(geo, mat);
  // Bottom-align (sphere centers on mid-height).
  if (shape === 'sphere') {
    mesh.position.y = Math.max(size[0], size[1], size[2]) * 0.5;
  } else if (shape === 'wedge' || shape === 'ramp') {
    mesh.position.y = 0;
  } else {
    mesh.position.y = size[1] * 0.5;
  }
  mesh.userData.isHammerSolid = true;
  mesh.userData.hammerShape = shape;
  return mesh;
}
