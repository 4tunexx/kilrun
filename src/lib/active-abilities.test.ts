import { describe, expect, it } from 'vitest';
import {
  activateAbility,
  canActivateAbility,
  consumeSlamImpact,
  defaultAbilityHostState,
  isSlamActive,
  type AbilityHost,
} from '@shared/active-abilities';
import { shockwaveDamageAt } from '@shared/power-definitions';
import type { CorePad } from '@shared/sim-core';

function host(overrides: Partial<AbilityHost> = {}): AbilityHost {
  return {
    isAlive: true,
    hasFinished: false,
    energy: 100,
    x: 0,
    y: 0,
    z: 0,
    vz: 0,
    aimAngle: 0, // aiming down +X
    isInvisible: false,
    ability: defaultAbilityHostState(),
    ...overrides,
  };
}

// A tall wall spanning y=[-5,5], centered at x=4 with a 1m thickness — sits
// squarely between the host (x=0) and where an unobstructed hook pull
// (rangeBaseMeters=8 at level 1) would land (x=8).
function wallAt(x: number): CorePad {
  return { x, y: 0, z: 1, width: 1, depth: 10, height: 3 };
}

describe('canActivateAbility', () => {
  it('denies cooldown, energy, and unlearned the same way activateAbility does', () => {
    expect(canActivateAbility(host({ energy: 0 }), 'fly', 1000, { fly: 1 }).reason).toBe('energy');
    expect(
      canActivateAbility(
        host({ ability: { ...host().ability, flyCooldownEndsAt: 5000 } }),
        'fly',
        1000,
        { fly: 1 }
      ).reason
    ).toBe('cooldown');
    expect(canActivateAbility(host(), 'fly', 1000, { fly: 0 }).reason).toBe('unlearned');
    expect(canActivateAbility(host(), 'fly', 1000, { fly: 1 }).ok).toBe(true);
  });

  it('skips the unlearned check when levels are omitted', () => {
    expect(canActivateAbility(host(), 'fly', 1000, null).ok).toBe(true);
  });
});

describe('Hook / backflip teleport wall-clip guard', () => {
  it('stops the hook pull at a wall instead of teleporting through it', () => {
    const h = host();
    const activated = activateAbility(h, 'hook', 1000, { hook: 1 }, [wallAt(4)]);
    expect(activated).toBe(true);
    // Must land before the wall's near face (x=3.5), never past x=4.
    expect(h.x).toBeLessThan(3.5);
    expect(h.x).toBeGreaterThan(0);
  });

  it('pulls the full distance when nothing is in the way', () => {
    const h = host();
    const activated = activateAbility(h, 'hook', 1000, { hook: 1 }, []);
    expect(activated).toBe(true);
    // rangeBaseMeters (8) + rangePerLevelMeters (1.5) at level 1, unobstructed.
    expect(h.x).toBeCloseTo(9.5, 0);
  });

  it('still activates (fails closed to "no movement", not "ability denied") when no pads are supplied', () => {
    const h = host();
    const activated = activateAbility(h, 'hook', 1000, { hook: 1 });
    expect(activated).toBe(true);
    expect(h.x).toBeGreaterThan(0);
  });
});

describe('Shockwave Slam (jump attack)', () => {
  const levels = { slam: 3 };

  it('launches the player and arms the slam, with energy and cooldown spent', () => {
    const h = host({ isGrounded: true });
    expect(activateAbility(h, 'slam', 1000, levels)).toBe(true);
    expect(h.vz).toBeGreaterThanOrEqual(11);
    expect(h.isGrounded).toBe(false);
    expect(h.ability.slamEndsAt).toBeGreaterThan(1000);
    expect(h.ability.slamCooldownEndsAt).toBeGreaterThan(1000);
    expect(h.energy).toBeLessThan(100);
    // not on cooldown twice
    expect(activateAbility(h, 'slam', 1100, levels)).toBe(false);
  });

  it('does nothing until the player touches down, then fires one shockwave', () => {
    const h = host({ isGrounded: true });
    activateAbility(h, 'slam', 1000, levels);
    // still going up
    expect(consumeSlamImpact(h, 1100, levels)).toBeNull();
    // in the air, falling
    h.vz = -6;
    h.isGrounded = false;
    expect(consumeSlamImpact(h, 1700, levels)).toBeNull();
    // landing
    h.vz = 0;
    h.isGrounded = true;
    h.x = 3;
    h.y = -2;
    const impact = consumeSlamImpact(h, 2100, levels);
    expect(impact).not.toBeNull();
    expect(impact!.x).toBe(3);
    expect(impact!.y).toBe(-2);
    expect(impact!.radius).toBeGreaterThan(4);
    expect(impact!.damage).toBeGreaterThan(30);
    expect(h.ability.slamImpactAt).toBe(2100);
    expect(isSlamActive(h, 2200)).toBe(true);
    expect(isSlamActive(h, 4000)).toBe(false);
    // and only one
    expect(consumeSlamImpact(h, 2150, levels)).toBeNull();
  });

  it('a touchdown on the same tick as the launch is not an impact', () => {
    const h = host({ isGrounded: true });
    activateAbility(h, 'slam', 1000, levels);
    h.vz = 0;
    h.isGrounded = true;
    expect(consumeSlamImpact(h, 1033, levels)).toBeNull();
  });

  it('cannot be used without learning it', () => {
    expect(canActivateAbility(host(), 'slam', 1000, { slam: 0 }).ok).toBe(false);
  });
});

describe('shockwaveDamageAt', () => {
  it('hurts the close more than the far, and nobody outside the radius', () => {
    const near = shockwaveDamageAt(0.5, 6, 60, 0.3);
    const mid = shockwaveDamageAt(3, 6, 60, 0.3);
    const rim = shockwaveDamageAt(5.9, 6, 60, 0.3);
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(rim);
    expect(rim).toBeGreaterThanOrEqual(Math.round(60 * 0.3) - 1);
    expect(shockwaveDamageAt(6.1, 6, 60, 0.3)).toBe(0);
    expect(shockwaveDamageAt(0, 6, 60, 0.3)).toBe(60);
  });
});
