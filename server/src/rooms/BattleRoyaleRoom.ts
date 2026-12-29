import { CompetitiveRoom } from './CompetitiveRoom.js';
import { firstZone } from '../sim/br-zone.js';
import { LootCrateState, type PlayerState } from '../schema/RoomState.js';
import {
  applyAwardsByUserId,
  DISPLAY_COMPETITIVE_REWARDS,
  reportMatchResults,
} from '../match-report.js';

const TEAMS = ['team_a', 'team_b', 'team_c'] as const;
const KP_DEFAULT = 1000;

/** One closing-zone phase: hold, then shrink to endScale of the starting radius. */
export interface ZonePhase {
  holdSec: number;
  shrinkSec: number;
  /** Target radius as a fraction of the starting radius (0 = fully closed). */
  endScale: number;
  /** Damage per second outside the circle during and after this phase starts. */
  dps: number;
}

export const DEFAULT_ZONE_PHASES: ZonePhase[] = [
  { holdSec: 60, shrinkSec: 30, endScale: 0.6, dps: 3 },
  { holdSec: 45, shrinkSec: 25, endScale: 0.35, dps: 6 },
  { holdSec: 35, shrinkSec: 20, endScale: 0.18, dps: 10 },
  { holdSec: 25, shrinkSec: 15, endScale: 0.08, dps: 16 },
  { holdSec: 20, shrinkSec: 12, endScale: 0.0, dps: 25 },
];

interface Contract {
  id: string;
  label: string;
  reward: number;
  done: boolean;
  /** Progress test, evaluated against the player's running counters. */
  kind: 'kills' | 'survive_phase' | 'loot';
  target: number;
}

/**
 * Battle Royale 2v2v2 — three teams, one life, last team standing wins the match.
 * Runs on the Competitive sim (hitscan, shop, powers) with these differences:
 *  - Team C exists (spawns from the map's Team C markers).
 *  - One round only; the match ends the moment a single team has players alive.
 *  - Placement (1st/2nd/3rd) is recorded by elimination order and sent with the
 *    results so ranked Battle Royale can move KP (see computeBattleRoyaleKpDelta).
 */
export class BattleRoyaleRoom extends CompetitiveRoom {
  /** 3 teams x 2 players + 1 reserved staff seat. */
  maxClients = 7;
  protected maxPlayersPerTeam = 2;
  // 2v2v2 even on a map set up for 4v4.
  protected fixedTeamSize = true;
  protected maxRounds = 1;
  /** Long enough for every zone phase; the zone, not the clock, decides the match. */
  protected roundTimeMs = 20 * 60_000;

  protected modeSettingsKey = 'battleroyale';
  protected usePublishedActiveMap = true;
  protected modeName = 'battleroyale' as const;

  // ── Closing zone / loot / contracts ───────────────────────────────────
  private zonePhases: ZonePhase[] = DEFAULT_ZONE_PHASES.map((p) => ({ ...p }));
  private zoneReady = false;
  private zoneStartRadius = 0;
  private zoneFromRadius = 0;
  private zoneToRadius = 0;
  private zoneIdx = -1;
  private zoneElapsedMs = 0;
  private lootTarget = 14;
  private lootRespawnMs = 15_000;
  private lootClock = 0;
  private lootSeq = 0;
  private contractsOn = true;
  /** Queue fill: wait this long (with >= 2 players) for the room to fill, then start smaller. */
  private queueFillMs = 20_000;
  private fillWaitedMs = 0;
  /** Players seated at match start; drives zone size, pacing and loot density. */
  private matchPlayers = 6;
  private contracts = new Map<string, Contract[]>();
  private lootPicked = new Map<string, number>();

  protected applyExtraModeSettings(settings: Record<string, unknown>): void {
    const num = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d;
    this.lootTarget = Math.floor(num(settings.lootCount, 0, 60, this.lootTarget));
    this.lootRespawnMs = num(settings.lootRespawnSec, 3, 300, this.lootRespawnMs / 1000) * 1000;
    this.queueFillMs = num(settings.queueFillSec, 3, 90, this.queueFillMs / 1000) * 1000;
    if (typeof settings.contracts === 'boolean') this.contractsOn = settings.contracts;
    const phases = settings.zonePhases;
    if (Array.isArray(phases) && phases.length) {
      this.zonePhases = phases.slice(0, 8).map((raw) => {
        const r = (raw ?? {}) as Record<string, unknown>;
        return {
          holdSec: num(r.holdSec, 0, 600, 30),
          shrinkSec: num(r.shrinkSec, 1, 300, 20),
          endScale: num(r.endScale, 0, 1, 0.5),
          dps: num(r.dps, 0, 200, 5),
        };
      });
    }
  }

  protected buyAnytime(): boolean {
    return true;
  }

  protected canBuyNow(sessionId: string): boolean {
    // Loot-and-upgrade loop: the buy menu is open any time you are alive.
    if (this.freeShop) return true;
    const p = this.state.players.get(sessionId);
    return !!p && p.isAlive && (this.state.phase === 'countdown' || this.state.phase === 'playing');
  }

  /** Teams in the order they were wiped out (first out = last place). */
  private eliminationOrder: string[] = [];

  protected isRankedRoom(): boolean {
    return this.state.modeTag === 'battleroyale_ranked';
  }

  /** Full room (3 teams of 2) starts at once; otherwise start with whoever is here once the fill wait ends. */
  protected lobbyReady(minToStart: number, dtMs: number): boolean {
    const n = this.state.players.size;
    if (n >= 6) return true;
    if (n < minToStart) {
      this.fillWaitedMs = 0;
      return false;
    }
    this.fillWaitedMs += dtMs;
    return this.fillWaitedMs >= this.queueFillMs;
  }

  /**
   * Fit teams to who actually queued: 5-6 players → 2v2v2, 3-4 → 1v1v1 (4th joins a team),
   * 2 → 1v1. Party members are kept together.
   */
  private rebalanceTeams() {
    const players = Array.from(this.state.players.values());
    const n = players.length;
    const teamCount = n >= 3 ? 3 : 2;
    const roles = TEAMS.slice(0, teamCount);
    const groups = new Map<string, typeof players>();
    for (const p of players) {
      const key = this.partyIdBySession.get(p.sessionId) ?? `solo:${p.sessionId}`;
      const g = groups.get(key) ?? [];
      g.push(p);
      groups.set(key, g);
    }
    const sizes = new Map<string, number>(roles.map((r) => [r, 0]));
    const ordered = Array.from(groups.values()).sort((a, b) => b.length - a.length);
    for (const g of ordered) {
      // Biggest groups first into the emptiest team; split a group only if it cannot fit.
      for (const p of g) {
        const role = roles
          .filter((r) => (sizes.get(r) ?? 0) < this.maxPlayersPerTeam)
          .sort((x, y) => (sizes.get(x) ?? 0) - (sizes.get(y) ?? 0))[0] ?? roles[0]!;
        p.role = role as typeof p.role;
        sizes.set(role, (sizes.get(role) ?? 0) + 1);
      }
    }
    this.matchPlayers = Math.max(2, Math.min(6, n));
    this.systemMessage(
      teamCount === 2 ? 'Not enough players for three teams — playing 1v1.' : n <= 4 ? 'Playing 1v1v1 — the zone is smaller for fewer players.' : 'Playing 2v2v2!'
    );
  }

  /** Smaller lobbies also play faster: 0.7x (2 players) → 1x (full). */
  private timeScale(): number {
    return 0.6 + 0.4 * this.sizeScale();
  }

  private effectiveLootTarget(): number {
    return Math.ceil(this.lootTarget * Math.max(0.4, this.matchPlayers / 6));
  }

  /** 0.5 (2 players) → 1.0 (full 6): smaller arenas for smaller lobbies. */
  private sizeScale(): number {
    return 0.5 + 0.5 * Math.min(1, Math.max(0, (this.matchPlayers - 2) / 4));
  }

  protected startMatch() {
    this.fillWaitedMs = 0;
    this.rebalanceTeams();
    this.eliminationOrder = [];
    this.state.scoreC = 0;
    this.resetZoneAndLoot();
    super.startMatch();
  }

  protected teamRoles(): string[] {
    return [...TEAMS];
  }

  protected tickPlaying(dtMs: number) {
    if (this.state.matchTimeRemainingMs - dtMs <= 0 && this.matchRunning()) {
      // Time is up: most survivors wins, then most kills as the tiebreak.
      this.endRound(this.leadingTeam());
      return;
    }
    super.tickPlaying(dtMs);
    if (!this.matchRunning()) return;
    if (!this.zoneReady) this.initZone();
    this.tickZone(dtMs);
    this.tickLoot(dtMs);
    this.tickContracts();
    this.state.teamsAlive = this.teamsStanding().length;
  }

  private resetZoneAndLoot() {
    this.zoneReady = false;
    this.zoneIdx = -1;
    this.zoneElapsedMs = 0;
    this.lootClock = 0;
    this.contracts.clear();
    this.lootPicked.clear();
    while (this.state.loot.length > 0) this.state.loot.pop();
    this.state.zoneRadius = 0;
    this.state.zoneTargetRadius = 0;
    this.state.zonePhase = 0;
    this.state.zoneShrinking = false;
    this.state.zoneDamagePerSec = 0;
  }

  private initZone() {
    // Cover the arena and every team's spawn at the start, like the first Warzone circle.
    const first = firstZone(this.worldBounds, [...this.teamASpawns, ...this.teamBSpawns, ...this.teamCSpawns]);
    this.state.zoneX = first.x;
    this.state.zoneY = first.y;
    this.zoneStartRadius = first.radius;
    this.state.zoneRadius = this.zoneStartRadius;
    this.state.zoneTargetRadius = this.zoneStartRadius;
    this.zoneFromRadius = this.zoneStartRadius;
    this.zoneToRadius = this.zoneStartRadius;
    this.zoneIdx = -1;
    this.state.zoneTimerMs = (this.zonePhases[0]?.holdSec ?? 60) * 1000 * this.timeScale();
    this.zoneElapsedMs = 0;
    this.zoneReady = true;
    this.seedContracts();
    this.systemMessage('The death zone will start closing soon. Loot crates, buy upgrades, and stay inside!');
  }

  private tickZone(dtMs: number) {
    const st = this.state;
    const phase = this.zoneIdx >= 0 ? this.zonePhases[this.zoneIdx] : undefined;
    st.zoneTimerMs = Math.max(0, st.zoneTimerMs - dtMs);

    if (!st.zoneShrinking) {
      // Holding: when the timer ends, begin the next phase's shrink.
      if (st.zoneTimerMs <= 0) {
        const next = this.zoneIdx + 1;
        const np = this.zonePhases[next];
        if (np) {
          this.zoneIdx = next;
          st.zonePhase = next + 1;
          this.zoneFromRadius = st.zoneRadius;
          this.zoneToRadius = this.zoneStartRadius * np.endScale * this.sizeScale();
          st.zoneTargetRadius = this.zoneToRadius;
          st.zoneShrinking = true;
          this.zoneElapsedMs = 0;
          st.zoneTimerMs = np.shrinkSec * 1000 * this.timeScale();
          st.zoneDamagePerSec = np.dps;
          this.systemMessage(`Zone ${st.zonePhase} is closing! Get inside the circle.`);
          this.onZonePhaseStart();
        }
      }
    } else {
      this.zoneElapsedMs += dtMs;
      const total = Math.max(1, (phase?.shrinkSec ?? 1) * 1000 * this.timeScale());
      const t = Math.min(1, this.zoneElapsedMs / total);
      st.zoneRadius = this.zoneFromRadius + (this.zoneToRadius - this.zoneFromRadius) * t;
      if (t >= 1) {
        st.zoneShrinking = false;
        const nextHold = this.zonePhases[this.zoneIdx + 1]?.holdSec ?? 0;
        st.zoneTimerMs = nextHold * 1000 * this.timeScale();
      }
    }

    // Damage everyone alive outside the circle.
    if (st.zoneDamagePerSec > 0) {
      const r2 = st.zoneRadius * st.zoneRadius;
      const dmg = (st.zoneDamagePerSec * dtMs) / 1000;
      for (const p of Array.from(st.players.values())) {
        if (!p.isAlive) continue;
        const dx = p.x - st.zoneX;
        const dy = p.y - st.zoneY;
        if (dx * dx + dy * dy > r2) this.damagePlayer(p, dmg);
      }
    }
  }

  private onZonePhaseStart() {
    // Survive-a-zone contracts complete when the next zone starts closing.
    for (const [sid, list] of this.contracts) {
      const p = this.state.players.get(sid);
      if (!p || !p.isAlive) continue;
      for (const c of list) if (c.kind === 'survive_phase' && !c.done) this.completeContract(p.sessionId, c);
    }
  }

  // ── Loot ──────────────────────────────────────────────────────────────
  private randomLootSpot(): { x: number; y: number; z: number } | null {
    const pads = Array.from(this.state.platforms).filter(
      (pl) => pl.kind === 'solid' && pl.width >= 1.5 && pl.depth >= 1.5
    );
    if (!pads.length) return null;
    for (let tries = 0; tries < 12; tries += 1) {
      const pl = pads[Math.floor(Math.random() * pads.length)]!;
      const x = pl.x + (Math.random() - 0.5) * pl.width * 0.7;
      const y = pl.y + (Math.random() - 0.5) * pl.depth * 0.7;
      const dx = x - this.state.zoneX;
      const dy = y - this.state.zoneY;
      if (dx * dx + dy * dy < this.state.zoneRadius * this.state.zoneRadius * 0.9) {
        return { x, y, z: pl.z + 0.6 };
      }
    }
    return null;
  }

  private spawnCrate() {
    const spot = this.randomLootSpot();
    if (!spot) return;
    const crate = new LootCrateState();
    crate.id = `loot-${(this.lootSeq += 1)}`;
    crate.x = spot.x;
    crate.y = spot.y;
    crate.z = spot.z;
    const roll = Math.random();
    // Later zones drop richer crates.
    const tier = 1 + Math.max(0, this.zoneIdx) * 0.35;
    if (roll < 0.62) {
      crate.kind = 'credits';
      crate.amount = Math.round((120 + Math.random() * 180) * tier);
    } else if (roll < 0.85) {
      crate.kind = 'armor';
      crate.amount = Math.round(25 + Math.random() * 25);
    } else {
      crate.kind = 'heal';
      crate.amount = Math.round(30 + Math.random() * 30);
    }
    this.state.loot.push(crate);
  }

  private tickLoot(dtMs: number) {
    this.lootClock += dtMs;
    if (this.state.loot.length < this.effectiveLootTarget() && this.lootClock >= (this.state.loot.length === 0 ? 0 : this.lootRespawnMs / 4)) {
      this.lootClock = 0;
      // First fill is instant-ish so the opening drop feels full.
      const burst = this.zoneIdx < 0 && this.state.zoneTimerMs > 0 ? 4 : 1;
      for (let i = 0; i < burst && this.state.loot.length < this.effectiveLootTarget(); i += 1) this.spawnCrate();
    }
    // Collect.
    const pickRadius2 = 1.6 * 1.6;
    for (let i = this.state.loot.length - 1; i >= 0; i -= 1) {
      const c = this.state.loot[i]!;
      // Crates outside the zone are lost.
      const zx = c.x - this.state.zoneX;
      const zy = c.y - this.state.zoneY;
      if (zx * zx + zy * zy > this.state.zoneRadius * this.state.zoneRadius) {
        this.state.loot.splice(i, 1);
        continue;
      }
      for (const p of this.state.players.values()) {
        if (!p.isAlive) continue;
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        // The case sits 0.6 below its stored height; never reach through a floor.
        if (dx * dx + dy * dy > pickRadius2 || Math.abs(p.z - (c.z - 0.6)) > 2.2) continue;
        // Players open cases with the interact key; bots have no key to press.
        if (this.clients.getById(p.sessionId) && !this.latestInputs.get(p.sessionId)?.interactPressed) continue;
        if (c.kind === 'credits') p.credits = (p.credits || 0) + c.amount;
        else if (c.kind === 'armor') p.shieldHp = Math.min(150, (p.shieldHp || 0) + c.amount);
        else p.health = Math.min(p.health + c.amount, this.maxHealthOf(p));
        this.lootPicked.set(p.sessionId, (this.lootPicked.get(p.sessionId) ?? 0) + 1);
        this.clients.getById(p.sessionId)?.send('lootPicked', { kind: c.kind, amount: c.amount });
        this.state.loot.splice(i, 1);
        break;
      }
    }
  }

  private maxHealthOf(p: { health: number }): number {
    // Health ceiling comes from the sim's ability stats; fall back to a generous cap.
    return Math.max(100, p.health);
  }

  // ── Contracts (missions) ──────────────────────────────────────────────
  private seedContracts() {
    if (!this.contractsOn) return;
    for (const p of this.state.players.values()) {
      this.contracts.set(p.sessionId, [
        { id: 'kills', label: 'Get 1 elimination', reward: 250, done: false, kind: 'kills', target: 1 },
        { id: 'loot', label: 'Open 3 loot crates', reward: 200, done: false, kind: 'loot', target: 3 },
        { id: 'zone', label: 'Survive until the next zone closes', reward: 300, done: false, kind: 'survive_phase', target: 1 },
      ]);
      this.sendContracts(p.sessionId);
    }
  }

  private tickContracts() {
    if (!this.contractsOn) return;
    for (const [sid, list] of this.contracts) {
      const p = this.state.players.get(sid);
      if (!p) continue;
      for (const c of list) {
        if (c.done) continue;
        if (c.kind === 'kills' && p.kills >= c.target) this.completeContract(sid, c);
        else if (c.kind === 'loot' && (this.lootPicked.get(sid) ?? 0) >= c.target) this.completeContract(sid, c);
      }
    }
  }

  private completeContract(sessionId: string, c: Contract) {
    if (c.done) return;
    c.done = true;
    const p = this.state.players.get(sessionId);
    if (p) p.credits = (p.credits || 0) + c.reward;
    this.clients.getById(sessionId)?.send('contractDone', { id: c.id, label: c.label, reward: c.reward });
    this.sendContracts(sessionId);
  }

  private sendContracts(sessionId: string) {
    const list = this.contracts.get(sessionId) ?? [];
    this.clients.getById(sessionId)?.send('contracts', list.map((c) => ({ id: c.id, label: c.label, reward: c.reward, done: c.done })));
  }

  private matchRunning(): boolean {
    return this.state.phase === 'playing';
  }

  private populatedTeams(): string[] {
    const players = Array.from(this.state.players.values());
    return TEAMS.filter((t) => players.some((p) => p.role === t));
  }

  private teamsStanding(): string[] {
    return this.populatedTeams().filter((t) => this.countAlive(t) > 0);
  }

  private leadingTeam(): string {
    const players = Array.from(this.state.players.values());
    const ranked = this.populatedTeams().map((t) => ({
      team: t,
      alive: this.countAlive(t),
      kills: players.filter((p) => p.role === t).reduce((s, p) => s + p.kills, 0),
    }));
    ranked.sort((a, b) => b.alive - a.alive || b.kills - a.kills);
    return ranked[0]?.team ?? 'team_a';
  }

  /** Bots drift back into the safe zone before looking elsewhere. */
  protected botObjective(bot: PlayerState): { x: number; y: number } | null {
    const { zoneX, zoneY, zoneRadius } = this.state;
    if (zoneRadius > 0 && Math.hypot(bot.x - zoneX, bot.y - zoneY) > zoneRadius * 0.7) return { x: zoneX, y: zoneY };
    return null;
  }

  protected checkRoundEnd() {
    if (this.hasDummyBots()) return;
    const populated = this.populatedTeams();
    // Record fresh eliminations in order (a team with members and nobody alive).
    for (const t of populated) {
      if (this.countAlive(t) === 0 && !this.eliminationOrder.includes(t)) {
        this.eliminationOrder.push(t);
      }
    }
    // Solo / single-team testing never ends the match on its own.
    if (populated.length < 2) return;
    const standing = this.teamsStanding();
    if (standing.length === 1) {
      this.endRound(standing[0]!);
    } else if (standing.length === 0) {
      // Everyone fell on the same tick: the last team recorded out wins.
      this.endRound(this.eliminationOrder[this.eliminationOrder.length - 1] ?? 'team_a');
    }
  }

  protected endRound(winner: string) {
    if (this.state.phase === 'results') return;
    if (winner === 'team_a') this.state.scoreA = 1;
    else if (winner === 'team_b') this.state.scoreB = 1;
    else this.state.scoreC = 1;
    this.finishMatch(winner);
  }

  /**
   * 1 = winner. Teams still standing at the end (timeout) rank by survivors then kills;
   * eliminated teams rank by reverse elimination order (last one out = best of the rest).
   */
  private placementOf(team: string, winner: string): number {
    if (team === winner) return 1;
    const players = Array.from(this.state.players.values());
    const survivors = this.populatedTeams()
      .filter((t) => t !== winner && !this.eliminationOrder.includes(t))
      .map((t) => ({
        t,
        alive: this.countAlive(t),
        kills: players.filter((p) => p.role === t).reduce((n, p) => n + p.kills, 0),
      }))
      .sort((x, y) => y.alive - x.alive || y.kills - x.kills)
      .map((x) => x.t);
    const eliminated = this.eliminationOrder.filter((t) => t !== winner).reverse();
    const order = [...survivors, ...eliminated];
    const idx = order.indexOf(team);
    return idx < 0 ? 3 : Math.min(3, 2 + idx);
  }

  private avgOtherKp(role: string): number {
    const others = Array.from(this.state.players.values()).filter((p) => p.role !== role);
    if (!others.length) return KP_DEFAULT;
    return others.reduce((s, p) => s + (typeof p.kp === 'number' ? p.kp : KP_DEFAULT), 0) / others.length;
  }

  protected async reportRewards(matchWinner: string) {
    const matchId = this.state.matchId || `${this.roomId}-${Date.now()}`;
    this.state.matchId = matchId;
    this.flushMatchLog(false);
    const ranked = this.state.modeTag === 'battleroyale_ranked';
    const players = Array.from(this.state.players.values()).map((p) => ({
      userId: p.userId,
      role: p.role,
      isAlive: p.isAlive,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      placement: this.placementOf(p.role, matchWinner),
      opponentAvgKp: this.avgOtherKp(p.role),
    }));

    const awards = await reportMatchResults({
      matchId,
      mode: ranked ? 'battleroyale_ranked' : 'battleroyale',
      winnerRole: matchWinner,
      queue: ranked ? 'ranked' : 'casual',
      room: { scoreA: this.state.scoreA, scoreB: this.state.scoreB },
      players,
    } as Parameters<typeof reportMatchResults>[0]);

    if (awards) {
      applyAwardsByUserId(this.state.players.values(), awards.players);
      this.state.rewardsReady = true;
      return;
    }
    for (const player of this.state.players.values()) {
      const reward = DISPLAY_COMPETITIVE_REWARDS[player.role === matchWinner ? 'win' : 'loss'];
      player.xpEarned = reward.xp;
      player.vpEarned = reward.vp;
      player.kpDelta = 0;
    }
    this.state.rewardsReady = false;
  }
}
