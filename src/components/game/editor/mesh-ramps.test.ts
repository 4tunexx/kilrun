import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { padTopZAt } from '@shared/sim-core';
import { createSimScratch, stepPlatformer, type SimPad } from '@/lib/platformer-sim';
import type { MapDocument } from './map-document';
import { clipBoxesUnderRamps, detectRamps, isRampPad, rampTopAt } from './mesh-ramps';
import { voxelizeGeometryToPads } from './mesh-voxelize';
import { mapDocToSimPlatforms } from './prefab-storage';

/** A closed wedge: floor level at z=-2, 2 m high at z=2 (uphill = +z), 3 m wide. Outward-facing triangles. */
function wedge(): THREE.BufferGeometry {
  const P = {
    a0: [-1.5, 0, -2], a1: [1.5, 0, -2], b0: [-1.5, 0, 2], b1: [1.5, 0, 2], c0: [-1.5, 2, 2], c1: [1.5, 2, 2],
  } as const;
  const faces: (readonly number[])[][] = [
    [P.a0, P.a1, P.b1, P.b0], // bottom
    [P.a0, P.a1, P.c1, P.c0], // slope
    [P.b0, P.b1, P.c1, P.c0], // back wall
    [P.a0, P.b0, P.c0], // left side
    [P.a1, P.b1, P.c1], // right side
  ];
  const centre = new THREE.Vector3(0, 0.6, 0);
  const pos: number[] = [];
  const tri = (a: readonly number[], b: readonly number[], c: readonly number[]) => {
    const va = new THREE.Vector3(...(a as [number, number, number]));
    const vb = new THREE.Vector3(...(b as [number, number, number]));
    const vc = new THREE.Vector3(...(c as [number, number, number]));
    const n = vb.clone().sub(va).cross(vc.clone().sub(va));
    const outward = n.dot(va.clone().sub(centre)) > 0;
    const order = outward ? [va, vb, vc] : [va, vc, vb];
    for (const v of order) pos.push(v.x, v.y, v.z);
  };
  for (const f of faces) {
    tri(f[0], f[1], f[2]);
    if (f.length === 4) tri(f[0], f[2], f[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

const baseDoc = (entities: MapDocument['entities']): MapDocument =>
  ({ version: 1, name: 'T', gridSize: 1, layers: [{ id: 'l1', name: 'F', visible: true, locked: false, order: 0 }], entities }) as MapDocument;

describe('detectRamps', () => {
  it('finds the wedge slope with the right direction, size and grade', () => {
    const ramps = detectRamps(wedge());
    expect(ramps).toHaveLength(1);
    const r = ramps[0]!;
    expect(isRampPad(r)).toBe(true);
    expect(r.slopeGradX).toBeCloseTo(0.5, 2);
    expect(r.hz * 2).toBeCloseTo(4, 1); // run
    expect(r.hx * 2).toBeCloseTo(3, 1); // width
    expect(Math.sin(r.yaw ?? 0)).toBeCloseTo(0, 2);
    expect(Math.cos(r.yaw ?? 0)).toBeCloseTo(1, 2);
    for (const z of [-2, -1, 0, 1, 2]) expect(rampTopAt(r, 0, z)).toBeCloseTo((z + 2) / 2, 2);
  });

  it('leaves a plain box, a flat floor and a curved dome alone', () => {
    expect(detectRamps(new THREE.BoxGeometry(4, 1, 4))).toHaveLength(0);
    expect(detectRamps(new THREE.SphereGeometry(2, 24, 16))).toHaveLength(0);
  });

  it('ignores slopes that are too steep to walk', () => {
    const steep = new THREE.BoxGeometry(4, 8, 0.2);
    steep.rotateX(THREE.MathUtils.degToRad(25)); // its big faces now lean 65° from flat
    expect(detectRamps(steep)).toHaveLength(0);
  });
});

describe('baking and clipping', () => {
  it('the bake returns boxes plus a ramp, and no box pokes above the ramp surface after clipping', () => {
    const pads = voxelizeGeometryToPads(wedge());
    const ramps = pads.filter(isRampPad);
    const boxes = pads.filter((p) => !isRampPad(p));
    expect(ramps).toHaveLength(1);
    expect(boxes.length).toBeGreaterThan(0);
    const clipped = clipBoxesUnderRamps(boxes, ramps);
    for (const b of clipped) {
      let lowest = Infinity;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) lowest = Math.min(lowest, rampTopAt(ramps[0]!, b.cx + sx * b.hx, b.cz + sz * b.hz));
      expect(b.cy + b.hy).toBeLessThanOrEqual(lowest + 1e-6);
    }
  });
});

describe('exported to the sim', () => {
  const pads = voxelizeGeometryToPads(wedge());
  const entity = (yawDeg: number, scale: number, rotation: [number, number, number] = [0, yawDeg, 0]) =>
    ({
      id: 'w', name: 'Wedge', kind: 'prop', model: 'wedge', solid: true, collideMaterial: 'solid', meshCollisionPads: pads,
      layerId: 'l1', position: [10, 3, -6], rotation, scale: [scale, scale, scale],
    }) as unknown as MapDocument['entities'][number];

  for (const [yaw, scale] of [[0, 1], [40, 1], [130, 1.5], [-75, 0.8]] as const) {
    it(`the sim surface matches the mesh at yaw ${yaw}, scale ${scale}`, () => {
      const sim = mapDocToSimPlatforms(baseDoc([entity(yaw, scale)]));
      const ramp = sim.find((p) => p.slopeGradX);
      expect(ramp).toBeTruthy();
      const a = (yaw * Math.PI) / 180;
      for (const [lx, lz] of [[0, -1.6], [0.5, -0.5], [-0.8, 0.4], [0.2, 1.7]]) {
        // Local mesh point → world (three), as three applies a Y rotation, then scale and position.
        const x = 10 + (lx * scale * Math.cos(a) + lz * scale * Math.sin(a));
        const z = -6 + (-lx * scale * Math.sin(a) + lz * scale * Math.cos(a));
        const expected = 3 + ((lz + 2) / 2) * scale; // slope height at that point
        // sim x = three z, sim y = three x
        expect(padTopZAt(ramp as never, z, x), `local (${lx}, ${lz})`).toBeCloseTo(expected, 1);
      }
    });
  }

  it('a tilted (pitched) instance keeps plain boxes and no ramp', () => {
    const sim = mapDocToSimPlatforms(baseDoc([entity(0, 1, [20, 0, 0])]));
    expect(sim.some((p) => p.slopeGradX)).toBe(false);
    expect(sim.length).toBeGreaterThan(0);
  });

  it('walking up the baked wedge in the real movement sim is smooth: no hops, reaches the top', () => {
    const floor = { x: 0, y: 0, z: 0, width: 30, depth: 20, kind: 'solid', height: 1 } as unknown as SimPad;
    const sim = [floor, ...(mapDocToSimPlatforms(baseDoc([{ ...entity(0, 1), position: [0, 0, 0] }])) as unknown as SimPad[])];
    const bounds = { minX: -50, maxX: 50, minY: -20, maxY: 20, minZ: -10, maxZ: 60 } as never;
    const body = { x: -3, y: 0, z: 0.05, vx: 0, vy: 0, vz: 0, isGrounded: true, energy: 100 };
    const scratch = createSimScratch();
    let lastZ = body.z;
    let maxRise = 0;
    let airborne = 0;
    let topZ = 0;
    for (let i = 0; i < 160 && body.x < 1.9; i++) {
      stepPlatformer(body, { moveX: 1, moveY: 0, jumpPressed: false, sprint: false, crouch: false } as never, 1 / 30, sim, scratch, bounds, { nowMs: i * 33 });
      maxRise = Math.max(maxRise, body.z - lastZ);
      if (!body.isGrounded) airborne++;
      lastZ = body.z;
      topZ = Math.max(topZ, body.z);
    }
    expect(topZ).toBeGreaterThan(1.7);
    expect(maxRise).toBeLessThan(0.3);
    expect(airborne).toBeLessThan(4);
  });
});
