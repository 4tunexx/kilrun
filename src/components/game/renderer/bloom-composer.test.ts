import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gatherDrawn } from './bloom-composer';

describe('gatherDrawn', () => {
  it('excludes the transform helper and its handles so hover cannot paint darkMesh yellow', () => {
    const helper = new THREE.Group();
    helper.userData.skipBloom = true;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.01));
    plate.name = 'XZ';
    helper.add(plate);
    expect(gatherDrawn(new THREE.Scene().add(helper))).toMatchObject({ drawn: [], overlays: [helper] });
  });

  it('excludes collision pads under the editor gizmo group', () => {
    const group = new THREE.Group();
    group.name = '__gizmos';
    const pad = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 2));
    group.add(pad);
    expect(gatherDrawn(group).drawn).toEqual([]);
  });

  it('leaves ordinary map meshes in the bloom pass', () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const hidden = new THREE.Group().add(new THREE.Mesh());
    hidden.visible = false;
    const scene = new THREE.Scene().add(box, hidden);
    expect(gatherDrawn(scene)).toEqual({ drawn: [box], overlays: [], glows: false });
    box.userData = { bloom: true, bloomStrength: 0.5 };
    expect(gatherDrawn(scene).glows).toBe(true);
  });
});
