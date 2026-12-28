import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gatherDrawn } from './bloom-composer';

describe('gatherDrawn', () => {
  it('excludes the transform helper and its handles', () => {
    const helper = Object.assign(new THREE.Group(), { isTransformControlsRoot: true });
    helper.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.01)));
    expect(gatherDrawn(new THREE.Scene().add(helper)).drawn).toEqual([]);
  });

  it('prepares effects that never glow like everything else', () => {
    const fx = new THREE.Group();
    fx.userData.skipBloom = true;
    const spark = new THREE.Mesh();
    spark.userData = { bloom: true, bloomStrength: 1 };
    const dust = new THREE.Points();
    fx.add(spark, dust);
    expect(gatherDrawn(fx)).toMatchObject({ drawn: [spark, dust], glowing: [] });
  });

  it('excludes collision pads under the editor gizmo group', () => {
    const group = new THREE.Group();
    group.name = '__gizmos';
    const pad = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 2));
    group.add(pad);
    expect(gatherDrawn(group).drawn).toEqual([]);
  });

  it('finds everything shown in one walk', () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const hidden = new THREE.Group().add(new THREE.Mesh());
    hidden.visible = false;
    const scene = new THREE.Scene().add(box, hidden);
    expect(gatherDrawn(scene)).toEqual({ drawn: [box], glowing: [], lights: {} });
    box.userData = { bloom: true, bloomStrength: 0.5 };
    expect(gatherDrawn(scene).glowing).toEqual([box]);
  });
});
