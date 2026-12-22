import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createTrainingRoyaleMap } from '../editor/templates/training-maps';
import { batchStaticScenery, isStaticScenery } from './static-batch';

const box = (x: number, color = 0x888888) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color }));
  mesh.position.x = x;
  return mesh;
};

describe('static scenery batching', () => {
  it('merges look-alikes, keeps odd ones, and leaves raycasts working', () => {
    const scene = new THREE.Scene();
    const meshes = [box(0), box(3), box(6, 0xff0000)];
    scene.add(...meshes);
    const batch = batchStaticScenery(scene, meshes);

    expect(batch.merged).toBe(2);
    expect(batch.batches).toBe(1);
    expect(meshes.map((m) => m.visible)).toEqual([false, false, true]);
    const ray = new THREE.Raycaster(new THREE.Vector3(3, 5, 0), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(meshes[1]).length).toBeGreaterThan(0);

    batch.dispose();
    expect(meshes.every((m) => m.visible)).toBe(true);
    expect(scene.getObjectByName('static-scenery')).toBeUndefined();
  });

  it('writes each mesh texture placement into the merged UVs', () => {
    const scene = new THREE.Scene();
    const image = { src: 'grid.png', width: 4, height: 4 };
    const meshes = [2, 5].map((repeat, i) => {
      const mesh = box(i * 3);
      const map = new THREE.Texture(image as unknown as HTMLImageElement);
      map.repeat.set(repeat, repeat);
      (mesh.material as THREE.MeshStandardMaterial).map = map;
      return mesh;
    });
    scene.add(...meshes);
    batchStaticScenery(scene, meshes);
    const merged = scene.getObjectByName('static-scenery')!.children[0] as THREE.Mesh;
    const uv = merged.geometry.getAttribute('uv');
    expect(Math.max(...Array.from(uv.array))).toBeCloseTo(5);
    expect((merged.material as THREE.MeshStandardMaterial).map!.repeat.x).toBe(1);
  });

  it('covers most of the battle royale map but nothing that moves', () => {
    const { entities } = createTrainingRoyaleMap();
    const scenery = entities.filter((e) => isStaticScenery(e, new Set()));
    expect(scenery.length).toBeGreaterThan(entities.length * 0.7);
    expect(scenery.some((e) => e.ambient || e.motion)).toBe(false);
  });
});
