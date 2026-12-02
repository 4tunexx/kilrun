import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { COLLISION_SEAM_SKIN, PLAYER_BODY_RADIUS } from '@shared/sim-constants';
import { findSupportPad, resolveSolidPads, type CorePad } from '@shared/sim-core';
import { hammerShapeCollisionPads, type HammerPrimitive } from './hammer-shapes';
import { HAMMER_SOLID_MODEL, type CsgLocalPad, type MapDocument } from './map-document';
import { voxelizeGeometryToPads } from './mesh-voxelize';
import { mapDocToSimPlatforms } from './prefab-storage';

/** Local pads at scale 1 on the origin, in sim space (x = three z, y = three x). */
const toSim = (pads: CsgLocalPad[]): CorePad[] =>
  pads.map((p) => ({
    x: p.cz,
    y: p.cx,
    z: p.cy + p.hy,
    width: p.hz * 2,
    depth: p.hx * 2,
    height: p.hy * 2,
    rotYaw: p.yaw ?? 0,
  }));

/** Walk toward the origin along an angle and report where the body is stopped. */
function stopDistance(pads: CorePad[], angle: number, z = 0) {
  let x = Math.cos(angle) * 4;
  let y = Math.sin(angle) * 4;
  for (let i = 0; i < 400; i++) {
    const nx = x - Math.cos(angle) * 0.02;
    const ny = y - Math.sin(angle) * 0.02;
    const out = resolveSolidPads({ x: nx, y: ny, z }, pads, PLAYER_BODY_RADIUS, 1.7, true);
    if (out.touchingWall) return Math.hypot(out.x, out.y);
    x = nx;
    y = ny;
  }
  return 0;
}

const shape = (id: HammerPrimitive, size: [number, number, number]) =>
  toSim(hammerShapeCollisionPads(id, size)!);

describe('collision follows what is visible', () => {
  const angles = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2 + 0.013);

  it('stops the body at the surface of a cylinder from every direction', () => {
    const pads = shape('cylinder', [2, 2, 2]);
    for (const a of angles) {
      const gap = stopDistance(pads, a) - PLAYER_BODY_RADIUS - 1;
      expect(gap).toBeLessThan(0.03);
      expect(gap).toBeGreaterThan(-0.05);
    }
  });

  it('has no square box around a cone, and does not walk the player up it', () => {
    const pads = shape('spike', [2, 3, 2]);
    // The old single box stopped a diagonal approach 0.4 m outside the base.
    for (const a of angles) expect(stopDistance(pads, a) - PLAYER_BODY_RADIUS).toBeLessThan(1.02);
    const into = resolveSolidPads({ x: 1.1, y: 0, z: 0 }, pads, PLAYER_BODY_RADIUS, 1.7, true);
    expect(into.z).toBe(0);
    expect(into.x).toBeGreaterThan(1.1);
  });

  it('fits the four-sided pyramid as a diamond, not a box', () => {
    const pads = shape('pyramid', [2, 1.5, 2]);
    expect(stopDistance(pads, Math.PI / 4)).toBeLessThan(stopDistance(pads, 0) - 0.15);
  });

  it('rounds box corners to the body instead of keeping a square collider', () => {
    const box: CorePad = { x: 0, y: 0, z: 3, width: 2, depth: 2, height: 3 };
    const corner = stopDistance([box], Math.PI / 4);
    expect(corner).toBeCloseTo(Math.SQRT2 + PLAYER_BODY_RADIUS, 1);
  });

  it('slides along a wall made of two pieces without catching on the join', () => {
    const piece = (y: number): CorePad => ({
      x: 0,
      y,
      z: 3,
      width: 1,
      depth: 2 + COLLISION_SEAM_SKIN * 2,
      height: 3,
    });
    for (const pads of [
      [piece(-1), piece(1)],
      [piece(1), piece(-1)],
    ]) {
      let y = -1;
      for (let i = 0; i < 100; i++) {
        const out = resolveSolidPads({ x: 0.7, y: y + 0.02, z: 0 }, pads);
        expect(out.x).toBeCloseTo(0.75, 5);
        expect(out.y).toBeCloseTo(y + 0.02, 5);
        y = out.y;
      }
    }
  });
});

describe('mesh bake', () => {
  const block = (w: number, h: number, d: number, x: number, y: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, 0);

  it('bakes a doorway with faces exactly where the mesh has them', () => {
    // Two posts and a lintel with deliberately awkward dimensions.
    const geometry = mergeGeometries([
      block(0.17, 2.31, 0.3, -0.915, 1.155),
      block(0.17, 2.31, 0.3, 0.915, 1.155),
      block(2, 0.29, 0.3, 0, 2.455),
    ])!;
    const pads = voxelizeGeometryToPads(geometry);
    const filled = (x: number, y: number) =>
      pads.some((p) => Math.abs(x - p.cx) <= p.hx && Math.abs(y - p.cy) <= p.hy);
    expect(filled(-0.83 - 0.01, 1)).toBe(true);
    expect(filled(-0.83 + 0.01, 1)).toBe(false);
    expect(filled(0.83 - 0.01, 1)).toBe(false);
    expect(filled(0, 2.31 - 0.01)).toBe(false);
    expect(filled(0, 2.31 + 0.01)).toBe(true);
    expect(Math.max(...pads.map((p) => p.cy + p.hy))).toBeCloseTo(2.6, 2);
  });

  it('still fits an open shell instead of failing the bake', () => {
    const dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 4);
    expect(voxelizeGeometryToPads(dome.toNonIndexed()).length).toBeGreaterThan(0);
  });

  it('keeps a model built from double-sided faces solid', () => {
    const single = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    const flipped = single.clone();
    const position = flipped.getAttribute('position');
    for (let i = 0; i < position.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(position, i + 1);
      const b = new THREE.Vector3().fromBufferAttribute(position, i + 2);
      position.setXYZ(i + 1, b.x, b.y, b.z);
      position.setXYZ(i + 2, a.x, a.y, a.z);
    }
    expect(voxelizeGeometryToPads(mergeGeometries([single, flipped])!).length).toBeGreaterThan(0);
  });
});

describe('turned and tilted blocks', () => {
  const doc = (rotation: [number, number, number]) =>
    ({
      entities: [
        {
          id: 'beam',
          name: 'Beam',
          kind: 'prop',
          model: HAMMER_SOLID_MODEL,
          primitive: 'box',
          solid: true,
          collideMaterial: 'solid',
          collisionSize: [0.4, 0.4, 8],
          layerId: 'l1',
          position: [0, 3, 0],
          rotation,
          scale: [1, 1, 1],
        },
      ],
      layers: [{ id: 'l1', name: 'L' }],
    }) as unknown as MapDocument;

  it('leaves the air beside a diagonal ramp beam open', () => {
    const pads = mapDocToSimPlatforms(doc([20, 45, 0]));
    // Two metres to the side of the beam: a world-axis box used to fill this.
    for (const [x, y] of [
      [2, -2],
      [-2, 2],
    ]) {
      const out = resolveSolidPads({ x, y, z: 3 }, pads, PLAYER_BODY_RADIUS, 1.7, false);
      expect(out.touchingWall).toBe(false);
      expect(findSupportPad(x, y, 3, pads, PLAYER_BODY_RADIUS, 2)).toBeNull();
    }
  });
});
