import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyArmTurn, solveArmTurn, withoutArmTurn, type Turn } from './arm-offsets';

const q = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const apart = (a: THREE.Quaternion, b: THREE.Quaternion) => THREE.MathUtils.radToDeg(a.angleTo(b));

describe('arm offsets', () => {
  const animated = q(0.4, -0.7, 1.1);
  const parent = q(-1.2, 0.3, 0.5);

  it.each<[Turn, number]>([
    [[20, 0, 0], -1],
    [[0, 35, 0], 1],
    [[0, 0, -40], -1],
    [[45, -30, 25], 1],
    [[-70, 40, -55], -1],
  ])('finds offsets that give the dragged rotation (%j)', (turn, outward) => {
    const wanted = applyArmTurn(animated, parent, turn, outward);
    const found = solveArmTurn(wanted, animated, parent, outward);
    expect(apart(applyArmTurn(animated, parent, found, outward), wanted)).toBeLessThan(0.5);
  });

  it('can take the offsets back off', () => {
    const final = applyArmTurn(animated, parent, [30, -20, 15], 1);
    expect(apart(withoutArmTurn(final, parent, [30, -20, 15], 1), animated)).toBeLessThan(0.01);
  });
});
