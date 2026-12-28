import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanSkinFinish, DEFAULT_SKIN_FINISH, FINISH_LIGHT, FINISH_SURFACE, markPlayerSkin, setSkinFinish } from './skin-finish';

afterEach(() => setSkinFinish(null));

describe('skin finish', () => {
  it('leaves skins alone until an admin picks one', () => {
    setSkinFinish(undefined);
    expect(FINISH_SURFACE[2]).toBe(0);
    expect([...FINISH_LIGHT]).toEqual([1, 0, 0, 0]);
  });

  it('strength moves skins part of the way', () => {
    setSkinFinish({ finish: 'silk', strength: 0.5 });
    expect(FINISH_SURFACE[2]).toBe(0.5);
    expect(FINISH_LIGHT[1]).toBeCloseTo(0.5);
    setSkinFinish({ finish: 'matte', strength: 1 });
    expect(FINISH_LIGHT[0]).toBe(0);
  });

  it('repairs damaged settings', () => {
    expect(cleanSkinFinish({ finish: 'gold', strength: 9, shine: 'x', edge: -1 })).toEqual({ ...DEFAULT_SKIN_FINISH, strength: 1, edge: 0 });
    expect(cleanSkinFinish('nope')).toEqual(DEFAULT_SKIN_FINISH);
  });

  it('marks body and clothes, not the weapon', () => {
    const make = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const root = new THREE.Group();
    const body = make();
    const holder = new THREE.Group();
    holder.userData.isWeaponSkin = true;
    const gun = make();
    root.add(body, holder.add(gun));
    markPlayerSkin(root);
    expect(body.material.defines).toHaveProperty('CEL_SKIN');
    expect(gun.material.defines).not.toHaveProperty('CEL_SKIN');
  });
});
