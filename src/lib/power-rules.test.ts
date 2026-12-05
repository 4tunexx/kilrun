import { describe, expect, it } from 'vitest';
import { powerBlockReason, powersEnabled } from '@shared/power-rules';

// The server's schema classes need its own compiler settings, so they are
// loaded at run time only and the web type-check doesn't follow them.
const server = (path: string) => import(/* @vite-ignore */ `../../server/src/${path}`);
const load = async () => {
  const { PlayerState } = await server('schema/RoomState');
  return { PlayerState, ...(await server('sim/power-ups')) };
};

describe('power rules', () => {
  it('switches powers off in Ranked only', () => {
    expect(powersEnabled('competitive_ranked')).toBe(false);
    expect(powersEnabled('competitive')).toBe(true);
    expect(powerBlockReason('speed', { ranked: true })).toBeTruthy();
    expect(powerBlockReason('speed', {})).toBeNull();
  });

  it('keeps flying off a course unless the mapper allows it', () => {
    expect(powerBlockReason('fly', { course: { allowFly: false } })).toBeTruthy();
    expect(powerBlockReason('fly', { course: { allowFly: true } })).toBeNull();
    expect(powerBlockReason('hook', { course: { allowFly: false } })).toBeNull();
  });
});

describe('shop power-ups', () => {
  it('boosts speed and jump for a while, without stacking', async () => {
    const { PlayerState, applyPowerUp, tickPowerUps, SPEED_BOOST, JUMP_BOOST } = await load();
    const p = new PlayerState();
    expect(applyPowerUp(p, 'speed', 0)).toBe(true);
    applyPowerUp(p, 'speed', 100);
    applyPowerUp(p, 'super_jump', 100);
    expect(p.ability.speedMult).toBeCloseTo(SPEED_BOOST.factor);
    expect(p.ability.jumpMult).toBeCloseTo(JUMP_BOOST.factor);
    tickPowerUps(p, 100 + SPEED_BOOST.ms);
    expect(p.ability.speedMult).toBe(1);
    expect(p.ability.jumpMult).toBe(1);
  });

  it('says no to an effect it does not know', async () => {
    const { PlayerState, applyPowerUp } = await load();
    expect(applyPowerUp(new PlayerState(), 'nonsense', 0)).toBe(false);
  });
});
