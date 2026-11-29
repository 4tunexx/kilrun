import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { findBone } from './skin-attachments';
import {
  DEFAULT_WEAPON_DEF,
  GUN_HOLD_ROTATION,
  LEGACY_DEFAULT_HOLD_POSITION,
  resolveWeaponHoldPose,
  weaponDefAttachment,
  weaponIsGunOriented,
} from './map-document';
import { weaponModelUnitScale, WEAPON_PACK_UNIT_SCALE, CATALOG_GLB_WEAPON_SCALE } from '@shared/weapon-pack';

function rig(names: string[]) {
  const root = new THREE.Group();
  for (const n of names) {
    const b = new THREE.Bone();
    b.name = n;
    root.add(b);
  }
  return root;
}

// Bone names exactly as three's FBXLoader exposes the Characters_7 pack rig.
const PACK_RIG = [
  'root', 'DEF-spine', 'DEF-spine003', 'DEF-spine004', 'DEF-spine006',
  'DEF-handL', 'DEF-handR', 'DEF-f_ring01R', 'DEF-footL', 'DEF-footR',
];

describe('findBone on the default pack rig', () => {
  it('finds the right hand for the weapon slot (dot stripped by FBXLoader)', () => {
    expect(findBone(rig(PACK_RIG), ['hand_r', 'righthand', 'hand.r'])?.name).toBe('DEF-handR');
  });

  it('maps head/hat hints to Rigify spine.006', () => {
    expect(findBone(rig(PACK_RIG), ['head', 'hat', 'skull'])?.name).toBe('DEF-spine006');
  });

  it('does not grab Mixamo finger bones for hand_r', () => {
    const mixamo = rig(['mixamorigRightHand', 'mixamorigRightHandRing1', 'mixamorigLeftHandRing1']);
    expect(findBone(mixamo, ['hand_r', 'righthand'])?.name).toBe('mixamorigRightHand');
  });

  it('ignores attachment holders', () => {
    const r = rig(['skin_weapon', 'DEF-handR']);
    expect(findBone(r, ['weapon', 'hand_r'])?.name).toBe('DEF-handR');
  });
});

describe('weapon hold pose resolution', () => {
  it('returns null when the map has no Weapon Editor def (grip on hand bone)', () => {
    expect(resolveWeaponHoldPose(undefined, true)).toBeNull();
  });

  it('moves the old left-side default onto the right hand and points guns forward', () => {
    const pose = resolveWeaponHoldPose(
      { ...DEFAULT_WEAPON_DEF, holdPosition: LEGACY_DEFAULT_HOLD_POSITION, holdRotation: [0, 0, -25] },
      true
    )!;
    expect(pose.holdPosition).toEqual(DEFAULT_WEAPON_DEF.holdPosition);
    expect(pose.holdRotation).toEqual(GUN_HOLD_ROTATION);
    expect(pose.holdPosition[0]).toBeLessThan(0); // right side of a +Z-facing body
  });

  it('keeps hand-tuned poses untouched', () => {
    const pose = resolveWeaponHoldPose(
      { ...DEFAULT_WEAPON_DEF, holdPosition: [-0.2, 0.9, 0.3], holdRotation: [10, -80, 5] },
      true
    )!;
    expect(pose.holdPosition).toEqual([-0.2, 0.9, 0.3]);
    expect(pose.holdRotation).toEqual([10, -80, 5]);
  });

  it('treats guns and every pack model as barrel-along-X', () => {
    expect(weaponIsGunOriented('hitscan', '/game/weapons/pistol_001.glb')).toBe(true);
    expect(weaponIsGunOriented('melee', '/game/weapons/Weapons/Bayonet/Bayonet.fbx')).toBe(true);
    expect(weaponIsGunOriented('melee', '/game/weapons/axe_001.glb')).toBe(false);
  });
});

describe('weapon sizing', () => {
  it('scales pack FBX and catalog GLBs, leaves custom uploads alone', () => {
    expect(weaponModelUnitScale('/game/weapons/Weapons/Pistol/Pistol_1.fbx')).toBe(WEAPON_PACK_UNIT_SCALE);
    expect(weaponModelUnitScale('https://x.test/game/weapons/rifle_001.glb?v=2')).toBe(CATALOG_GLB_WEAPON_SCALE);
    expect(weaponModelUnitScale('/uploads/my-gun.glb')).toBe(1);
    expect(weaponModelUnitScale(undefined)).toBe(1);
  });
});

describe('weaponDefAttachment (Play Test uses Weapon Editor weapon)', () => {
  it('builds a hand weapon with combat stats from a catalog pick', () => {
    const att = weaponDefAttachment({
      ...DEFAULT_WEAPON_DEF,
      model: 'pack_ar_4',
      kind: 'hitscan',
      damage: 18,
      fireMode: 'auto',
    })!;
    expect(att.slot).toBe('weapon');
    expect(att.customModelUrl).toContain('/game/weapons/Weapons/Assault%20Rifle/');
    expect(att.weapon?.kind).toBe('hitscan');
    expect(att.weapon?.damage).toBe(18);
    expect(att.weapon?.fireMode).toBe('auto');
  });

  it('returns null with no model at all', () => {
    expect(weaponDefAttachment({ ...DEFAULT_WEAPON_DEF, model: undefined, customModelUrl: undefined })).toBeNull();
  });
});
