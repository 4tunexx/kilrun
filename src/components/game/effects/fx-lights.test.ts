import * as THREE from 'three';
import { expect, it } from 'vitest';
import { FxLights } from './fx-lights';

it('lends the lights it has, never adds one, and ignores a light that moved on', () => {
  const scene = new THREE.Scene();
  const fx = new FxLights(scene);
  const count = scene.children.length;
  const at = new THREE.Vector3();
  const first = fx.lend(at, 0xff0000, 5, 6);
  fx.lend(at, 0x00ff00, 5, 6);
  fx.lend(at, 0x0000ff, 7, 6);
  expect(scene.children).toHaveLength(count);
  first.intensity = 99;
  first.off();
  expect(scene.children.some((l) => (l as THREE.PointLight).intensity === 7)).toBe(true);
  expect(scene.children.every((l) => (l as THREE.PointLight).intensity < 99)).toBe(true);
  fx.dispose();
  expect(scene.children).toHaveLength(0);
});
