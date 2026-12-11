/**
 * Power-up physics run through the shared sim, the same path the server,
 * client prediction and Play Test all take (applyPowerupPhys -> stepSim).
 */
import { describe, expect, it } from 'vitest';
import { applyPowerupPhys, computeMods } from '@shared/powerups';
import { TICK_DT_MS, MAX_ENERGY } from '@shared/sim-constants';
import { createSimScratch, stepPlatformer, type SimBody, type SimInput, type SimPad } from './platformer-sim';

const DT = TICK_DT_MS / 1000;
const BOUNDS = { minX: -200, maxX: 200, minY: -200, maxY: 200 };
const FLOOR: SimPad = { x: 0, y: 0, z: 0, width: 400, depth: 400, height: 0.25, topOnly: true, kind: 'solid' };
const idle: SimInput = { moveX: 0, moveY: 0, jumpPressed: false, sprint: false, crouch: false };

function run(slugs: string[], ticks: number, input: (tick: number) => Partial<SimInput>) {
  const mods = computeMods(slugs.map((slug) => ({ slug, expiresAt: Infinity })), 0);
  const body: SimBody = { x: 0, y: 0, z: 0, vz: 0, isGrounded: true, energy: MAX_ENERGY };
  const scratch = createSimScratch();
  let peak = 0;
  for (let t = 0; t < ticks; t += 1) {
    stepPlatformer(body, { ...idle, ...input(t) }, DT, [FLOOR], scratch, BOUNDS, {
      ...(applyPowerupPhys({ nowMs: 1_000 + t * TICK_DT_MS }, mods) ?? {}),
    });
    peak = Math.max(peak, body.z);
  }
  return { body, scratch, peak };
}

describe('power-ups in the shared sim', () => {
  it('speed boost runs further in the same time', () => {
    const base = run([], 60, () => ({ moveX: 1 }));
    const fast = run(['speed_boost'], 60, () => ({ moveX: 1 }));
    expect(fast.body.x).toBeGreaterThan(base.body.x * 1.2);
  });

  it('jump boost and low gravity jump higher', () => {
    const jump = (t: number) => ({ jumpPressed: t < 20 });
    const base = run([], 90, jump).peak;
    expect(run(['jump_boost'], 90, jump).peak).toBeGreaterThan(base * 1.2);
    expect(run(['low_gravity'], 90, jump).peak).toBeGreaterThan(base * 1.5);
  });

  it('air hop adds a third jump per trip', () => {
    // Tap jump three times in the air.
    const taps = (t: number) => ({ jumpPressed: [2, 14, 26].includes(t) || [3, 15, 27].includes(t) });
    const withHop = run(['air_hop'], 40, taps).scratch.bonusJumpsUsed;
    const without = run([], 40, taps).scratch.bonusJumpsUsed;
    expect(without).toBe(0);
    expect(withHop).toBe(1);
  });

  it('endurance keeps the energy bar full while sprinting', () => {
    const drained = run([], 120, () => ({ moveX: 1, sprint: true })).body.energy;
    const free = run(['endurance'], 120, () => ({ moveX: 1, sprint: true })).body.energy;
    expect(drained).toBeLessThan(MAX_ENERGY);
    expect(free).toBe(MAX_ENERGY);
  });

  it('feather fall removes fall damage', () => {
    const fall = (slugs: string[]) => {
      const mods = computeMods(slugs.map((slug) => ({ slug, expiresAt: Infinity })), 0);
      const body: SimBody = { x: 0, y: 0, z: 25, vz: 0, isGrounded: false, energy: MAX_ENERGY };
      const scratch = createSimScratch();
      let damage = 0;
      for (let t = 0; t < 200; t += 1) {
        stepPlatformer(body, idle, DT, [FLOOR], scratch, BOUNDS, applyPowerupPhys({ nowMs: 1_000 + t * TICK_DT_MS }, mods));
        damage += scratch.fallDamageThisTick;
      }
      return damage;
    };
    expect(fall([])).toBeGreaterThan(0);
    expect(fall(['feather_fall'])).toBe(0);
  });
});
