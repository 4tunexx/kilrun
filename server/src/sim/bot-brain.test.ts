import { describe, expect, it } from 'vitest';
import { avoidHazards, newBotMemory, planBot, type BotSenses } from './bot-brain';
import { buildPadNavGraph, navCellKey } from './horde-nav';

const bot = { x: 0, y: 0, z: 0, team: 'a', health: 100, maxHealth: 100, range: 20, melee: false };
const foe = (x: number, y = 0) => ({ sessionId: 'e', x, y, z: 0, health: 100 });
const senses = (extra: Partial<BotSenses> = {}): BotSenses => ({
  enemies: [], canSee: () => true, noises: [], callout: null, objective: null, nav: null, ...extra,
});
const plan = (s: BotSenses, memory = newBotMemory(), now = 10_000, skill: 'normal' | 'elite' = 'normal') =>
  planBot(bot, s, memory, now, skill, () => 0.5);

describe('match bot', () => {
  it('reacts before it fires, faster at elite', () => {
    const memory = newBotMemory();
    expect(plan(senses({ enemies: [foe(8)] }), memory, 9000).shoot).toBe(false);
    expect(plan(senses({ enemies: [foe(8)] }), memory, 9001 + 1500).shoot).toBe(true);
    const sharp = newBotMemory();
    plan(senses({ enemies: [foe(8)] }), sharp, 9800, 'elite');
    expect(plan(senses({ enemies: [foe(8)] }), sharp, 9910, 'elite').shoot).toBe(true);
  });

  it('cannot see or shoot through a wall', () => {
    const p = plan(senses({ enemies: [foe(8)], canSee: () => false }));
    expect(p.shoot).toBe(false);
    expect(p.spotted).toBeNull();
  });

  it('walks toward an enemy it hears, but not a friend', () => {
    const noise = (team: string) => ({ x: 0, y: 12, z: 0, team, radius: 20, at: 9900 });
    expect(plan(senses({ noises: [noise('b')] })).moveY).toBeGreaterThan(0.9);
    expect(plan(senses({ noises: [noise('a')] })).moveY).toBe(0);
  });

  it('goes to where it last saw someone, then gives up', () => {
    const memory = newBotMemory();
    plan(senses({ enemies: [foe(30)] }), memory, 10_000);
    expect(plan(senses(), memory, 12_000).moveX).toBeGreaterThan(0.9);
    expect(plan(senses(), memory, 40_000).moveX).toBe(0);
  });

  it('paths round a trap', () => {
    const nav = buildPadNavGraph([{ x: 0, y: 0, z: 0, width: 12, depth: 12, height: 0.5 }]);
    const safe = avoidHazards(nav, [{ x: 2.4, y: 0, width: 1.5, depth: 1.5 }]);
    expect(nav.walkable.has(navCellKey(2.4, 0))).toBe(true);
    expect(safe.walkable.has(navCellKey(2.4, 0))).toBe(false);
    expect(safe.walkable.size).toBeGreaterThan(50);
  });
});
