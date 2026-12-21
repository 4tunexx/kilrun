/**
 * Capture the Flag (Competitive).
 *
 * Each team has one flag at its home. An enemy touching it carries it away; the
 * carrier scores by bringing it to their OWN flag's home while that flag is at home.
 * A carrier who dies drops the flag where they stood. A dropped flag is returned
 * instantly by a teammate touching it, or by itself after `autoReturnSec`.
 */
export type CtfTeam = 'team_a' | 'team_b';
export type CtfStatus = 'home' | 'carried' | 'dropped';

export type CtfFlagDef = { id: string; team: CtfTeam; x: number; y: number; z: number };

export type CtfFlagState = {
  id: string;
  team: CtfTeam;
  homeX: number;
  homeY: number;
  homeZ: number;
  status: CtfStatus;
  carrier: string | null;
  x: number;
  y: number;
  z: number;
  returnMs: number;
};

export type CtfPlayer = { id: string; team: string; x: number; y: number; z: number; alive: boolean };
export type CtfEvent =
  | { kind: 'pickup' | 'drop' | 'return'; flag: string; team: CtfTeam; by?: string }
  | { kind: 'capture'; flag: string; team: CtfTeam; by: string };

export const CTF_TOUCH_RADIUS = 1.8;
export const CTF_TOUCH_HEIGHT = 3;
export const CTF_AUTO_RETURN_SEC = 20;
export const MAX_CTF_LIMIT = 50;

export function sanitizeCtfFlag(raw: unknown, index = 0): CtfFlagDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const x = r.x;
  const y = r.y;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (r.team !== 'team_a' && r.team !== 'team_b') return null;
  const z = typeof r.z === 'number' && Number.isFinite(r.z) ? r.z : 0;
  return { id: typeof r.id === 'string' && r.id ? r.id.slice(0, 80) : `flag-${index}`, team: r.team, x, y, z };
}

/** A usable CTF map has exactly one flag per team; extra flags of a team are ignored. */
export function buildCtfState(defs: CtfFlagDef[]): CtfFlagState[] | null {
  const a = defs.find((d) => d.team === 'team_a');
  const b = defs.find((d) => d.team === 'team_b');
  if (!a || !b) return null;
  return [a, b].map((d) => ({
    id: d.id, team: d.team, homeX: d.x, homeY: d.y, homeZ: d.z,
    status: 'home' as CtfStatus, carrier: null, x: d.x, y: d.y, z: d.z, returnMs: 0,
  }));
}

const near = (p: CtfPlayer, x: number, y: number, z: number) =>
  Math.hypot(p.x - x, p.y - y) <= CTF_TOUCH_RADIUS && Math.abs(p.z - z) <= CTF_TOUCH_HEIGHT;

const sendHome = (f: CtfFlagState) => {
  f.status = 'home'; f.carrier = null; f.x = f.homeX; f.y = f.homeY; f.z = f.homeZ; f.returnMs = 0;
};

export function stepCtf(
  flags: CtfFlagState[],
  players: CtfPlayer[],
  score: { team_a: number; team_b: number },
  dtMs: number,
  autoReturnSec = CTF_AUTO_RETURN_SEC
): CtfEvent[] {
  const events: CtfEvent[] = [];
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const f of flags) {
    if (f.status === 'carried') {
      const c = f.carrier ? byId.get(f.carrier) : undefined;
      if (!c || !c.alive) {
        events.push({ kind: 'drop', flag: f.id, team: f.team, by: f.carrier ?? undefined });
        f.status = 'dropped'; f.carrier = null; f.returnMs = autoReturnSec * 1000;
      } else {
        f.x = c.x; f.y = c.y; f.z = c.z;
      }
    }
    if (f.status === 'dropped') {
      f.returnMs -= dtMs;
      if (f.returnMs <= 0) {
        sendHome(f);
        events.push({ kind: 'return', flag: f.id, team: f.team });
      }
    }
    if (f.status === 'home' || f.status === 'dropped') {
      for (const p of players) {
        if (!p.alive || (p.team !== 'team_a' && p.team !== 'team_b') || !near(p, f.x, f.y, f.z)) continue;
        if (p.team === f.team) {
          if (f.status === 'dropped') {
            sendHome(f);
            events.push({ kind: 'return', flag: f.id, team: f.team, by: p.id });
            break;
          }
        } else {
          f.status = 'carried'; f.carrier = p.id; f.returnMs = 0;
          events.push({ kind: 'pickup', flag: f.id, team: f.team, by: p.id });
          break;
        }
      }
    }
  }
  // Scoring: a carrier of the enemy flag touching their own home flag while it is at home.
  for (const f of flags) {
    if (f.status !== 'carried' || !f.carrier) continue;
    const c = byId.get(f.carrier);
    const own = flags.find((o) => o.team !== f.team);
    if (!c || !own || own.status !== 'home' || c.team !== own.team) continue;
    if (!near(c, own.homeX, own.homeY, own.homeZ)) continue;
    score[own.team] += 1;
    events.push({ kind: 'capture', flag: f.id, team: f.team, by: c.id });
    sendHome(f);
  }
  return events;
}

export function ctfWinner(score: { team_a: number; team_b: number }, limit: number): CtfTeam | null {
  if (limit <= 0) return null;
  if (score.team_a >= limit && score.team_a >= score.team_b) return 'team_a';
  if (score.team_b >= limit) return 'team_b';
  return null;
}
