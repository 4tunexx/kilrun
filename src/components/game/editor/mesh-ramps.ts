/**
 * Slope-aware mesh collision. Box voxelizing turns a smooth ramp into a staircase of bumps; the sim has
 * analytic slope pads (smooth to walk, see padTopZAt in shared/sim-core), so for a mesh that contains a
 * flat, walkable, rectangular slope we bake that slope as a ramp pad and trim the voxel boxes under it
 * so they never poke through its surface.
 *
 * Frame: everything is in the model's local three space (y up). A ramp's `yaw` makes its local +z axis
 * the uphill direction, matching how localPadsToSimPads turns a CsgLocalPad into a sim pad.
 */
import * as THREE from 'three';
import type { CsgLocalPad } from './map-document';

export const MIN_RAMP_TILT_DEG = 6;
export const MAX_RAMP_TILT_DEG = 50;
export const MAX_BAKED_RAMPS = 8;
/** Thickness of the slab under a ramp's surface. */
export const RAMP_SLAB = 0.3;

export const isRampPad = (p: CsgLocalPad): boolean => typeof p.slopeGradX === 'number' && p.slopeGradX > 0;

type Cluster = { n: THREE.Vector3; d: number; verts: THREE.Vector3[]; flatArea: number };

function collectCluster(clusters: Cluster[], n: THREE.Vector3, d: number, tri: THREE.Vector3[], flatArea: number): void {
  for (const c of clusters) {
    if (c.n.dot(n) > 0.9995 && Math.abs(c.d - d) < 0.04) {
      c.verts.push(...tri);
      c.flatArea += flatArea;
      return;
    }
  }
  clusters.push({ n: n.clone(), d, verts: [...tri], flatArea });
}

/** Finds flat, walkable, near-rectangular slopes in a mesh and returns them as ramp pads. */
export function detectRamps(geometry: THREE.BufferGeometry): CsgLocalPad[] {
  const soup = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = soup.getAttribute('position');
  if (!pos) return [];
  soup.computeBoundingBox();
  const bb = soup.boundingBox!;
  const bboxFlat = Math.max(1e-6, (bb.max.x - bb.min.x) * (bb.max.z - bb.min.z));
  const cosMin = Math.cos((MAX_RAMP_TILT_DEG * Math.PI) / 180);
  const cosMax = Math.cos((MIN_RAMP_TILT_DEG * Math.PI) / 180);
  const clusters: Cluster[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const twiceArea = n.length();
    if (twiceArea < 1e-9) continue;
    n.divideScalar(twiceArea);
    if (n.y < cosMin || n.y > cosMax) continue;
    collectCluster(clusters, n, n.dot(a), [a.clone(), b.clone(), c.clone()], (twiceArea / 2) * n.y);
  }
  soup.dispose();

  const out: CsgLocalPad[] = [];
  for (const cl of clusters) {
    if (cl.flatArea < Math.max(0.5, bboxFlat * 0.01)) continue;
    const hx = cl.n.x;
    const hz = cl.n.z;
    const horiz = Math.hypot(hx, hz);
    if (horiz < 1e-6) continue;
    const ux = -hx / horiz; // uphill, horizontal
    const uz = -hz / horiz;
    const vx = uz; // across the slope
    const vz = -ux;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of cl.verts) {
      const u = p.x * ux + p.z * uz;
      const v = p.x * vx + p.z * vz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const run = u1 - u0;
    const width = v1 - v0;
    if (run < 0.5 || width < 0.5) continue;
    // A real ramp fills its rectangle. A curved or ragged patch does not, and is left to the boxes.
    if (cl.flatArea / (run * width) < 0.75) continue;
    const cu = (u0 + u1) / 2;
    const cv = (v0 + v1) / 2;
    const cx = ux * cu + vx * cv;
    const cz = uz * cu + vz * cv;
    const topAtCentre = (cl.d - cl.n.x * cx - cl.n.z * cz) / cl.n.y;
    out.push({
      cx,
      cy: topAtCentre - RAMP_SLAB / 2,
      cz,
      hx: width / 2,
      hy: RAMP_SLAB / 2,
      hz: run / 2,
      yaw: Math.atan2(ux, uz),
      slopeGradX: horiz / cl.n.y,
    });
  }
  out.sort((p, q) => q.hx * q.hz - p.hx * p.hz);
  return out.slice(0, MAX_BAKED_RAMPS);
}

/** Surface height of a ramp pad at a local xz point (the plane, even past the rectangle). */
export function rampTopAt(r: CsgLocalPad, x: number, z: number): number {
  const yaw = r.yaw ?? 0;
  const u = (x - r.cx) * Math.sin(yaw) + (z - r.cz) * Math.cos(yaw);
  return r.cy + r.hy + (r.slopeGradX ?? 0) * u;
}

function overlapsRect(box: CsgLocalPad, r: CsgLocalPad): boolean {
  const yaw = r.yaw ?? 0;
  const ux = Math.sin(yaw), uz = Math.cos(yaw);
  const vx = Math.cos(yaw), vz = -Math.sin(yaw);
  const dx = box.cx - r.cx;
  const dz = box.cz - r.cz;
  // Axis tests: the box's own x / z axes, then the rectangle's u / v axes.
  if (Math.abs(dx) > box.hx + Math.abs(r.hz * ux) + Math.abs(r.hx * vx)) return false;
  if (Math.abs(dz) > box.hz + Math.abs(r.hz * uz) + Math.abs(r.hx * vz)) return false;
  if (Math.abs(dx * ux + dz * uz) > r.hz + box.hx * Math.abs(ux) + box.hz * Math.abs(uz)) return false;
  if (Math.abs(dx * vx + dz * vz) > r.hx + box.hx * Math.abs(vx) + box.hz * Math.abs(vz)) return false;
  return true;
}

/**
 * Lowers every box that reaches above a ramp's surface to the surface (its lowest point under the
 * box), dropping boxes that would be paper-thin. The ramp pad then provides the walkable top, and the
 * trimmed boxes still keep the mass underneath solid.
 */
export function clipBoxesUnderRamps(boxes: CsgLocalPad[], ramps: CsgLocalPad[]): CsgLocalPad[] {
  if (!ramps.length) return boxes;
  const out: CsgLocalPad[] = [];
  for (const box of boxes) {
    let top = box.cy + box.hy;
    const bottom = box.cy - box.hy;
    for (const r of ramps) {
      if (!overlapsRect(box, r)) continue;
      const yaw = r.yaw ?? 0;
      const ux = Math.sin(yaw), uz = Math.cos(yaw);
      let lowest = Infinity;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const x = box.cx + sx * box.hx;
          const z = box.cz + sz * box.hz;
          // Clamp along the slope so a box hanging past the ramp's end isn't judged by the extended plane.
          const u = Math.max(-r.hz, Math.min(r.hz, (x - r.cx) * ux + (z - r.cz) * uz));
          lowest = Math.min(lowest, r.cy + r.hy + (r.slopeGradX ?? 0) * u);
        }
      }
      top = Math.min(top, lowest);
    }
    if (top >= box.cy + box.hy - 1e-6) {
      out.push(box);
    } else if (top - bottom > 0.03) {
      out.push({ ...box, cy: (top + bottom) / 2, hy: (top - bottom) / 2 });
    }
  }
  return out;
}
