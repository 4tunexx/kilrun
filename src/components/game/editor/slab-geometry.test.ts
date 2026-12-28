import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { hammerShapeCollisionPads } from './hammer-shapes';
import { hexGeometry, slabGeometry } from './slab-geometry';

const outward = (geo: THREE.BufferGeometry) => {
  const p = geo.getAttribute('position');
  let volume = 0;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    volume += a.dot(b.cross(c)) / 6;
  }
  return volume;
};

describe('chipped blocks', () => {
  it.each([[8, 3, 5], [0.6, 0.35, 3], [48, 0.5, 48], [1, 7, 1], [0.2, 2, 6]])('%s x %s x %s fills its box and faces outward', (w, h, d) => {
    const geo = slabGeometry(w, h, d);
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    expect(max.x).toBeLessThanOrEqual(w / 2 + 1e-4);
    expect(max.z).toBeLessThanOrEqual(d / 2 + 1e-4);
    expect(max.x - min.x).toBeGreaterThan(w * 0.95);
    expect(max.y).toBeCloseTo(h / 2, 4);
    expect(min.y).toBeCloseTo(-h / 2, 4);
    expect(outward(geo) / (w * h * d)).toBeGreaterThan(0.75);
    expect(outward(geo) / (w * h * d)).toBeLessThanOrEqual(1);
  });

  it('is the same every time', () => {
    expect(slabGeometry(4, 2, 3).getAttribute('position').array).toEqual(slabGeometry(4, 2, 3).getAttribute('position').array);
  });

  it('a hexagon collides where it is drawn', () => {
    const geo = hexGeometry(8, 3);
    const area = (3 * Math.sqrt(3) * 16) / 2;
    expect(outward(geo) / (area * 3)).toBeGreaterThan(0.9);
    expect(outward(geo) / (area * 3)).toBeLessThanOrEqual(1);
    const pads = hammerShapeCollisionPads('hex', [8, 3, 8])!;
    expect(pads).toHaveLength(3);
    expect(pads[0]!.hx).toBeCloseTo(4 * Math.cos(Math.PI / 6));
    geo.computeBoundingBox();
    expect(geo.boundingBox!.max.x).toBeCloseTo(pads[0]!.hx, 1);
  });
});
