import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_BULLET_HOLES, ShotFx } from './shot-fx';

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
    // The reusable blast light and flash stay behind, the empty comic layer, and the bullet hole.
    expect(scene.children).toHaveLength(4);
    expect(fx.anime.count).toBe(0);
    expect(fx.holeCount).toBe(1);
  });

  it('leaves a hole on the wall, facing the shooter, one per pellet', () => {
    const scene = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2));
    wall.position.z = 5;
    wall.updateMatrixWorld();
    const fx = new ShotFx(scene);
    const aim = new THREE.Ray(new THREE.Vector3(0, 0, -2), new THREE.Vector3(0, 0, 1));
    fx.shoot(new THREE.Vector3(0, 0, 0), aim, 20, [wall], settings, null, { pellets: 6, spread: 0.3 });
    expect(fx.holeCount).toBe(6);
    const holes = scene.children.find((c) => c.name === 'bullet_holes')!;
    const first = holes.children[0]!;
    expect(first.position.z).toBeLessThan(4.9);
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(first.quaternion);
    expect(facing.z).toBeLessThan(-0.99);
    fx.clearHoles();
    expect(fx.holeCount).toBe(0);
  });

  it('reuses the oldest holes once the limit is reached and can be turned off', () => {
    const scene = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2));
    wall.position.z = 5;
    wall.updateMatrixWorld();
    const fx = new ShotFx(scene);
    const aim = new THREE.Ray(new THREE.Vector3(0, 0, -2), new THREE.Vector3(0, 0, 1));
    for (let i = 0; i < MAX_BULLET_HOLES + 20; i++) fx.shoot(new THREE.Vector3(), aim, 20, [wall], settings);
    expect(fx.holeCount).toBe(MAX_BULLET_HOLES);
    const off = new ShotFx(new THREE.Group());
    off.shoot(new THREE.Vector3(), aim, 20, [wall], { ...settings, bulletHoles: false });
    expect(off.holeCount).toBe(0);
  });

  it('draws nothing when both effects are off', () => {
    const fx = new ShotFx(new THREE.Group());
    const aim = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, 1));
    fx.shoot(new THREE.Vector3(), aim, 5, [], { ...settings, tracerEnabled: false });
    expect(fx.count).toBe(0);
  });
});
