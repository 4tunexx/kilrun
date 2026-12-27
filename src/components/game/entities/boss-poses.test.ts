import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyBossPose, BOSS_POSES } from './boss-poses';

/** Two arms hanging straight out to the sides. */
function rig() {
  const body = new THREE.Group();
  for (const [letter, side] of [['L', 1], ['R', -1]] as const) {
    const bone = (name: string, x: number) => {
      const b = new THREE.Bone();
      b.name = `DEF-${name}.${letter}`;
      b.position.x = x;
      return b;
    };
    const upper = bone('upper_arm', 0.3 * side);
    const lower = bone('forearm', 0.4 * side);
    const hand = bone('hand', 0.4 * side);
    body.add(upper.add(lower.add(hand)));
  }
  return body;
}

const at = (body: THREE.Object3D, name: string) =>
  body.worldToLocal(body.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()));

describe('boss poses', () => {
  it('crosses the forearms in front of a turned body', () => {
    const body = rig();
    body.rotation.y = 1.1;
    applyBossPose(body, BOSS_POSES[0]!, 1);
    body.updateWorldMatrix(true, true);
    expect(at(body, 'DEF-hand.L').x).toBeLessThan(at(body, 'DEF-forearm.L').x);
    expect(at(body, 'DEF-hand.R').x).toBeGreaterThan(at(body, 'DEF-forearm.R').x);
    expect(at(body, 'DEF-hand.L').z).toBeGreaterThan(0.2);
  });

  it('raises the fist in the raised-fist pose', () => {
    const body = rig();
    applyBossPose(body, BOSS_POSES.find((p) => p.name === 'fist raised')!, 1);
    body.updateWorldMatrix(true, true);
    expect(at(body, 'DEF-hand.R').y).toBeGreaterThan(0.6);
    expect(at(body, 'DEF-hand.L').y).toBeLessThan(-0.6);
  });
});
