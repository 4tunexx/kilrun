import { describe, expect, it } from 'vitest';
import { isEmote, rankMatch, type MvpInput } from './mvp';

const p = (id: string, over: Partial<MvpInput> = {}): MvpInput => ({
  id, name: id, role: 'team_a', kills: 0, deaths: 0, score: 0, damage: 0, distance: 0, survivedMs: 0, alive: true, finished: false, ...over,
});

describe('rankMatch', () => {
  it('puts the best fighter in front', () => {
    const rows = rankMatch([p('a', { kills: 2 }), p('b', { kills: 9, damage: 800 }), p('c', { kills: 4 })], 'competitive', 'team_a');
    expect(rows.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(rows[0]!.award).toBe('MVP');
  });
  it('lets a carry on the losing side take it', () => {
    expect(rankMatch([p('win', { kills: 1 }), p('carry', { kills: 12, role: 'team_b' })], 'competitive', 'team_a')[0]!.id).toBe('carry');
  });
  it('honours finishing the course in deathrun', () => {
    expect(rankMatch([p('slow', { distance: 90 }), p('done', { distance: 90, finished: true })], 'deathrun', 'runner')[0]!.id).toBe('done');
  });
  it('gives each award once and never an empty one', () => {
    const rows = rankMatch([p('a', { kills: 5, damage: 10 }), p('b', { damage: 400 }), p('c')], 'horde', 'survivor');
    const awards = rows.map((r) => r.award).filter(Boolean);
    expect(new Set(awards).size).toBe(awards.length);
    expect(rankMatch([], 'horde', '')).toEqual([]);
  });
  it('survives broken numbers', () => {
    expect(rankMatch([p('a', { kills: NaN, damage: Infinity })], 'horde', '')[0]!.points).toBeTypeOf('number');
  });
});

it('only knows the emotes on the bar', () => {
  expect(isEmote('🔥')).toBe(true);
  expect(isEmote('<script>')).toBe(false);
});
