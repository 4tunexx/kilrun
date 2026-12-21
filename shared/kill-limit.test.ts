import { describe, expect, it } from 'vitest';
import { killLeader, killLimitWinner, MAX_KILL_LIMIT, normalizeKillLimit } from './kill-limit';

describe('kill limit (team deathmatch)', () => {
  it('normalizes the setting', () => {
    expect(normalizeKillLimit(undefined)).toBe(0);
    expect(normalizeKillLimit(-4)).toBe(0);
    expect(normalizeKillLimit('abc')).toBe(0);
    expect(normalizeKillLimit(25.9)).toBe(25);
    expect(normalizeKillLimit(99999)).toBe(MAX_KILL_LIMIT);
  });
  it('is off at 0', () => {
    expect(killLimitWinner({ team_a: 99, team_b: 0 }, 0)).toBeNull();
  });
  it('picks the team that reaches the limit', () => {
    expect(killLimitWinner({ team_a: 24, team_b: 10 }, 25)).toBeNull();
    expect(killLimitWinner({ team_a: 25, team_b: 10 }, 25)).toBe('team_a');
    expect(killLimitWinner({ team_a: 3, team_b: 25 }, 25)).toBe('team_b');
    expect(killLimitWinner({ team_a: 26, team_b: 25 }, 25)).toBe('team_a');
  });
  it('names the leader on timeout, null on a tie', () => {
    expect(killLeader({ team_a: 5, team_b: 4 })).toBe('team_a');
    expect(killLeader({ team_a: 1, team_b: 4 })).toBe('team_b');
    expect(killLeader({ team_a: 3, team_b: 3 })).toBeNull();
  });
});
