/** Which animation slot drives the arms for a held weapon in each situation. */
import type { PlayerAnimSlot } from '../map-document';
import type { WeaponStance } from '@shared/weapon-stance';

export type WeaponMoment = 'idle' | 'walk' | 'run' | 'sprint' | 'back' | 'crouch' | 'slide' | 'jump' | 'aim' | 'reload' | 'attack';

export function weaponPoseSlot(stance: WeaponStance, moment: WeaponMoment): PlayerAnimSlot {
  const moving = moment === 'walk' || moment === 'run' || moment === 'sprint' || moment === 'back';
  if (stance === 'unarmed') return moment === 'aim' ? 'aim' : 'idle';
  if (stance === 'melee') return moment === 'attack' ? 'melee_attack' : 'melee_idle';
  if (moment === 'aim') return `${stance}_aim`;
  if (moment === 'reload') return stance === 'rifle' ? 'rifle_reload' : 'reload';
  // On foot the arms follow the move take, even while sprinting.
  return moving ? `${stance}_walk` : `${stance}_idle`;
}

/** The takes worth opening for a weapon, with the names shown on the buttons. */
export function weaponPoseChoices(stance: WeaponStance): [PlayerAnimSlot, string][] {
  const moments: [WeaponMoment, string][] =
    stance === 'melee'
      ? [['idle', 'Holding'], ['attack', 'Attack']]
      : stance === 'unarmed'
        ? [['idle', 'Standing'], ['aim', 'Aiming']]
        : [['idle', 'Standing'], ['walk', 'Moving'], ['aim', 'Aiming (zoom)'], ['reload', 'Reload']];
  return moments.map(([moment, label]) => [weaponPoseSlot(stance, moment), label]);
}
