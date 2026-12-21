import { describe, expect, it } from 'vitest';
import { inZone, sanitizeTriggerZone, TriggerZoneState, type ZonePlayer } from './trigger-zone';

const zone = (o: Record<string, unknown> = {}) =>
  sanitizeTriggerZone({ id: 'z', x: 0, y: 0, z: 0, width: 4, depth: 4, height: 3, effect: 'heal', amount: 5, intervalMs: 500, ...o })!;
const P = (x: number, o: Partial<ZonePlayer> = {}): ZonePlayer => ({ id: 'p1', role: 'team_a', x, y: 0, z: 0, alive: true, ...o });

describe('trigger zones', () => {
  it('sanitizes and clamps', () => {
    expect(sanitizeTriggerZone({ x: 'a', y: 0 })).toBeNull();
    const z = sanitizeTriggerZone({ x: 0, y: 0, effect: 'bogus', width: 9999, amount: -4 })!;
    expect(z.effect).toBe('heal');
    expect(z.width).toBe(200);
    expect(z.amount).toBe(0);
    expect(sanitizeTriggerZone({ x: 0, y: 0, effect: 'speed', amount: 99 })!.amount).toBe(3);
  });

  it('is a box', () => {
    const z = zone();
    expect(inZone(z, { x: 1.9, y: 1.9, z: 0 })).toBe(true);
    expect(inZone(z, { x: 2.1, y: 0, z: 0 })).toBe(false);
    expect(inZone(z, { x: 0, y: 0, z: 5 })).toBe(false);
  });

  it('heals on its interval, not every tick, and not outside or when dead', () => {
    const s = new TriggerZoneState();
    const z = [zone()];
    expect(s.step(z, [P(0)], 0)).toHaveLength(1);
    expect(s.step(z, [P(0)], 100)).toHaveLength(0);
    expect(s.step(z, [P(0)], 600)).toHaveLength(1);
    expect(s.step(z, [P(9)], 1300)).toHaveLength(0);
    expect(s.step(z, [P(0, { alive: false })], 2000)).toHaveLength(0);
  });

  it('a team zone ignores the other team', () => {
    const s = new TriggerZoneState();
    expect(s.step([zone({ team: 'team_b' })], [P(0)], 0)).toHaveLength(0);
    expect(s.step([zone({ team: 'team_a' })], [P(0)], 0)).toHaveLength(1);
  });

  it('a message fires once per entry and again after leaving', () => {
    const s = new TriggerZoneState();
    const z = [zone({ effect: 'message', text: 'hi' })];
    expect(s.step(z, [P(0)], 0)).toMatchObject([{ effect: 'message', text: 'hi' }]);
    expect(s.step(z, [P(0)], 1000)).toHaveLength(0);
    s.step(z, [P(9)], 2000);
    expect(s.step(z, [P(0)], 3000)).toHaveLength(1);
  });

  it('speed re-applies about twice a second while inside', () => {
    const s = new TriggerZoneState();
    const z = [zone({ effect: 'speed', amount: 2, durationMs: 3000 })];
    expect(s.step(z, [P(0)], 0)).toMatchObject([{ effect: 'speed', amount: 2, durationMs: 3000 }]);
    expect(s.step(z, [P(0)], 200)).toHaveLength(0);
    expect(s.step(z, [P(0)], 600)).toHaveLength(1);
  });
});
