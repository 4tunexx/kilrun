import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ShotFx } from './shot-fx';

const settings = { tracerEnabled: true, tracerColor: '#ffd27a', impactSize: 0.08 };

describe('shot effects', () => {
  it('draws a tracer and sparks where the aim meets a wall, then cleans up', () => {
    const scene = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2));
    wall.position.z = 5;
    wall.updateMatrixWorld();
    const fx = new ShotFx(scene);
    const aim = new THREE.Ray(new THREE.Vector3(0, 0, -2), new THREE.Vector3(0, 0, 1));
    fx.shoot(new THREE.Vector3(0.3, 0, 0), aim, 20, [wall], settings);
    expect(fx.count).toBe(2);
    const tracer = scene.children.find((c) => c instanceof THREE.Line) as THREE.Line;
    expect(tracer.geometry.getAttribute('position').getZ(1)).toBeCloseTo(4.9, 2);
    for (let i = 0; i < 30; i++) fx.update(0.02);
    expect(fx.count).toBe(0);
    // Only the reusable blast light and flash stay behind.
    expect(scene.children).toHaveLength(2);
  });

  it('draws nothing when both effects are off', () => {
    const fx = new ShotFx(new THREE.Group());
    const aim = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    fx.shoot(new THREE.Vector3(), aim, 5, [], { ...settings, tracerEnabled: false });
    expect(fx.count).toBe(0);
  });
});
