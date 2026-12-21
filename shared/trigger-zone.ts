/**
 * Trigger zones: a box on the map that does something to whoever stands in it, in every mode.
 * Effects: heal / damage / shield / energy tick every `intervalMs` while inside; speed and jump
 * give a timed boost (re-applied while inside so it lasts a while after leaving); message shows
 * text once each time you walk in.
 */
export const ZONE_EFFECTS = ['heal', 'damage', 'shield', 'energy', 'speed', 'jump', 'message'] as const;
export type ZoneEffect = (typeof ZONE_EFFECTS)[number];
export type ZoneTeam = 'any' | 'team_a' | 'team_b';

export type TriggerZoneDef = {
  id: string;
  /** Centre in sim space (x forward, y lateral, z = bottom of the box). */
  x: number;
  y: number;
  z: number;
  width: number; // along sim x
  depth: number; // along sim y
  height: number;
  effect: ZoneEffect;
  /** HP / shield / energy per tick, or the speed / jump multiplier (1.1 to 3). */
  amount: number;
  intervalMs: number;
  /** Boost length for speed / jump. */
  durationMs: number;
  text: string;
  team: ZoneTeam;
};

export type ZoneAction = {
  playerId: string;
  zoneId: string;
  effect: ZoneEffect;
  amount: number;
  durationMs: number;
  text: string;
};

export type ZonePlayer = { id: string; role: string; x: number; y: number; z: number; alive: boolean };

const num = (v: unknown, d: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

export function sanitizeTriggerZone(raw: unknown, index = 0): TriggerZoneDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.x !== 'number' || typeof r.y !== 'number' || !Number.isFinite(r.x) || !Number.isFinite(r.y)) return null;
  const effect = ZONE_EFFECTS.includes(r.effect as ZoneEffect) ? (r.effect as ZoneEffect) : 'heal';
  const isMult = effect === 'speed' || effect === 'jump';
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 80) : `zone-${index}`,
    x: r.x,
    y: r.y,
    z: num(r.z, 0, -1000, 1000),
    width: num(r.width, 4, 0.5, 200),
    depth: num(r.depth, 4, 0.5, 200),
    height: num(r.height, 3, 0.5, 100),
    effect,
    amount: isMult ? num(r.amount, 1.5, 1.1, 3) : num(r.amount, 5, 0, 200),
    intervalMs: num(r.intervalMs, 500, 100, 10_000),
    durationMs: num(r.durationMs, 4000, 500, 60_000),
    text: typeof r.text === 'string' ? r.text.slice(0, 120) : '',
    team: r.team === 'team_a' || r.team === 'team_b' ? r.team : 'any',
  };
}

export function inZone(def: TriggerZoneDef, p: { x: number; y: number; z: number }): boolean {
  return (
    Math.abs(p.x - def.x) <= def.width / 2 &&
    Math.abs(p.y - def.y) <= def.depth / 2 &&
    p.z >= def.z - 1 &&
    p.z <= def.z + def.height
  );
}

/** Remembers when each player last got each zone's effect, and who was inside last tick. */
export class TriggerZoneState {
  private last = new Map<string, number>();
  private inside = new Set<string>();

  reset(): void {
    this.last.clear();
    this.inside.clear();
  }

  step(defs: TriggerZoneDef[], players: ZonePlayer[], nowMs: number): ZoneAction[] {
    const out: ZoneAction[] = [];
    const nowInside = new Set<string>();
    for (const d of defs) {
      for (const p of players) {
        if (!p.alive || !inZone(d, p)) continue;
        if (d.team !== 'any' && p.role !== d.team) continue;
        const key = `${p.id}|${d.id}`;
        nowInside.add(key);
        const entered = !this.inside.has(key);
        if (d.effect === 'message') {
          if (entered) out.push({ playerId: p.id, zoneId: d.id, effect: d.effect, amount: 0, durationMs: 0, text: d.text });
          continue;
        }
        const interval = d.effect === 'speed' || d.effect === 'jump' ? 500 : d.intervalMs;
        if (nowMs - (this.last.get(key) ?? -Infinity) < interval) continue;
        this.last.set(key, nowMs);
        out.push({ playerId: p.id, zoneId: d.id, effect: d.effect, amount: d.amount, durationMs: d.durationMs, text: '' });
      }
    }
    this.inside = nowInside;
    return out;
  }
}
