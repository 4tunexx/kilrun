import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LifeMotion, findEyes, type LifeInput } from './character-life';

const idle: LifeInput = { yaw: 0, speed: 0, grounded: true, alive: true, focused: false, watching: false, vitality: 1 };
/** Repeatable "random". */
const seeded = () => {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};
const run = (life: LifeMotion, seconds: number, input: Partial<LifeInput> | ((t: number) => Partial<LifeInput>)) => {
  const frames = [];
  for (let t = 0; t < seconds; t += 1 / 60) frames.push({ ...life.step(1 / 60, { ...idle, ...(typeof input === 'function' ? input(t) : input) }) });
  return frames;
};
const peak = (list: { [k: string]: unknown }[], key: string) => Math.max(...list.map((f) => Math.abs(f[key] as number)));

describe('LifeMotion', () => {
  it('breathes, looks around and blinks while standing about', () => {
    const f = run(new LifeMotion(seeded()), 20, {});
    expect(peak(f, 'breath')).toBeGreaterThan(0.01);
    expect(peak(f, 'headYaw')).toBeGreaterThan(0.2);
    const shut = f.filter((x) => x.blink).length / f.length;
    expect(shut).toBeGreaterThan(0.01);
    expect(shut).toBeLessThan(0.15);
  });

  it('keeps the head on the target while aiming', () => {
    expect(peak(run(new LifeMotion(seeded()), 15, { focused: true }), 'headYaw')).toBeLessThan(0.02);
  });

  it('leans into a running turn, not into a turn on the spot', () => {
    const turn = (speed: number) => run(new LifeMotion(seeded()), 1.5, (t) => ({ yaw: t * 4, speed })).at(-1)!.lean;
    expect(turn(7)).toBeGreaterThan(0.1);
    expect(Math.abs(turn(0))).toBeLessThan(0.01);
  });

  it('breathes harder after a sprint and bends over when nearly dead', () => {
    const life = new LifeMotion(seeded());
    const calm = peak(run(life, 5, {}), 'breath');
    run(life, 15, { speed: 8 });
    expect(peak(run(life, 2, {}), 'breath')).toBeGreaterThan(calm * 1.5);
    expect(run(new LifeMotion(seeded()), 3, { vitality: 0.05 }).at(-1)!.hunch).toBeGreaterThan(0.1);
  });

  it('squashes on landing and comes back to its own size', () => {
    const life = new LifeMotion(seeded());
    run(life, 0.8, { grounded: false });
    const land = run(life, 1.5, {});
    expect(Math.min(...land.map((x) => x.squash))).toBeLessThan(-0.03);
    expect(Math.abs(land.at(-1)!.squash)).toBeLessThan(0.002);
  });

  it('snaps back from a hit, then settles', () => {
    const life = new LifeMotion(seeded());
    run(life, 1, {});
    life.hurt(1);
    const f = run(life, 1.2, {});
    expect(f[1]!.joltPitch).toBeLessThan(-0.15);
    expect(Math.abs(f.at(-1)!.joltPitch)).toBeLessThan(0.001);
  });

  it('stays finite and small whatever it is fed', () => {
    const life = new LifeMotion(seeded());
    const f = run(life, 5, (t) => ({ yaw: Math.sin(t * 90) * 3, speed: 40, grounded: Math.sin(t * 30) > 0, vitality: 0 }));
    for (const x of f) {
      for (const v of Object.values(x)) if (typeof v === 'number') expect(Math.abs(v)).toBeLessThan(1);
      expect(x.squash).toBeGreaterThanOrEqual(-0.16);
    }
  });
});

describe('findEyes', () => {
  it('leaves a model without a pair of loose eyes alone', () => {
    expect(findEyes(new THREE.BoxGeometry(1, 1, 1))).toEqual([]);
  });
});
