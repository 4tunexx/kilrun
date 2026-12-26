import { describe, expect, it } from 'vitest';
import { shiftStartingCredits } from './credits';
import { applySanitizedWeaponToPlayer, rememberWeapon, restoreWeapon, sanitizeWeaponCombat } from '../sim/loadout';

describe('shop credits and guns', () => {
  it('does not refund a purchase when the same settings load again', () => {
    const player = { credits: 200 };
    shiftStartingCredits([player], 500, 500);
    expect(player.credits).toBe(200);
    shiftStartingCredits([player], 500, 800);
    expect(player.credits).toBe(500);
  });

  it('takes a bought gun back after the match', () => {
    const player = { weaponId: '', weaponModelUrl: '' } as never as Parameters<typeof applySanitizedWeaponToPlayer>[0];
    const gun = (magSize: number) => sanitizeWeaponCombat({ kind: 'hitscan', damage: 20, range: 10, cooldownMs: 200, coneRadians: 0.1, magSize, reserveAmmo: 48 });
    applySanitizedWeaponToPlayer(player, gun(12), { weaponId: 'pistol' });
    rememberWeapon(player);
    applySanitizedWeaponToPlayer(player, gun(30), { weaponId: 'smg' });
    player.ammoInMag = 0;
    restoreWeapon(player);
    expect([player.weaponId, player.weaponMagSize, player.ammoInMag, player.reserveAmmo]).toEqual(['pistol', 12, 12, 48]);
  });
});
