import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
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

  it('keeps the support hand on a long gun as the aim tips', () => {
    const root = new THREE.Group();
    const bone = (name: string, parent: THREE.Object3D, z: number, x = 0) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, 0, z);
      parent.add(b);
      return b;
    };
    const ur = bone('DEF-upper_armR', root, 0, -0.2);
    const hr = bone('DEF-handR', bone('DEF-forearmR', ur, 0.4), 0.4);
    const ul = bone('DEF-upper_armL', root, 0, 0.2);
    const ll = bone('DEF-forearmL', ul, 0.5);
    const hl = bone('DEF-handL', ll, 0.5);
    const clips = [new THREE.AnimationClip('r', 1, [])];
    const anim = new PlayerAnimController(root, clips, { rifle_idle: 'r', idle: 'r' });
    anim.setStance('rifle');
    const frame = { alive: true, moving: false, speed: 0, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: false, walk: false } as never;
    const gap = () => {
      root.updateMatrixWorld(true);
      const q = hr.getWorldQuaternion(new THREE.Quaternion()).invert();
      return hl.getWorldPosition(new THREE.Vector3()).sub(hr.getWorldPosition(new THREE.Vector3())).applyQuaternion(q);
    };
    anim.update(0.016, frame);
    const rest = gap();
    anim.setAimPitch(0.8);
    for (let i = 0; i < 40; i++) anim.update(0.016, frame);
    const tipped = gap();
    expect(tipped.distanceTo(rest)).toBeLessThan(0.02);
    const wp = hl.getWorldPosition(new THREE.Vector3());
    expect(wp.y).toBeGreaterThan(0.2);
  });
});

describe('weapon inspect and knife flourish', () => {
  function inspectRig(stance: 'pistol' | 'melee') {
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
    const anim = new PlayerAnimController(root, clips, { pistol_idle: 'p', melee_idle: 'p', idle: 'p' });
    anim.setStance(stance);
    const step = () => {
      anim.update(0.016, { alive: true, moving: false, speed: 0, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: false, walk: false } as never);
      root.updateMatrixWorld(true);
    };
    return { anim, step, root, hand: () => hand.getWorldPosition(new THREE.Vector3()) };
  }

  it('lifts the arm for a gun inspect and settles back afterwards', () => {
    const { anim, step, hand } = inspectRig('pistol');
    step();
    const rest = hand();
    expect(anim.triggerInspect()).toBeGreaterThan(0);
    // Into the middle of the take.
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now').mockReturnValue(start + 1500);
    step();
    expect(hand().distanceTo(rest)).toBeGreaterThan(0.05);
    spy.mockReturnValue(start + 10000);
    step();
    expect(hand().distanceTo(rest)).toBeLessThan(1e-6);
    spy.mockRestore();
  });

  it('every armed stance can be flourished, bare hands cannot', () => {
    expect(inspectRig('pistol').anim.triggerFlourish()).toBeGreaterThan(0);
    const { anim } = inspectRig('melee');
    expect(anim.triggerFlourish()).toBeGreaterThan(0);
    expect(anim.isFlourishing()).toBe(true);
    anim.cancelFlourish();
    expect(anim.isFlourishing()).toBe(false);
  });

  it('a flourish does not end the inspect cancel rules, and an inspect does not end a flourish', () => {
    const { anim } = inspectRig('melee');
    anim.triggerFlourish();
    anim.cancelInspect();
    expect(anim.isFlourishing()).toBe(true);
  });

  it('turns the weapon end over end during a flourish, and puts it back after', () => {
    const { anim, step } = inspectRig('melee');
    const holder = new THREE.Object3D();
    step();
    anim.placeWeapon(holder, { drawn: true });
    const rest = holder.quaternion.clone();
    anim.triggerFlourish();
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now').mockReturnValue(start + 400);
    step();
    anim.placeWeapon(holder, { drawn: true });
    expect(holder.quaternion.angleTo(rest)).toBeGreaterThan(0.2);
    spy.mockReturnValue(start + 10000);
    step();
    anim.placeWeapon(holder, { drawn: true });
    expect(holder.quaternion.angleTo(rest)).toBeLessThan(1e-4);
    spy.mockRestore();
  });

  it('keeps flourishing while the player runs, but dying ends it', () => {
    const { anim, root } = inspectRig('melee');
    const run = { alive: true, moving: true, speed: 5, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: true, walk: false } as never;
    anim.triggerFlourish();
    anim.update(0.016, run);
    root.updateMatrixWorld(true);
    expect(anim.isFlourishing()).toBe(true);
    anim.update(0.016, { ...(run as object), grounded: false } as never);
    expect(anim.isFlourishing()).toBe(true);
    anim.update(0.016, { ...(run as object), alive: false } as never);
    expect(anim.isFlourishing()).toBe(false);
  });

  it('a plain inspect is still cancelled by movement', () => {
    const { anim } = inspectRig('pistol');
    anim.triggerInspect();
    anim.update(0.016, { alive: true, moving: true, speed: 4, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: false, walk: false } as never);
    expect(anim.isInspecting()).toBe(false);
  });
});
