import { describe, expect, it } from 'vitest';
import { MAX_LOG_EVENTS, MatchLogger, ReportLimiter } from './match-log.js';

describe('MatchLogger', () => {
  it('tallies kills, deaths and damage per player', () => {
    const l = new MatchLogger('r1', 'competitive', true);
    l.join('a', 'Alice', 'team_a');
    l.join('b', 'Bob', 'team_b');
    l.damage('a', 'b', 60);
    l.damage('a', 'b', 40);
    l.kill('a', 'b', 'ar');
    const p = l.finish({ matchId: 'm', winnerRole: 'team_a', cancelled: false })!;
    const a = p.players.find((x) => x.userId === 'a')!;
    const b = p.players.find((x) => x.userId === 'b')!;
    expect(a).toMatchObject({ username: 'Alice', kills: 1, deaths: 0, damageDealt: 100 });
    expect(b).toMatchObject({ kills: 0, deaths: 1, damageTaken: 100 });
    expect(p.events.map((e) => e.kind)).toEqual(['join', 'join', 'kill']);
  });
  it('ignores self damage credit and suicides count as deaths only', () => {
    const l = new MatchLogger('r', 'competitive', false);
    l.damage('a', 'a', 50);
    l.kill(undefined, 'a');
    const p = l.finish({ matchId: 'm', winnerRole: '', cancelled: true })!;
    expect(p.players[0]).toMatchObject({ kills: 0, deaths: 1, damageDealt: 0 });
  });
  it('caps events and only finishes once', () => {
    const l = new MatchLogger('r', 'competitive', false);
    for (let i = 0; i < MAX_LOG_EVENTS + 10; i++) l.kill('a', 'b');
    const p = l.finish({ matchId: 'm', winnerRole: '', cancelled: false })!;
    expect(p.events).toHaveLength(MAX_LOG_EVENTS);
    expect(p.truncated).toBe(true);
    expect(p.players.find((x) => x.userId === 'a')!.kills).toBe(MAX_LOG_EVENTS + 10);
    expect(l.finish({ matchId: 'm', winnerRole: '', cancelled: false })).toBeNull();
  });
});

describe('ReportLimiter', () => {
  it('blocks a second report inside the cooldown', () => {
    const r = new ReportLimiter(1000);
    expect(r.allow('u', 0)).toBe(true);
    expect(r.allow('u', 500)).toBe(false);
    expect(r.allow('u', 1500)).toBe(true);
    expect(r.allow('v', 500)).toBe(true);
  });
});
