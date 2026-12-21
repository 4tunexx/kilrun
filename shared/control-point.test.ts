import { describe, expect, it } from 'vitest';
import { hillScoreWinner, newControlPointState, sanitizeControlPoint, stepControlPoint } from './control-point';

const def = { captureSec: 4, pointsPerSec: 1 };
const run = (s: ReturnType<typeof newControlPointState>, on: { team_a: number; team_b: number }, secs: number) => {
  const got = { team_a: 0, team_b: 0 };
  for (let i = 0; i < secs * 10; i++) {
    const r = stepControlPoint(s, def, on, 0.1);
    if (r) got[r.team] += r.points;
  }
  return got;
};

describe('control point', () => {
  it('is captured after captureSec by a lone team, then scores for them', () => {
    const s = newControlPointState();
    expect(run(s, { team_a: 2, team_b: 0 }, 3.9)).toEqual({ team_a: 0, team_b: 0 });
    expect(s.owner).toBeNull();
    run(s, { team_a: 1, team_b: 0 }, 0.3);
    expect(s.owner).toBe('team_a');
    expect(run(s, { team_a: 0, team_b: 0 }, 5)).toEqual({ team_a: 5, team_b: 0 });
  });

  it('freezes while contested', () => {
    const s = newControlPointState();
    run(s, { team_a: 1, team_b: 0 }, 2);
    const v = s.v;
    run(s, { team_a: 1, team_b: 1 }, 10);
    expect(s.v).toBeCloseTo(v, 5);
  });

  it('the owner keeps the point until it is dragged through neutral', () => {
    const s = newControlPointState();
    run(s, { team_a: 1, team_b: 0 }, 5);
    expect(s.owner).toBe('team_a');
    run(s, { team_a: 0, team_b: 1 }, 1);
    expect(s.owner).toBe('team_a');
    run(s, { team_a: 0, team_b: 1 }, 3.2);
    expect(s.owner).toBeNull();
    run(s, { team_a: 0, team_b: 1 }, 6);
    expect(s.owner).toBe('team_b');
  });

  it('empty point does not decay or score for nobody', () => {
    const s = newControlPointState();
    expect(run(s, { team_a: 0, team_b: 0 }, 10)).toEqual({ team_a: 0, team_b: 0 });
  });

  it('sanitizes bad input and clamps', () => {
    expect(sanitizeControlPoint({ x: 'a', y: 1 })).toBeNull();
    expect(sanitizeControlPoint({ id: 'p', x: 1, y: 2, radius: 999, captureSec: 0, pointsPerSec: 99 })).toMatchObject({ radius: 30, captureSec: 1, pointsPerSec: 20 });
  });

  it('picks the score winner', () => {
    expect(hillScoreWinner({ team_a: 49, team_b: 10 }, 50)).toBeNull();
    expect(hillScoreWinner({ team_a: 50, team_b: 10 }, 50)).toBe('team_a');
    expect(hillScoreWinner({ team_a: 50, team_b: 10 }, 0)).toBeNull();
  });
});
