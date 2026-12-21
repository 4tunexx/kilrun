import { describe, expect, it } from 'vitest';
import { buildCtfState, ctfWinner, sanitizeCtfFlag, stepCtf, type CtfPlayer } from './ctf';

const mk = () => buildCtfState([
  { id: 'fa', team: 'team_a', x: 0, y: 0, z: 0 },
  { id: 'fb', team: 'team_b', x: 100, y: 0, z: 0 },
])!;
const P = (id: string, team: string, x: number, y = 0, alive = true): CtfPlayer => ({ id, team, x, y, z: 0, alive });
const score = () => ({ team_a: 0, team_b: 0 });

describe('capture the flag', () => {
  it('needs one flag per team', () => {
    expect(buildCtfState([{ id: 'a', team: 'team_a', x: 0, y: 0, z: 0 }])).toBeNull();
    expect(sanitizeCtfFlag({ team: 'x', x: 0, y: 0 })).toBeNull();
  });

  it('an enemy picks the flag up; its own team cannot', () => {
    const f = mk();
    stepCtf(f, [P('a1', 'team_a', 0.5)], score(), 50);
    expect(f[0]!.status).toBe('home');
    const ev = stepCtf(f, [P('b1', 'team_b', 0.5)], score(), 50);
    expect(f[0]!.status).toBe('carried');
    expect(ev[0]).toMatchObject({ kind: 'pickup', by: 'b1' });
  });

  it('the carrier scores only at own home with own flag home, then the flag resets', () => {
    const f = mk(); const s = score();
    stepCtf(f, [P('b1', 'team_b', 0.5)], s, 50); // B takes A's flag
    stepCtf(f, [P('b1', 'team_b', 99.5)], s, 50); // at own home, but own flag... is home -> capture
    expect(s).toEqual({ team_a: 0, team_b: 1 });
    expect(f[0]!.status).toBe('home');
  });

  it('cannot capture while your own flag is stolen', () => {
    const f = mk(); const s = score();
    stepCtf(f, [P('b1', 'team_b', 0.5), P('a1', 'team_a', 99.5)], s, 50); // both flags taken
    stepCtf(f, [P('b1', 'team_b', 100), P('a1', 'team_a', 0)], s, 50);
    expect(s).toEqual({ team_a: 0, team_b: 0 });
    expect(f.every((x) => x.status === 'carried')).toBe(true);
  });

  it('a dead carrier drops it; a teammate returns it; an enemy re-takes it', () => {
    const f = mk(); const s = score();
    stepCtf(f, [P('b1', 'team_b', 0.5)], s, 50);
    stepCtf(f, [P('b1', 'team_b', 30)], s, 50);
    stepCtf(f, [P('b1', 'team_b', 30, 0, false)], s, 50);
    expect(f[0]).toMatchObject({ status: 'dropped', x: 30 });
    stepCtf(f, [P('b2', 'team_b', 30)], s, 50);
    expect(f[0]!.status).toBe('carried');
    stepCtf(f, [P('b2', 'team_b', 30, 0, false)], s, 50);
    const ev = stepCtf(f, [P('a1', 'team_a', 30)], s, 50);
    expect(f[0]!.status).toBe('home');
    expect(ev[0]).toMatchObject({ kind: 'return', by: 'a1' });
  });

  it('a dropped flag returns on its own after the timeout', () => {
    const f = mk(); const s = score();
    stepCtf(f, [P('b1', 'team_b', 0.5)], s, 50);
    stepCtf(f, [], s, 50); // carrier gone
    expect(f[0]!.status).toBe('dropped');
    stepCtf(f, [], s, 19_900);
    expect(f[0]!.status).toBe('dropped');
    stepCtf(f, [], s, 200);
    expect(f[0]!.status).toBe('home');
  });

  it('picks the winner', () => {
    expect(ctfWinner({ team_a: 2, team_b: 3 }, 3)).toBe('team_b');
    expect(ctfWinner({ team_a: 2, team_b: 2 }, 3)).toBeNull();
    expect(ctfWinner({ team_a: 9, team_b: 9 }, 0)).toBeNull();
  });
});
