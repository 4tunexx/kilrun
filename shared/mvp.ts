/** Who stands in front at the end of a match, and what everyone else is remembered for. */

export const EMOTES = ['👏', '🔥', '😂', '😎', '💪', '❤️', '😭', '👑'] as const;
export type Emote = (typeof EMOTES)[number];
export const isEmote = (value: unknown): value is Emote => (EMOTES as readonly unknown[]).includes(value);

/** How long the poses are on screen before the results. */
export const MVP_SHOW_MS = 9000;
/** Time from the end of a match to the next lobby: the show, then the results. */
export const RESULTS_MS = 20_000;

export interface MvpInput {
  id: string;
  name: string;
  role: string;
  kills: number;
  deaths: number;
  score: number;
  damage: number;
  distance: number;
  survivedMs: number;
  alive: boolean;
  finished: boolean;
}

export interface MvpRow extends MvpInput {
  points: number;
  won: boolean;
  /** "Top fragger", "Most damage"… one per player at most. */
  award: string;
}

const n = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);

function pointsOf(p: MvpInput, mode: string, won: boolean): number {
  const fight = n(p.kills) * 100 + n(p.damage) * 0.5 - n(p.deaths) * 20;
  if (mode === 'deathrun') return fight + (p.finished ? 250 : 0) + n(p.distance) * 0.5 + (won ? 80 : 0);
  if (mode === 'horde') return fight + n(p.survivedMs) / 2000 + (p.alive ? 60 : 0);
  // The winning side has the edge, but a carry on the losing side can still take it.
  return fight + (won ? 120 : 0) + (p.alive ? 40 : 0);
}

/** Everyone, best first. The first row is the MVP. */
export function rankMatch(players: MvpInput[], mode: string, winnerRole: string): MvpRow[] {
  const rows = players.map((p): MvpRow => {
    const won = p.role === winnerRole;
    return { ...p, won, award: '', points: Math.round(pointsOf(p, mode, won)) };
  });
  rows.sort((a, b) => b.points - a.points || b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name));
  if (!rows.length) return rows;
  rows[0]!.award = 'MVP';
  const give = (award: string, by: (p: MvpRow) => number) => {
    const best = Math.max(...rows.map(by));
    if (!(best > 0)) return;
    const holder = rows.find((r) => by(r) === best);
    if (holder && !holder.award) holder.award = award;
  };
  give('Top fragger', (p) => n(p.kills));
  give('Most damage', (p) => n(p.damage));
  if (mode === 'deathrun') give('Furthest runner', (p) => n(p.distance));
  give('Last one standing', (p) => (p.alive ? n(p.survivedMs) : 0));
  give('Never gave up', (p) => n(p.deaths));
  return rows;
}
