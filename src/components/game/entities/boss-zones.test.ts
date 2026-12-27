import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BossZoneLayer } from './boss-zones';
import type { NetObstacleState } from '../net/types';

const boss = (power: string) => ({ id: 'mon_1', monsterKind: 'boss', x: 0, y: 0, z: 0, height: 3, power }) as NetObstacleState;
const near = new THREE.Vector3(0, 2, 4);

describe('boss effects', () => {
  it('cleans up after a marked strike and shakes the camera when it lands close', () => {
    const scene = new THREE.Scene();
    const layer = new BossZoneLayer(scene);
    const root = scene.getObjectByName('boss-zones')!;
    layer.add({ kind: 'fire', x: 0, y: 0, z: 0, radius: 2, delayMs: 500, fromX: 0, fromY: 0, fromZ: 2 });
    layer.update(0.1, near);
    expect(layer.consumeShake()).toBe(0);
    layer.update(0.5, near);
    expect(layer.consumeShake()).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) layer.update(0.1, near);
    expect(root.children).toHaveLength(2);
    layer.destroy();
    expect(scene.children).toHaveLength(0);
  });

  it('jolts on a slam landing and on the boss arriving', () => {
    const layer = new BossZoneLayer(new THREE.Scene());
    layer.update(0.01, near);
    layer.watch([boss('slam')]);
    expect(layer.consumeShake()).toBeGreaterThan(0);
    layer.watch([boss('slam')]);
    expect(layer.consumeShake()).toBe(0);
    layer.watch([boss('')]);
    expect(layer.consumeShake()).toBeGreaterThan(0);
  });
});
