/**
 * King of the Hill control points (Competitive).
 *
 * A point holds `v` in [-1, 1]: +1 is fully Team A, -1 fully Team B, 0 neutral.
 * Standing alone on a point drags `v` towards your side at 1 / captureSec per second.
 * Both teams on it = contested: nothing moves. Nobody on it: nothing moves.
 * The owner is whoever last pushed `v` to their end, and keeps the point until `v`
 * crosses back through 0. The owner scores `pointsPerSec` for as long as they hold it.
 */
export type HillTeam = 'team_a' | 'team_b';

export type ControlPointDef = {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  captureSec: number;
  pointsPerSec: number;
};

export type ControlPointState = {
  v: number;
  owner: HillTeam | null;
  /** Fractional points earned and not yet paid out. */
  carry: number;
};

export const newControlPointState = (): ControlPointState => ({ v: 0, owner: null, carry: 0 });

export function sanitizeControlPoint(raw: unknown, index = 0): ControlPointDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const x = num(r.x, NaN);
  const y = num(r.y, NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 80) : `hill-${index}`,
    x,
    y,
    z: num(r.z, 0),
    radius: Math.min(30, Math.max(1, num(r.radius, 4))),
    captureSec: Math.min(120, Math.max(1, num(r.captureSec, 8))),
    pointsPerSec: Math.min(20, Math.max(0.1, num(r.pointsPerSec, 1))),
  };
}

/** Advance one point by dt seconds. Returns whole points earned this step and by whom. */
export function stepControlPoint(
  state: ControlPointState,
  def: Pick<ControlPointDef, 'captureSec' | 'pointsPerSec'>,
  onPoint: { team_a: number; team_b: number },
  dt: number
): { team: HillTeam; points: number } | null {
  const a = onPoint.team_a > 0;
  const b = onPoint.team_b > 0;
  if (a !== b) {
    const dir = a ? 1 : -1;
    const next = Math.min(1, Math.max(-1, state.v + (dir * dt) / def.captureSec));
    const before = state.v;
    state.v = next;
    if (next >= 1) state.owner = 'team_a';
    else if (next <= -1) state.owner = 'team_b';
    // The owner loses the point once it is dragged back through neutral.
    else if (state.owner === 'team_a' && before > 0 && next <= 0) state.owner = null;
    else if (state.owner === 'team_b' && before < 0 && next >= 0) state.owner = null;
  }
  if (!state.owner) {
    state.carry = 0;
    return null;
  }
  state.carry += def.pointsPerSec * dt;
  const whole = Math.floor(state.carry);
  if (whole <= 0) return null;
  state.carry -= whole;
  return { team: state.owner, points: whole };
}

/** First team to the limit, or null. Limit 0 = off. */
export function hillScoreWinner(score: { team_a: number; team_b: number }, limit: number): HillTeam | null {
  if (limit <= 0) return null;
  const a = score.team_a >= limit;
  const b = score.team_b >= limit;
  if (!a && !b) return null;
  if (a && b) return score.team_a >= score.team_b ? 'team_a' : 'team_b';
  return a ? 'team_a' : 'team_b';
}
