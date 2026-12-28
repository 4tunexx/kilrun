import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FLOURISH_MS, INSPECT_MS, classifyWeapon, flourishPose, inspectMove, pivotPoint, type WeaponClass } from './weapon-moves';

const CLASSES: WeaponClass[] = ['blade', 'pistol', 'compact', 'long', 'sniper'];
const TAU = Math.PI * 2;

describe('classifyWeapon', () => {
  it('sorts by stance and size', () => {
    expect(classifyWeapon('melee', 0.4)).toBe('blade');
    expect(classifyWeapon('pistol', 0.2)).toBe('pistol');
    expect(classifyWeapon('rifle', 0.45)).toBe('compact');
    expect(classifyWeapon('rifle', 0.95)).toBe('long');
    expect(classifyWeapon('rifle', null)).toBe('long');
    // SMGs are held like a pistol but thrown like an SMG.
    expect(classifyWeapon('pistol', 0.69)).toBe('compact');
    expect(classifyWeapon('pistol', 0.42)).toBe('pistol');
    expect(classifyWeapon('rifle', 1.08)).toBe('sniper');
    expect(classifyWeapon('rifle', 0.98)).toBe('long');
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
      expect(Math.abs(Math.sin(f.yaw / 2))).toBeLessThan(1e-6);
      expect([f.free, f.open, f.carry, f.centre, f.push, Math.abs(f.side)].every((v) => v < 1e-6)).toBe(true);
      expect(f.support).toBeCloseTo(1, 5);
    }
  });

  it('spins the knife three times and the pistol round the finger', () => {
    expect(flourishPose('blade', 1).spin).toBeCloseTo(TAU * 3, 5);
    expect(flourishPose('pistol', 0.5).pivot).toBe('finger');
    // The pistol turns back on itself at the end.
    const peak = Math.max(...Array.from({ length: 51 }, (_, i) => flourishPose('pistol', i / 50).spin));
    expect(peak).toBeGreaterThan(TAU * 2.9);
    expect(flourishPose('pistol', 1).spin).toBeCloseTo(TAU * 2, 5);
  });

  const at = (cls: WeaponClass) => Array.from({ length: 101 }, (_, i) => flourishPose(cls, i / 100));
  const peakOf = (cls: WeaponClass, key: 'toss' | 'yaw' | 'side') => Math.max(...at(cls).map((f) => f[key]));

  it('throws knives, SMGs and rifles up, but never a pistol or a sniper', () => {
    for (const cls of ['blade', 'compact', 'long'] as const) expect(peakOf(cls, 'toss')).toBeGreaterThan(0.4);
    for (const cls of ['pistol', 'sniper'] as const) expect(peakOf(cls, 'toss')).toBeLessThan(0.06);
  });

  it('opens the hand only while the weapon is up', () => {
    for (const cls of ['blade', 'compact', 'long'] as const) {
      for (const f of at(cls)) if (f.toss === 0) expect(f.open).toBeLessThan(0.02);
    }
  });

  it('flips the rifle flat with both hands, spins the SMG end over end with one', () => {
    expect(peakOf('long', 'yaw')).toBeCloseTo(TAU, 5);
    expect(at('long').every((f) => f.support === 1)).toBe(true);
    expect(Math.abs(flourishPose('compact', 1).spin)).toBeCloseTo(TAU * 2, 5);
    expect(flourishPose('compact', 0.5).support).toBe(0);
    expect(flourishPose('pistol', 0.5).support).toBe(0);
  });

  it('swings the sniper out to the side, clear of the head', () => {
    expect(peakOf('sniper', 'side')).toBeGreaterThan(0.25);
  });

  it('is quick, and slower for a heavy sniper', () => {
    for (const cls of CLASSES) expect(FLOURISH_MS[cls]).toBeLessThan(2500);
    expect(FLOURISH_MS.sniper).toBeGreaterThan(FLOURISH_MS.long);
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
  it('uses the grip or the trigger guard', () => {
    expect(pivotPoint('grip', bounds).length()).toBe(0);
    const finger = pivotPoint('finger', bounds);
    expect(finger.z).toBeGreaterThan(-0.05);
    expect(finger.z).toBeLessThan(0.1);
    expect(pivotPoint('finger', null).length()).toBe(0);
  });
});
