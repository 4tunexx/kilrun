/**
 * Per-match activity log for staff review (Admin > Reports > Match logs).
 * The room records kills, damage, joins/leaves, pauses and reports; the log is posted
 * to the website once, when the match ends (or the room is disposed).
 * Only the game server can see how somebody played - Pulsar only sees running programs.
 */

export const MAX_LOG_EVENTS = 1500;

export type MatchLogEvent = {
  /** Seconds since the log opened. */
  t: number;
  kind: 'join' | 'leave' | 'kill' | 'pause' | 'resume' | 'report' | 'note';
  userId?: string;
  targetUserId?: string;
  weaponId?: string;
  detail?: string;
};

export type MatchLogPlayer = {
  userId: string;
  username: string;
  role: string;
  kills: number;
  deaths: number;
  damageDealt: number;
  damageTaken: number;
};

export type MatchLogPayload = {
  matchId: string;
  roomId: string;
  mode: string;
  ranked: boolean;
  startedAt: string;
  endedAt: string;
  cancelled: boolean;
  winnerRole: string;
  players: MatchLogPlayer[];
  events: MatchLogEvent[];
  truncated: boolean;
};

type Tally = { username: string; role: string; kills: number; deaths: number; damageDealt: number; damageTaken: number };

export class MatchLogger {
  private readonly startedAt = Date.now();
  private events: MatchLogEvent[] = [];
  private players = new Map<string, Tally>();
  private truncated = false;
  private flushed = false;

  constructor(
    readonly roomId: string,
    readonly mode: string,
    readonly ranked: boolean
  ) {}

  private tally(userId: string): Tally {
    let t = this.players.get(userId);
    if (!t) {
      t = { username: userId, role: '', kills: 0, deaths: 0, damageDealt: 0, damageTaken: 0 };
      this.players.set(userId, t);
    }
    return t;
  }

  private push(e: Omit<MatchLogEvent, 't'>): void {
    if (this.events.length >= MAX_LOG_EVENTS) {
      this.truncated = true;
      return;
    }
    this.events.push({ t: Math.round((Date.now() - this.startedAt) / 100) / 10, ...e });
  }

  seen(userId: string, username: string, role: string): void {
    const t = this.tally(userId);
    t.username = username || t.username;
    t.role = role || t.role;
  }

  join(userId: string, username: string, role: string): void {
    this.seen(userId, username, role);
    this.push({ kind: 'join', userId });
  }

  leave(userId: string, detail?: string): void {
    this.push({ kind: 'leave', userId, detail });
  }

  damage(attackerId: string | undefined, victimId: string, amount: number): void {
    if (!(amount > 0)) return;
    this.tally(victimId).damageTaken += amount;
    if (attackerId && attackerId !== victimId) this.tally(attackerId).damageDealt += amount;
  }

  kill(killerId: string | undefined, victimId: string, weaponId?: string): void {
    this.tally(victimId).deaths += 1;
    if (killerId && killerId !== victimId) this.tally(killerId).kills += 1;
    this.push({ kind: 'kill', userId: killerId, targetUserId: victimId, weaponId });
  }

  note(kind: 'pause' | 'resume' | 'report' | 'note', detail: string, userId?: string, targetUserId?: string): void {
    this.push({ kind, detail: detail.slice(0, 200), userId, targetUserId });
  }

  /** Returns the payload once; later calls return null so a match is never posted twice. */
  finish(info: { matchId: string; winnerRole: string; cancelled: boolean }): MatchLogPayload | null {
    if (this.flushed) return null;
    this.flushed = true;
    return {
      matchId: info.matchId,
      roomId: this.roomId,
      mode: this.mode,
      ranked: this.ranked,
      startedAt: new Date(this.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      cancelled: info.cancelled,
      winnerRole: info.winnerRole,
      players: [...this.players.entries()].map(([userId, t]) => ({
        userId,
        username: t.username,
        role: t.role,
        kills: t.kills,
        deaths: t.deaths,
        damageDealt: Math.round(t.damageDealt),
        damageTaken: Math.round(t.damageTaken),
      })),
      events: this.events,
      truncated: this.truncated,
    };
  }
}

function webAppUrl(): string | null {
  const raw = (process.env.WEB_APP_URL || process.env.CLIENT_ORIGIN || '').trim();
  if (!raw || raw === '*' || raw.startsWith('ws://') || raw.startsWith('wss://')) return null;
  return raw.replace(/\/$/, '');
}

/** POST a JSON body to a website /api/game/* route. Never throws; false when it could not be delivered. */
export async function postToHub(path: string, body: unknown): Promise<boolean> {
  const base = webAppUrl();
  const secret = (process.env.GAME_SERVER_ADMIN_SECRET || '').trim();
  if (!base || !secret) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/api/game/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-secret': secret },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Simple per-user cooldown for reports so the button cannot spam staff. */
export class ReportLimiter {
  private last = new Map<string, number>();
  constructor(private readonly cooldownMs = 60_000) {}
  allow(userId: string, now = Date.now()): boolean {
    const prev = this.last.get(userId);
    if (prev !== undefined && now - prev < this.cooldownMs) return false;
    this.last.set(userId, now);
    return true;
  }
}
