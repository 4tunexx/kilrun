import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { weaponMuzzle } from './muzzle';

/** A gun whose model runs along its own X, turned to point forward like the pack's. */
function gun(length: number) {
  const holder = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.2, 0.05));
  mesh.rotation.y = -Math.PI / 2;
  holder.add(mesh);
  return holder;
}

describe('weapon muzzle', () => {
  it('finds the far end of the barrel and follows the aim', () => {
    const holder = gun(0.8);
    holder.position.set(1, 1, 0);
    const tip = new THREE.Vector3();
    const dir = new THREE.Vector3();
    expect(weaponMuzzle(holder, tip, dir)).toBe(true);
    expect(tip.z).toBeCloseTo(0.4);
    expect(dir.z).toBeCloseTo(1);
    holder.rotation.x = -Math.PI / 2; // muzzle straight up
    weaponMuzzle(holder, tip, dir);
    expect(tip.y).toBeCloseTo(1.4);
    expect(dir.y).toBeCloseTo(1);
  });

  it('measures again after the weapon is swapped', () => {
    const holder = gun(0.8);
    const tip = new THREE.Vector3();
    weaponMuzzle(holder, tip);
    holder.clear();
    holder.add(...gun(1.4).children);
    weaponMuzzle(holder, tip);
    expect(tip.z).toBeCloseTo(0.7);
  });
});
