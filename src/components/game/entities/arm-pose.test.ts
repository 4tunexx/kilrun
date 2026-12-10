import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PlayerAnimController } from './player-anim-controller';

function rig() {
  const root = new THREE.Group();
  const bone = (name: string, parent: THREE.Object3D) => {
    const b = new THREE.Bone();
    b.name = name;
    parent.add(b);
    return b;
  };
  const upper = bone('DEF-upper_armR', root);
  const lower = bone('DEF-forearmR', upper);
  const hand = bone('DEF-handR', lower);
  lower.position.set(0, 0, 1);
  hand.position.set(0, 0, 1);
  const clips = [new THREE.AnimationClip('p', 1, [])];
  const anim = new PlayerAnimController(root, clips, { pistol_idle: 'p', idle: 'p' });
  const at = () => hand.getWorldPosition(new THREE.Vector3());
  const step = () => {
    anim.update(0.016, { alive: true, moving: false, speed: 0, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: false, walk: false } as never);
    root.updateMatrixWorld(true);
  };
  return { anim, at, step };
}

describe('per-weapon arm pose', () => {
  it('raises and moves the arm without piling up frame after frame', () => {
    const { anim, at, step } = rig();
    anim.setStance('pistol');
    anim.setArmPose({ rightUpper: [30, 0, 0] });
    step();
    const first = at();
    expect(first.y).toBeCloseTo(1, 1);
    for (let i = 0; i < 20; i++) step();
    expect(at().distanceTo(first)).toBeLessThan(1e-6);
  });

  it('turns the right arm outward towards -X', () => {
    const { anim, at, step } = rig();
    anim.setStance('pistol');
    anim.setArmPose({ rightUpper: [0, 30, 0] });
    step();
    expect(at().x).toBeLessThan(-0.5);
  });

  it('tips the gun arm up and down with the crosshair', () => {
    const { anim, at, step } = rig();
    anim.setStance('pistol');
    anim.setAimPitch(0.7);
    for (let i = 0; i < 30; i++) step();
    expect(at().y).toBeGreaterThan(0.4);
    anim.setAimPitch(-0.7);
    for (let i = 0; i < 30; i++) step();
    expect(at().y).toBeLessThan(-0.4);
    anim.setAimPitch(0);
    for (let i = 0; i < 30; i++) step();
    expect(at().y).toBeCloseTo(0, 2);
  });

  it('leaves the arm alone once the weapon is put away', () => {
    const { anim, at, step } = rig();
    anim.setArmPose({ rightUpper: [45, 0, 0] });
    anim.setStance('pistol');
    step();
    anim.setStance('unarmed');
    step();
    expect(at().y).toBeCloseTo(0);
  });
});
