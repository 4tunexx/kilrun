import { describe, expect, it } from 'vitest';
import { astarPadPath, buildPadNavGraph, navCellKey, nextNavWaypoint } from '../server/src/sim/horde-nav';
import { buildMonster, isBossWave, pickMixedKind, planWave, previewWaves } from './horde-waves';

const points = [{ monsterType: 'basic' as const, countPerWave: 2 }];
const plan = (wave: number, players = 4, over: object = {}) =>
  planWave({ wave, maxWaves: 8, points, difficultyScale: 1, waveMult: 1, players, ...over });
const build = (over: object) =>
  buildMonster({
    point: { monsterType: 'basic' },
    wave: 1,
    difficultyScale: 1,
    waveMult: 1,
    players: 4,
    random: () => 0.5,
    ...over,
  });

describe('waves', () => {
  it('grow with the wave and the squad', () => {
    expect(plan(6)[0]!.count).toBeGreaterThan(plan(1)[0]!.count);
    expect(plan(6, 4)[0]!.count).toBeGreaterThan(plan(6, 1)[0]!.count);
  });

  it('make every enemy, and bosses most of all, harder for a bigger squad', () => {
    const solo = build({ players: 1 });
    const four = build({ players: 4 });
    expect(four.hp).toBeGreaterThan(solo.hp);
    expect(four.damage).toBeGreaterThan(solo.damage);
    const boss = (players: number) => build({ players, point: { monsterType: 'boss' } }).hp;
    expect(boss(4) / boss(1)).toBeGreaterThan(four.hp / solo.hp);
    expect(boss(2)).toBeGreaterThan(boss(1));
  });

  it('hold the boss and its escort back until the ordinary wave is dead', () => {
    const wave = plan(5);
    const first = wave.filter((g) => !g.afterClear);
    const later = wave.filter((g) => g.afterClear);
    expect(first.length).toBeGreaterThan(0);
    expect(first.some((g) => g.kind === 'boss')).toBe(false);
    expect(later.some((g) => g.kind === 'boss')).toBe(true);
    const total = (groups: typeof wave) => groups.reduce((n, g) => n + g.count, 0);
    expect(total(later.filter((g) => g.kind !== 'boss'))).toBeLessThan(total(first));
    expect(plan(4).some((g) => g.afterClear)).toBe(false);
  });

  it('send a boss every fifth wave and on the last', () => {
    expect(plan(4).some((g) => g.kind === 'boss')).toBe(false);
    expect(plan(5).filter((g) => g.kind === 'boss')).toHaveLength(1);
    expect(plan(8).some((g) => g.kind === 'boss')).toBe(true);
    expect(plan(5, 4, { bossEvery: 0 }).some((g) => g.kind === 'boss')).toBe(false);
    expect(isBossWave(10, 999)).toBe(true);
  });

  it('keep runners and brutes for later waves', () => {
    expect(pickMixedKind(1, 0)).toBe('basic');
    expect(pickMixedKind(2, 0)).toBe('fast');
    expect(pickMixedKind(6, 0)).toBe('brute');
  });

  it('preview every wave', () => {
    const rows = previewWaves({ points, startingWave: 1, maxWaves: 6, difficultyScale: 1, players: 4 });
    expect(rows.map((r) => r.wave)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows[5]!.totalHp).toBeGreaterThan(rows[0]!.totalHp);
  });
});

describe('enemy builds', () => {
  it('sizes by kind, level and wave', () => {
    const grunt = build({});
    expect(build({ point: { monsterType: 'fast' } }).height).toBeLessThan(grunt.height);
    expect(build({ point: { monsterType: 'boss' } }).height).toBeGreaterThan(grunt.height * 1.5);
    expect(build({ point: { monsterType: 'basic', level: 5 } }).height).toBeGreaterThan(grunt.height);
    expect(build({ wave: 8 }).height).toBeGreaterThan(grunt.height);
    expect(build({ wave: 8 }).hp).toBeGreaterThan(grunt.hp);
  });

  it('honours what the mapper typed', () => {
    const m = build({ point: { monsterType: 'basic', size: 2, speed: 7, radius: 0.9 } });
    expect(m.height).toBeCloseTo(3.5);
    expect(m.speed).toBe(7);
    expect(m.radius).toBe(0.9);
  });

  it('does not give the automatic boss a grunt spawner’s overrides', () => {
    const boss = build({ point: { monsterType: 'basic', hp: 5, size: 0.5 }, kind: 'boss', wave: 5 });
    expect(boss.kind).toBe('boss');
    expect(boss.hp).toBeGreaterThan(300);
    expect(boss.size).toBeGreaterThan(1.5);
  });
});

describe('enemy navigation', () => {
  const floor = { x: 0, y: 0, z: 0, width: 24, depth: 24, height: 0.25 };
  const wall = { x: 4.8, y: 0, z: 3, width: 0.4, depth: 8, height: 3 };

  it('walks around a wall instead of over it', () => {
    const nav = buildPadNavGraph([floor, wall]);
    expect(nav.blocked.has(navCellKey(4.8, 0))).toBe(true);
    const path = astarPadPath(nav.walkable, { x: 9.6, y: 0 }, { x: 0, y: 0 });
    expect(path.length).toBeGreaterThan(8);
    expect(path.every((p) => !nav.blocked.has(navCellKey(p.x, p.y)))).toBe(true);
  });

  it('ignores an opened door', () => {
    expect(buildPadNavGraph([floor, { ...wall, open: true }]).blocked.size).toBe(0);
  });

  it('never steers back to a point already passed', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 1.2, y: 0 },
      { x: 2.4, y: 0 },
    ];
    expect(nextNavWaypoint(path, 1.0, 0)!.x).toBeCloseTo(2.4);
  });
});
