import * as THREE from 'three';
import { expect, it } from 'vitest';
import { speedUpRays } from './fast-rays';

it('finds the same walls as before, also after the shape changed', () => {
  const plain = new THREE.Mesh(new THREE.TorusKnotGeometry(2, 0.6, 80, 16));
  const fast = new THREE.Mesh(plain.geometry.clone());
  for (const m of [plain, fast]) {
    m.position.set(1, 0, 0);
    m.updateMatrixWorld();
  }
  speedUpRays([fast]);
  expect(fast.raycast).not.toBe(plain.raycast);
  const same = () => {
    let found = 0;
    for (let i = 0; i < 60; i++) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(Math.cos(i) * 9, (i % 5) - 2, Math.sin(i) * 9),
        new THREE.Vector3(1 - Math.cos(i) * 9, 0, -Math.sin(i) * 9).normalize()
      );
      const a = ray.intersectObject(plain)[0];
      const b = ray.intersectObject(fast)[0];
      expect(b?.distance ?? -1).toBeCloseTo(a?.distance ?? -1, 4);
      if (a) found++;
    }
    expect(found).toBeGreaterThan(5);
  };
  same();
  for (const m of [plain, fast]) {
    m.geometry.scale(1.4, 0.7, 1);
    m.geometry.computeBoundingSphere();
  }
  same();
});
