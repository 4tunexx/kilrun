import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ambientPose, createAmbientParticles, tickAmbientMotion } from './ambient-fx';
import { DEFAULT_ENVIRONMENT, type EditorEntity } from './map-document';

const ent = (over: Partial<EditorEntity>): EditorEntity =>
  ({ id: 'a', name: 'a', kind: 'prop', position: [2, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1], solid: false, ...over }) as EditorEntity;

describe('ambient motion', () => {
  it('orbits a pivot and turns with it', () => {
    const pose = ambientPose(ent({ ambient: { spin: 90, pivot: [0, 0] } }), 1000);
    expect(pose.position[0]).toBeCloseTo(0, 5);
    expect(pose.position[2]).toBeCloseTo(-2, 5);
    expect(pose.yaw).toBe(90);
  });

  it('bobs and rises from the authored height', () => {
    expect(ambientPose(ent({ ambient: { bob: 0.5, periodMs: 4000 } }), 1000).position[1]).toBeCloseTo(1.5, 5);
    const rising = ambientPose(ent({ ambient: { rise: 2, periodMs: 4000 } }), 2000);
    expect(rising.position[1]).toBeCloseTo(2, 5);
    expect(rising.scale).toBeLessThan(1);
  });

  it('leaves anything solid where its collision is', () => {
    const root = new THREE.Object3D();
    tickAmbientMotion(root, ent({ solid: true, ambient: { bob: 3, periodMs: 4000 } }), 1000);
    expect(root.position.y).toBe(0);
  });

  it('makes particles only for maps that ask for them', () => {
    expect(createAmbientParticles(DEFAULT_ENVIRONMENT)).toBeNull();
    const made = createAmbientParticles({ ...DEFAULT_ENVIRONMENT, particles: 'embers' });
    expect(made!.points.geometry.getAttribute('position').count).toBeGreaterThan(0);
    made!.dispose();
  });
});
