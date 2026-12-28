import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AnimeFx, hitPower } from './anime-fx';

const at = new THREE.Vector3(1, 2, 3);
const up = new THREE.Vector3(0, 1, 0);

describe('AnimeFx', () => {
  it('scales a hit by its damage', () => {
    expect(hitPower(10)).toBeLessThan(hitPower(40));
    expect(hitPower(500)).toBe(1);
    const scene = new THREE.Scene();
    const count = (damage: number) => {
      const fx = new AnimeFx(scene);
      fx.hit(at, { damage });
      return fx.count;
    };
    expect(count(100)).toBeGreaterThan(count(10));
  });

  it('is gone within a second, whatever was thrown at it', () => {
    const scene = new THREE.Scene();
    const fx = new AnimeFx(scene);
    fx.hit(at, { damage: 90, melee: true });
    fx.kill(at, '#ff0000', 5);
    fx.wall(at, up);
    fx.muzzle(at, up);
    fx.hurt(at, 30);
    fx.puff(at, 2);
    expect(fx.count).toBeGreaterThan(20);
    for (let i = 0; i < 60; i += 1) fx.update(1 / 60);
    expect(fx.count).toBe(0);
    expect(fx.group.children).toHaveLength(0);
  });

  it('never piles up under a minigun', () => {
    const fx = new AnimeFx(new THREE.Scene());
    for (let i = 0; i < 400; i += 1) {
      fx.hit(at, { damage: 60 });
      fx.wall(at, up);
    }
    expect(fx.count).toBeLessThanOrEqual(90);
  });

  it('cleans up after itself', () => {
    const scene = new THREE.Scene();
    const fx = new AnimeFx(scene);
    fx.kill(at, '#fff', 1);
    fx.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
