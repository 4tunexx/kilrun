import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FLOURISH_MS, INSPECT_MS, classifyWeapon, flourishPose, inspectMove, pivotPoint, type WeaponClass } from './weapon-moves';

const CLASSES: WeaponClass[] = ['blade', 'pistol', 'compact', 'long'];
const TAU = Math.PI * 2;

describe('classifyWeapon', () => {
  it('sorts by stance and size', () => {
    expect(classifyWeapon('melee', 0.4)).toBe('blade');
    expect(classifyWeapon('pistol', 0.2)).toBe('pistol');
    expect(classifyWeapon('rifle', 0.45)).toBe('compact');
    expect(classifyWeapon('rifle', 0.95)).toBe('long');
    expect(classifyWeapon('rifle', null)).toBe('long');
    expect(classifyWeapon('unarmed', 0.5)).toBeNull();
  });
});

describe('flourishPose', () => {
  it.each(CLASSES)('%s starts and ends at rest', (cls) => {
    for (const t of [0, 1]) {
      const f = flourishPose(cls, t);
      expect(f.toss).toBeCloseTo(0, 5);
      expect(f.lift).toBeCloseTo(0, 5);
      // Whole turns only: the weapon lands back the way it started.
      expect(Math.abs(Math.sin(f.spin / 2))).toBeLessThan(1e-6);
      expect(Math.abs(Math.sin(f.roll / 2))).toBeLessThan(1e-6);
    }
  });

  it('spins the knife three times and the pistol round the finger', () => {
    expect(flourishPose('blade', 1).spin).toBeCloseTo(TAU * 3, 5);
    expect(flourishPose('pistol', 0.5).pivot).toBe('finger');
    // The pistol turns back on itself at the end.
    const peak = Math.max(...Array.from({ length: 51 }, (_, i) => flourishPose('pistol', i / 50).spin));
    expect(peak).toBeGreaterThan(TAU * 1.9);
    expect(flourishPose('pistol', 1).spin).toBeCloseTo(TAU, 5);
  });

  it('never takes a two-hand gun out of the hands', () => {
    for (const cls of ['compact', 'long'] as const) {
      for (let i = 0; i <= 50; i++) {
        const f = flourishPose(cls, i / 50);
        expect([f.toss, f.spin, f.support, f.pivot]).toEqual([0, 0, 1, 'grip']);
        expect(Math.abs(f.roll)).toBeLessThanOrEqual(1);
      }
    }
    expect(Math.abs(flourishPose('long', 0.3).roll)).toBeGreaterThan(0.5);
  });

  it('keeps the free hand on a two-hand gun through the move', () => {
    expect(flourishPose('compact', 0.5).support).toBe(1);
    expect(flourishPose('pistol', 0.5).support).toBe(0);
  });

  it('is quick: under two seconds each', () => {
    for (const cls of CLASSES) expect(FLOURISH_MS[cls]).toBeLessThan(2000);
  });
});

describe('inspectMove', () => {
  it.each(CLASSES)('%s shows both flanks and settles back', (cls) => {
    const rolls = Array.from({ length: 101 }, (_, i) => inspectMove(cls, i / 100).roll);
    expect(Math.max(...rolls)).toBeGreaterThan(0.3);
    expect(Math.min(...rolls)).toBeLessThan(-0.3);
    expect(inspectMove(cls, 0).roll).toBeCloseTo(0, 5);
    expect(inspectMove(cls, 1).roll).toBeCloseTo(0, 5);
    expect(inspectMove(cls, 1).lift).toBeCloseTo(0, 5);
    expect(INSPECT_MS[cls]).toBeGreaterThan(3000);
  });

  it('rolls bigger weapons less', () => {
    const peak = (cls: WeaponClass) => Math.max(...Array.from({ length: 101 }, (_, i) => Math.abs(inspectMove(cls, i / 100).roll)));
    expect(peak('long')).toBeLessThan(peak('pistol'));
  });

  it('runs the free hand rear to front along a gun, not along a knife', () => {
    expect(inspectMove('compact', 0.67).along).toBeLessThan(0.1);
    expect(inspectMove('compact', 0.85).along).toBeGreaterThan(0.9);
    expect(inspectMove('compact', 0.75).stroke).toBeGreaterThan(0.9);
    expect(inspectMove('blade', 0.75).stroke).toBe(0);
    expect(inspectMove('compact', 0.5).stroke).toBe(0);
  });
});

describe('pivotPoint', () => {
  const bounds = { min: new THREE.Vector3(-0.02, -0.1, -0.05), max: new THREE.Vector3(0.02, 0.05, 0.25) };
  it('uses the grip, the trigger guard or the middle', () => {
    expect(pivotPoint('grip', bounds).length()).toBe(0);
    expect(pivotPoint('centre', bounds).z).toBeCloseTo(0.1, 5);
    const finger = pivotPoint('finger', bounds);
    expect(finger.z).toBeGreaterThan(-0.05);
    expect(finger.z).toBeLessThan(0.1);
    expect(pivotPoint('finger', null).length()).toBe(0);
  });
});
