/**
 * Deathrun "Hunt" round flow — a pure, framework-free state machine.
 *
 * The server (DeathrunRoom) owns one of these per round and feeds it events (runner reached the
 * platform, pressed the button, died, trapper killed ...) plus `tick(dt)`. It returns HuntEvents
 * that the room turns into teleports, damage rules and state. Nothing here touches Colyseus, so
 * the whole rule set is unit-tested (shared/deathrun-hunt.test.ts).
 *
 * Phases:
 *   run     runners race; the first to PRESS the finish-platform button starts the hunt window.
 *   gather  60s course window (stragglers can still reach the platform) and 30s press window
 *           (every runner on the platform must press). Misses become LAZY.
 *   hunt    60s: runners (hands + knife) can kill the released trapper.
 *   maze    survivors were moved to the maze; reach the maze exit before the round timer ends.
 *   return  the trapper died: stragglers get a short window to reach the platform, then runners win.
 *   ended   winner decided.
 *
 * Assumptions the spec left open (documented, all configurable via HuntConfig):
 *   - the 4:00 round timer runs from round start and keeps running through gather/hunt/maze
 *     (it pauses only in `return`);
 *   - the button "locks" in the sense that it can start the hunt exactly once; a later press by
 *     another runner only marks THAT runner as ready;
 *   - the hunt starts early only when every alive runner is on the platform and has pressed.
 */

export interface HuntConfig {
  /** Window for runners still on the course to reach the platform once the hunt window opens. */
  courseWindowMs: number;
  /** Window for runners on the platform to press the button once the hunt window opens. */
  pressWindowMs: number;
  huntMs: number;
  /** After the trapper dies: how long stragglers get to reach the platform. */
  returnWindowMs: number;
  roundLimitMs: number;
  reminderEveryMs: number;
}

export const DEFAULT_HUNT_CONFIG: HuntConfig = {
  courseWindowMs: 60_000,
  pressWindowMs: 30_000,
  huntMs: 60_000,
  returnWindowMs: 60_000,
  roundLimitMs: 4 * 60_000,
  reminderEveryMs: 5_000,
};

export type HuntPhase = 'run' | 'gather' | 'hunt' | 'maze' | 'return' | 'ended';
export type HuntWinner = 'runners' | 'trapper';
export type LazyReason = 'no_press' | 'off_platform' | 'return_late';

export type HuntEvent =
  | { type: 'gather_started'; by: string }
  | { type: 'reminder'; ids: string[] }
  | { type: 'lazy'; id: string; reason: LazyReason }
  | { type: 'hunt_started'; participants: string[] }
  | { type: 'hunt_ended'; survivors: string[] }
  | { type: 'trapper_killed'; by: string | null; survivors: string[] }
  | {
      type: 'round_ended';
      winner: HuntWinner;
      reason: 'trapper_killed' | 'finished' | 'timeout' | 'all_out';
    };

export interface HuntRunner {
  id: string;
  alive: boolean;
  onPlatform: boolean;
  pressed: boolean;
  lazy: boolean;
  /** Round-clock ms when the runner first stood on the platform (their course finish time). */
  arrivedAtMs: number | null;
  finishedMaze: boolean;
  trapperKills: number;
  trapHits: number;
}

export type PressResult = 'started' | 'ready' | 'ignored';

export class HuntMachine {
  readonly cfg: HuntConfig;
  phase: HuntPhase = 'run';
  winner: HuntWinner | null = null;
  /** Round clock (ms since round start; frozen in `return`). */
  roundMs = 0;
  /** True once the hunt window was opened by a first press — it can never open twice. */
  buttonLocked = false;
  pressedFirstBy: string | null = null;
  courseLeftMs = 0;
  pressLeftMs = 0;
  huntLeftMs = 0;
  returnLeftMs = 0;
  readonly runners = new Map<string, HuntRunner>();

  private reminderClock = 0;
  private pressClosed = false;
  private courseClosed = false;
  private events: HuntEvent[] = [];

  constructor(cfg: Partial<HuntConfig> = {}) {
    this.cfg = { ...DEFAULT_HUNT_CONFIG, ...cfg };
  }

  // ── roster ─────────────────────────────────────────────────────────────
  addRunner(id: string): HuntRunner {
    const existing = this.runners.get(id);
    if (existing) return existing;
    const r: HuntRunner = {
      id,
      alive: true,
      onPlatform: false,
      pressed: false,
      lazy: false,
      arrivedAtMs: null,
      finishedMaze: false,
      trapperKills: 0,
      trapHits: 0,
    };
    this.runners.set(id, r);
    return r;
  }

  removeRunner(id: string): HuntEvent[] {
    this.runners.delete(id);
    return this.afterChange();
  }

  /** Runners still in the race (alive and not lazy). */
  private active(): HuntRunner[] {
    return [...this.runners.values()].filter((r) => r.alive && !r.lazy);
  }

  /** Alive, non-lazy runners standing on the platform. */
  participants(): HuntRunner[] {
    return this.active().filter((r) => r.onPlatform);
  }

  // ── inputs ─────────────────────────────────────────────────────────────
  /** Runner stands on the finish platform. Idempotent; the first arrival time is kept. */
  arrive(id: string): HuntEvent[] {
    const r = this.runners.get(id);
    if (!r || !r.alive || r.lazy || this.phase === 'ended') return [];
    // Past the course window the course is closed: late arrivals no longer count.
    if (this.phase === 'gather' && this.courseClosed && !r.onPlatform) return [];
    if (this.phase === 'hunt' || this.phase === 'maze') return [];
    r.onPlatform = true;
    if (r.arrivedAtMs === null) r.arrivedAtMs = this.roundMs;
    return this.afterChange();
  }

  /**
   * The finish button. The first press by a runner on the platform opens the hunt window; the
   * button is then locked and can never open a second one. Later presses only mark that runner
   * ready (each runner on the platform must press within the press window).
   */
  press(id: string): { result: PressResult; events: HuntEvent[] } {
    const r = this.runners.get(id);
    if (!r || !r.alive || r.lazy || !r.onPlatform) return { result: 'ignored', events: [] };
    if (this.phase === 'run' && !this.buttonLocked) {
      this.buttonLocked = true;
      this.pressedFirstBy = id;
      r.pressed = true;
      this.phase = 'gather';
      this.courseLeftMs = this.cfg.courseWindowMs;
      this.pressLeftMs = this.cfg.pressWindowMs;
      this.reminderClock = 0;
      this.events.push({ type: 'gather_started', by: id });
      return { result: 'started', events: this.afterChange() };
    }
    if (this.phase === 'gather' && !r.pressed) {
      r.pressed = true;
      return { result: 'ready', events: this.afterChange() };
    }
    return { result: 'ignored', events: [] };
  }

  /** A runner died (any cause). */
  runnerDied(id: string): HuntEvent[] {
    const r = this.runners.get(id);
    if (!r || !r.alive) return [];
    r.alive = false;
    r.onPlatform = false;
    return this.afterChange();
  }

  /** A runner reached the maze exit — runners win. */
  runnerFinishedMaze(id: string): HuntEvent[] {
    const r = this.runners.get(id);
    if (!r || !r.alive || this.phase === 'ended') return [];
    r.finishedMaze = true;
    return this.end('runners', 'finished');
  }

  trapHit(runnerId: string): void {
    const r = this.runners.get(runnerId);
    if (r) r.trapHits += 1;
  }

  /** The trapper died. Only meaningful while hunting / in the maze. */
  trapperKilled(by: string | null): HuntEvent[] {
    if (this.phase !== 'hunt' && this.phase !== 'maze') return [];
    if (by) {
      const killer = this.runners.get(by);
      if (killer) killer.trapperKills += 1;
    }
    this.phase = 'return';
    this.returnLeftMs = this.cfg.returnWindowMs;
    this.events.push({
      type: 'trapper_killed',
      by,
      survivors: this.active().map((r) => r.id),
    });
    return this.afterChange();
  }

  // ── clock ──────────────────────────────────────────────────────────────
  tick(dtMs: number): HuntEvent[] {
    if (this.phase === 'ended') return this.flush();
    if (this.phase !== 'return') this.roundMs += dtMs;

    if (this.phase !== 'return' && this.roundMs >= this.cfg.roundLimitMs) {
      return this.end('trapper', 'timeout');
    }

    if (this.phase === 'gather') {
      this.courseLeftMs = Math.max(0, this.courseLeftMs - dtMs);
      this.pressLeftMs = Math.max(0, this.pressLeftMs - dtMs);
      if (this.pressLeftMs <= 0 && !this.pressClosed) {
        this.pressClosed = true;
        for (const r of this.active()) {
          if (r.onPlatform && !r.pressed) this.markLazy(r, 'no_press');
        }
      }
      if (this.courseLeftMs <= 0 && !this.courseClosed) {
        this.courseClosed = true;
        for (const r of this.active()) {
          if (!r.onPlatform) this.markLazy(r, 'off_platform');
        }
      }
      this.reminderClock += dtMs;
      if (this.reminderClock >= this.cfg.reminderEveryMs) {
        this.reminderClock = 0;
        const ids = this.active()
          .filter((r) => r.onPlatform && !r.pressed)
          .map((r) => r.id);
        if (ids.length) this.events.push({ type: 'reminder', ids });
      }
    } else if (this.phase === 'hunt') {
      this.huntLeftMs = Math.max(0, this.huntLeftMs - dtMs);
      if (this.huntLeftMs <= 0) {
        this.phase = 'maze';
        this.events.push({ type: 'hunt_ended', survivors: this.active().map((r) => r.id) });
      }
    } else if (this.phase === 'return') {
      this.returnLeftMs = Math.max(0, this.returnLeftMs - dtMs);
      if (this.returnLeftMs <= 0) {
        for (const r of this.active()) {
          if (!r.onPlatform) this.markLazy(r, 'return_late');
        }
        return this.end('runners', 'trapper_killed');
      }
    }
    return this.afterChange();
  }

  // ── results ────────────────────────────────────────────────────────────
  /** Runner ids ordered by course finish time (fastest first); non-arrivals excluded. */
  ranking(): string[] {
    return [...this.runners.values()]
      .filter((r) => r.arrivedAtMs !== null)
      .sort((a, b) => (a.arrivedAtMs as number) - (b.arrivedAtMs as number))
      .map((r) => r.id);
  }

  lazyCount(): number {
    return [...this.runners.values()].filter((r) => r.lazy).length;
  }

  // ── internals ──────────────────────────────────────────────────────────
  private markLazy(r: HuntRunner, reason: LazyReason) {
    if (r.lazy) return;
    r.lazy = true;
    r.onPlatform = false;
    this.events.push({ type: 'lazy', id: r.id, reason });
  }

  private flush(): HuntEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private end(winner: HuntWinner, reason: 'trapper_killed' | 'finished' | 'timeout' | 'all_out'): HuntEvent[] {
    if (this.phase === 'ended') return this.flush();
    this.phase = 'ended';
    this.winner = winner;
    this.events.push({ type: 'round_ended', winner, reason });
    return this.flush();
  }

  /** Re-evaluate transitions after any change, then hand the queued events back. */
  private afterChange(): HuntEvent[] {
    if (this.phase === 'ended') return this.flush();

    // Nobody left who can win the race for the runners.
    if (this.runners.size > 0 && this.phase !== 'return' && this.active().length === 0) {
      return this.end('trapper', 'all_out');
    }

    if (this.phase === 'gather') {
      const pending = this.active();
      const allOnPlatform = pending.every((r) => r.onPlatform);
      const allPressed = pending.every((r) => r.pressed);
      const bothClosed = this.pressClosed && this.courseClosed;
      if ((allOnPlatform && allPressed) || bothClosed) {
        const participants = this.participants();
        if (participants.length === 0) return this.end('trapper', 'all_out');
        this.phase = 'hunt';
        this.huntLeftMs = this.cfg.huntMs;
        this.events.push({ type: 'hunt_started', participants: participants.map((r) => r.id) });
      }
    } else if (this.phase === 'return') {
      const waiting = this.active().filter((r) => !r.onPlatform);
      if (waiting.length === 0) return this.end('runners', 'trapper_killed');
    }
    return this.flush();
  }
}

// ── Map-authored hunt settings (modeSettings.deathrun.hunt, sim coordinates) ─────────────────

export interface HuntPoint {
  x: number;
  y: number;
  z: number;
}

export interface HuntSettings {
  enabled: boolean;
  /** Entity id of the finish-platform button that starts the hunt. */
  buttonId: string;
  /** Finish platform volume (sim space: x = course axis). A runner "reaches" it by standing on it. */
  platform: { x: number; y: number; z: number; width: number; depth: number; height: number };
  /** Where survivors stand back on the platform (trapper-kill return). */
  platformSpawns: HuntPoint[];
  /** Survivors are teleported here when the hunt ends. */
  mazeSpawns: HuntPoint[];
  /** Dead / lazy players spawn on the glass ceilings above the maze. */
  glassSpawns: HuntPoint[];
  /** The trapper is released here for the hunt (on the finish platform). */
  trapperHuntSpawn: HuntPoint;
  /** …and sent here when the hunt ends (the maze, where tracks favour them). */
  trapperMazeSpawn: HuntPoint;
  timing: HuntConfig;
}

const finite = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function parsePoints(raw: unknown): HuntPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: HuntPoint[] = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue;
    const o = p as Record<string, unknown>;
    if (typeof o.x !== 'number' || typeof o.y !== 'number') continue;
    out.push({ x: o.x, y: o.y, z: finite(o.z, 0) });
  }
  return out.slice(0, 16);
}

/** Validate untrusted map data. Returns null when the hunt is off or the map is missing required anchors. */
export function parseHuntSettings(raw: unknown): HuntSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.enabled !== true) return null;
  const pf = (o.platform ?? {}) as Record<string, unknown>;
  if (typeof pf.x !== 'number' || typeof pf.y !== 'number') return null;
  const platformSpawns = parsePoints(o.platformSpawns);
  const mazeSpawns = parsePoints(o.mazeSpawns);
  const glassSpawns = parsePoints(o.glassSpawns);
  const hunt = parsePoints([o.trapperHuntSpawn])[0];
  const maze = parsePoints([o.trapperMazeSpawn])[0];
  if (!platformSpawns.length || !mazeSpawns.length || !glassSpawns.length || !hunt || !maze) return null;
  const sec = (key: string, d: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, finite(o[key], d / 1000))) * 1000;
  return {
    enabled: true,
    buttonId: typeof o.buttonId === 'string' ? o.buttonId : '',
    platform: {
      x: pf.x,
      y: pf.y as number,
      z: finite(pf.z, 0),
      width: Math.max(1, finite(pf.width, 10)),
      depth: Math.max(1, finite(pf.depth, 10)),
      height: Math.max(1, finite(pf.height, 3)),
    },
    platformSpawns,
    mazeSpawns,
    glassSpawns,
    trapperHuntSpawn: hunt,
    trapperMazeSpawn: maze,
    timing: {
      courseWindowMs: sec('courseWindowSec', DEFAULT_HUNT_CONFIG.courseWindowMs, 5, 300),
      pressWindowMs: sec('pressWindowSec', DEFAULT_HUNT_CONFIG.pressWindowMs, 5, 300),
      huntMs: sec('huntSec', DEFAULT_HUNT_CONFIG.huntMs, 10, 300),
      returnWindowMs: sec('returnWindowSec', DEFAULT_HUNT_CONFIG.returnWindowMs, 5, 300),
      roundLimitMs: sec('roundLimitSec', DEFAULT_HUNT_CONFIG.roundLimitMs, 60, 1800),
      reminderEveryMs: sec('reminderEverySec', DEFAULT_HUNT_CONFIG.reminderEveryMs, 1, 60),
    },
  };
}

/** True when sim-space (x,y,z) stands on the platform volume. */
export function onHuntPlatform(s: HuntSettings, x: number, y: number, z: number): boolean {
  const p = s.platform;
  return (
    Math.abs(x - p.x) <= p.width / 2 + 0.3 &&
    Math.abs(y - p.y) <= p.depth / 2 + 0.3 &&
    z >= p.z - 0.5 &&
    z <= p.z + p.height
  );
}
