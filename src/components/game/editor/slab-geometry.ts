/**
 * Chipped low-poly stone: the look of the trial maps. A slab follows an outline in
 * metres with uneven edges, cut corners and a bevelled rim. The shape never leaves
 * the outline, so the plain box (or hexagon) stays its collision.
 */
import * as THREE from 'three';

type Point = readonly [number, number];

const LONGEST_EDGE = 2.4;
const MOST_CUTS = 14;

/** The same block is chipped the same way every time it is drawn. */
function dice(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

/** Flat shaded, with texture coordinates in metres laid along each face. */
export function facetGeometry(corners: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  geo.computeVertexNormals();
  const normal = geo.getAttribute('normal');
  const uv = new Float32Array((corners.length / 3) * 2);
  for (let i = 0; i < corners.length / 3; i += 1) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const [x, y, z] = [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!];
    const flat = ny >= nx && ny >= nz;
    uv[i * 2] = flat || nz >= nx ? x : z;
    uv[i * 2 + 1] = flat ? z : y;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.userData.metreUV = true;
  return geo;
}

/** `outline` runs counter-clockwise seen from above. The result is centred on its own height. */
function chipped(outline: Point[], h: number, thin: number, seed: number): THREE.BufferGeometry {
  const rnd = dice(seed);
  const rough = Math.min(0.16, thin * 0.06);
  const cut = Math.min(0.4, thin * 0.14);
  const rim: { x: number; z: number; inX: number; inZ: number }[] = [];
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
    const [inX, inZ] = [uz, -ux];
    const from = cut * (0.6 + rnd() * 0.6);
    const to = length - cut * (0.6 + rnd() * 0.6);
    const parts = Math.max(1, Math.min(MOST_CUTS, Math.round((to - from) / LONGEST_EDGE)));
    for (let k = 0; k <= parts; k += 1) {
      const along = from + ((to - from) * (k + (k > 0 && k < parts ? (rnd() - 0.5) * 0.5 : 0))) / parts;
      const dent = k > 0 && k < parts ? rnd() * rough : 0;
      rim.push({ x: ax + ux * along + inX * dent, z: az + uz * along + inZ * dent, inX, inZ });
    }
  });
  const bevel = Math.min(0.13, h * 0.22, thin * 0.12);
  const levels: [y: number, inset: number, jitter: number][] = [[0, rough * 0.8, rough], [h - bevel, 0, 0], [h, bevel, 0]];
  // Tall blocks get carved ledges on the way up.
  const bands = Math.min(4, Math.floor(h / 2.2));
  for (let b = 1; b < bands; b += 1) levels.splice(b, 0, [((h - bevel) * b) / bands, rough * 0.4, rough * 1.6]);
  const rings = levels.map(([y, inset, jitter]) =>
    rim.map((p) => {
      const by = inset + rnd() * jitter;
      return [p.x + p.inX * by, y - h / 2 + (jitter && y > 0 ? (rnd() - 0.5) * 0.5 : 0), p.z + p.inZ * by] as const;
    })
  );
  const out: number[] = [];
  const n = rim.length;
  for (let r = 0; r + 1 < rings.length; r += 1) {
    for (let i = 0; i < n; i += 1) {
      const [a, b, c, d] = [rings[r]![i]!, rings[r]![(i + 1) % n]!, rings[r + 1]![(i + 1) % n]!, rings[r + 1]![i]!];
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const [low, high] = [rings[0]!, rings[rings.length - 1]!];
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    out.push(0, h / 2, 0, ...high[i]!, ...high[j]!, 0, -h / 2, 0, ...low[j]!, ...low[i]!);
  }
  return facetGeometry(out);
}

const seedOf = (...sizes: number[]) => sizes.reduce((s, v, i) => s + Math.round(v * 100) * (i * 7919 + 13), 17);

export function slabGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const [x, z] = [w / 2, d / 2];
  return chipped([[x, z], [x, -z], [-x, -z], [-x, z]], h, Math.min(w, d), seedOf(w, h, d));
}

/** Six sides, two of them facing +x and -x; `size` is measured corner to corner. */
export function hexGeometry(size: number, h: number): THREE.BufferGeometry {
  const outline = Array.from({ length: 6 }, (_, i) => {
    const a = -Math.PI / 6 - (i * Math.PI) / 3;
    return [(Math.cos(a) * size) / 2, (Math.sin(a) * size) / 2] as const;
  });
  return chipped(outline, h, size * 0.8, seedOf(size, h));
}
