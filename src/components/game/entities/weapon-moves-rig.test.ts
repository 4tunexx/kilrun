import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerAnimController } from './player-anim-controller';
import { FLOURISH_MS, INSPECT_MS, type WeaponClass } from './weapon-moves';

/** A person-shaped rig (facing +Z, right = -X) with arms held out in front like a gun hold. */
function person(stance: 'pistol' | 'rifle' | 'melee', gunLength: number) {
  const root = new THREE.Group();
  const bone = (name: string, parent: THREE.Object3D, pos: [number, number, number], rot?: THREE.Quaternion) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...pos);
    if (rot) b.quaternion.copy(rot);
    parent.add(b);
    return b;
  };
  const hips = bone('DEF-spine', root, [0, 1, 0]);
  const s1 = bone('DEF-spine.001', hips, [0, 0.15, 0]);
  const s2 = bone('DEF-spine.002', s1, [0, 0.15, 0]);
  const chest = bone('DEF-spine.003', s2, [0, 0.15, 0]);
  const aim = (x: number, y: number, z: number) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z).normalize());
  const arm = (side: 'R' | 'L', x: number) => {
    const up = bone(`DEF-upper_arm${side}`, chest, [x, 0.12, 0], aim(-Math.sign(x) * 0.15, -0.25, 1));
    // Elbow bent about 70° towards the body, hand out in front of the chest.
    const fore = bone(`DEF-forearm${side}`, up, [0, 0.29, 0], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.1));
    const hand = bone(`DEF-hand${side}`, fore, [0, 0.26, 0]);
    return { up, fore, hand };
  };
  const right = arm('R', -0.2);
  const left = arm('L', 0.2);
  root.updateMatrixWorld(true);
  const clip = new THREE.AnimationClip('p', 1, []);
  const anim = new PlayerAnimController(root, [clip], { pistol_idle: 'p', rifle_idle: 'p', melee_idle: 'p', idle: 'p' });
  anim.setStance(stance);

  // A gun-shaped box, barrel along +Z, grip at the origin.
  const holder = new THREE.Object3D();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, gunLength).translate(0, 0.02, gunLength / 2 - 0.06));
  holder.add(mesh);
  const frame = { alive: true, moving: false, speed: 0, grounded: true, crouch: false, sliding: false, flipping: false, aiming: false, sprint: false, walk: false } as never;
  const step = (extra: object = {}) => {
    anim.update(0.016, { ...(frame as object), ...extra } as never);
    root.updateMatrixWorld(true);
    anim.placeWeapon(holder, { drawn: true });
  };
  const elbow = (a: { up: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D }) => {
    const A = a.up.getWorldPosition(new THREE.Vector3());
    const B = a.fore.getWorldPosition(new THREE.Vector3());
    const C = a.hand.getWorldPosition(new THREE.Vector3());
    return THREE.MathUtils.radToDeg(A.sub(B).angleTo(C.sub(B)));
  };
  return { anim, root, step, holder, right, left, elbow };
}

const RIGS: { name: string; cls: WeaponClass; stance: 'pistol' | 'rifle' | 'melee'; length: number }[] = [
  { name: 'knife', cls: 'blade', stance: 'melee', length: 0.3 },
  { name: 'pistol', cls: 'pistol', stance: 'pistol', length: 0.2 },
  { name: 'smg', cls: 'compact', stance: 'rifle', length: 0.45 },
  { name: 'rifle', cls: 'long', stance: 'rifle', length: 0.95 },
  { name: 'sniper', cls: 'sniper', stance: 'rifle', length: 1.2 },
];

afterEach(() => vi.restoreAllMocks());

describe.each(RIGS)('$name moves keep the arms intact', ({ cls, stance, length }) => {
  const run = (play: 'inspect' | 'flourish', extra: object = {}) => {
    const r = person(stance, length);
    r.step();
    r.step();
    expect(r.anim.weaponClass()).toBe(cls);
    const ms = play === 'inspect' ? r.anim.triggerInspect() : r.anim.triggerFlourish();
    expect(ms).toBe(play === 'inspect' ? INSPECT_MS[cls] : FLOURISH_MS[cls]);
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now');
    const elbows: number[] = [];
    let farthest = 0;
    const rest = r.holder.position.clone();
    for (let i = 0; i <= 60; i++) {
      spy.mockReturnValue(start + (ms * i) / 60);
      r.step(extra);
      for (const a of [r.right, r.left]) elbows.push(r.elbow(a));
      for (const b of [r.right.up, r.right.fore, r.right.hand, r.left.up, r.left.fore, r.left.hand]) {
        for (const v of b.quaternion.toArray()) expect(Number.isFinite(v)).toBe(true);
      }
      expect(Number.isFinite(r.holder.position.x + r.holder.position.y + r.holder.position.z)).toBe(true);
      farthest = Math.max(farthest, r.holder.position.distanceTo(rest));
    }
    return { elbows, farthest, r, spy, start, ms };
  };

  it('inspect: no elbow folds flat or snaps straight, and it ends where it began', () => {
    const { elbows, r, spy, start, ms } = run('inspect');
    expect(Math.min(...elbows)).toBeGreaterThan(15);
    expect(Math.max(...elbows)).toBeLessThan(178);
    spy.mockReturnValue(start + ms + 500);
    r.step();
    expect(r.anim.isInspecting()).toBe(false);
  });

  it('flourish: arms stay intact, also while running and in the air', () => {
    for (const extra of [{}, { moving: true, speed: 5, sprint: true }, { grounded: false }]) {
      const { elbows } = run('flourish', extra);
      expect(Math.min(...elbows)).toBeGreaterThan(15);
      expect(Math.max(...elbows)).toBeLessThan(178);
    }
  });

  it('flourish runs to the end while moving, then stops', () => {
    const r = person(stance, length);
    const move = { moving: true, speed: 5, sprint: true };
    r.step(move);
    r.step(move);
    const ms = r.anim.triggerFlourish();
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now');
    for (const f of [0.2, 0.5, 0.9]) {
      spy.mockReturnValue(start + ms * f);
      r.step(move);
      expect(r.anim.isFlourishing()).toBe(true);
    }
    spy.mockReturnValue(start + ms + 200);
    r.step(move);
    expect(r.anim.isFlourishing()).toBe(false);
  });
});

describe('weapon size decides the trick', () => {
  it('measures the weapon and sorts the same rifle stance into SMG and big gun', () => {
    const smg = person('rifle', 0.45);
    smg.step();
    smg.step();
    const rifle = person('rifle', 0.95);
    rifle.step();
    rifle.step();
    expect(smg.anim.weaponClass()).toBe('compact');
    expect(rifle.anim.weaponClass()).toBe('long');
  });

  it('throws a rifle up and lands it back in the hands', () => {
    const r = person('rifle', 0.95);
    r.step();
    r.step();
    const rest = r.holder.position.clone();
    const turn = r.holder.quaternion.clone();
    const ms = r.anim.triggerFlourish();
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now');
    let peak = 0;
    let last = rest.clone();
    let jump = 0;
    for (let i = 0; i <= 120; i++) {
      spy.mockReturnValue(start + (ms * i) / 120);
      r.step();
      peak = Math.max(peak, r.holder.position.y - rest.y);
      jump = Math.max(jump, r.holder.position.distanceTo(last));
      last = r.holder.position.clone();
    }
    expect(peak).toBeGreaterThan(0.45);
    // No teleporting between hand and air.
    expect(jump).toBeLessThan(0.12);
    spy.mockReturnValue(start + ms + 300);
    r.step();
    expect(r.holder.position.distanceTo(rest)).toBeLessThan(0.05);
    expect(r.holder.quaternion.angleTo(turn)).toBeLessThan(0.05);
  });

  it('F F with F held keeps the knife spinning in the hand, and letting go puts it back', () => {
    const r = person('melee', 0.3);
    r.step();
    r.step();
    const rest = r.holder.position.clone();
    const turn = r.holder.quaternion.clone();
    r.anim.triggerFlourish();
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now');
    let peak = 0;
    let turned = 0;
    let before = r.holder.quaternion.clone();
    for (let ms = 0; ms <= 6000; ms += 16) {
      spy.mockReturnValue(start + ms);
      r.anim.setFlourishHeld(true);
      r.step();
      peak = Math.max(peak, r.holder.position.y - rest.y);
      turned += r.holder.quaternion.angleTo(before);
      before = r.holder.quaternion.clone();
    }
    expect(r.anim.isFlourishing()).toBe(true);
    expect(r.anim.flourishSignal()).toBe(true);
    expect(turned).toBeGreaterThan(Math.PI * 2 * 9);
    expect(peak).toBeLessThan(0.4);
    r.anim.setFlourishHeld(false);
    for (let ms = 6016; ms <= 6800; ms += 16) {
      spy.mockReturnValue(start + ms);
      r.step();
    }
    expect(r.anim.isFlourishing()).toBe(false);
    expect(r.holder.quaternion.angleTo(turn)).toBeLessThan(0.05);
  });

  it('F F and let go throws the knife, and tells others so only at the start', () => {
    const r = person('melee', 0.3);
    r.step();
    r.step();
    const rest = r.holder.position.y;
    const ms = r.anim.triggerFlourish();
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now');
    let peak = 0;
    for (let i = 0; i < 60; i++) {
      spy.mockReturnValue(start + (ms * i) / 60);
      r.step();
      if (i === 2) expect(r.anim.flourishSignal()).toBe(true);
      if (i > 8) expect(r.anim.flourishSignal()).toBe(false);
      peak = Math.max(peak, r.holder.position.y - rest);
    }
    expect(peak).toBeGreaterThan(0.35);
  });

  it('plays an authored flourish instead of the built-in one, for its own length', () => {
    const r = person('rifle', 1.0);
    r.step();
    r.step();
    const rest = r.holder.position.clone();
    r.anim.setWeaponMoves({ flourish: { ms: 2500, keys: [{ t: 0.5, pos: [0, 0.2, 0], rot: [0, 0, 0] }] } });
    const start = performance.now();
    const spy = vi.spyOn(performance, 'now').mockReturnValue(start);
    expect(r.anim.triggerFlourish()).toBe(2500);
    spy.mockReturnValue(start + 1250);
    r.step();
    expect(r.holder.position.y - rest.y).toBeCloseTo(0.2, 1);
    // Scrubbing holds it at the asked point, as Model Studio does.
    r.anim.scrubMove('flourish', 0);
    r.step();
    expect(r.holder.position.distanceTo(rest)).toBeLessThan(0.05);
    spy.mockRestore();
  });
});
