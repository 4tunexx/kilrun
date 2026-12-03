import { describe, expect, it } from 'vitest';
import { PLAYER_ANIM_SLOTS } from '../map-document';
import { weaponPoseChoices, weaponPoseSlot } from './weapon-poses';

describe('weapon poses', () => {
  it('opens the take the game really plays for the arms', () => {
    expect(weaponPoseSlot('rifle', 'aim')).toBe('rifle_aim');
    expect(weaponPoseSlot('pistol', 'aim')).toBe('pistol_aim');
    expect(weaponPoseSlot('rifle', 'sprint')).toBe('rifle_walk');
    expect(weaponPoseSlot('rifle', 'crouch')).toBe('rifle_idle');
    expect(weaponPoseSlot('rifle', 'reload')).toBe('rifle_reload');
    expect(weaponPoseSlot('pistol', 'reload')).toBe('reload');
    expect(weaponPoseSlot('melee', 'aim')).toBe('melee_idle');
    expect(weaponPoseSlot('melee', 'attack')).toBe('melee_attack');
    expect(weaponPoseSlot('unarmed', 'walk')).toBe('idle');
  });

  it('only offers slots the editor knows', () => {
    const known = new Set(PLAYER_ANIM_SLOTS.map((s) => s.id));
    for (const stance of ['unarmed', 'pistol', 'rifle', 'melee'] as const) {
      for (const [slot] of weaponPoseChoices(stance)) expect(known.has(slot)).toBe(true);
    }
  });
});
