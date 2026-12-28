import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createKit, finishTrainingMap } from '../editor/templates/training-kit';
import { CustomMapOverlay } from './custom-map-overlay';

describe('CustomMapOverlay', () => {
  it('draws a box standing on its position, where its collision is', async () => {
    const kit = createKit();
    kit.box('Wall', [2, 0, 5], [4, 3, 1], 'white', { textureUrl: undefined });
    kit.box('Turned', [0, 1, 0], [4, 2, 1], 'white', { textureUrl: undefined, rotation: [0, 90, 0] });
    const overlay = new CustomMapOverlay(new THREE.Scene());
    const doc = finishTrainingMap('t', 'competitive', kit, {}, {});
    // Finished maps are chipped stone; this measures plain boxes, and there is no image loader here.
    for (const e of doc.entities) Object.assign(e, { primitive: 'box', textureUrl: undefined });
    await overlay.load(doc);
    const boundsOf = (name: string) => {
      const root = overlay.getRoot(kit.entities.find((e) => e.name === name)!.id)!;
      root.updateWorldMatrix(true, true);
      return new THREE.Box3().setFromObject(root);
    };
    expect(boundsOf('Wall').min.toArray()).toEqual([0, 0, 4.5]);
    expect(boundsOf('Wall').max.toArray()).toEqual([4, 3, 5.5]);
    expect(boundsOf('Turned').min.y).toBeCloseTo(1);
    expect(boundsOf('Turned').max.y).toBeCloseTo(3);
  });
});
