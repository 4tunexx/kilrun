import { fixedStep } from '../sim/fixed-step.js';
import { testShopPool } from '../../../shared/weapon-pack.js';
import { Client, Room } from 'colyseus';
import { PlayerState, PlatformState, RoomState, type PlayerRole } from '../schema/RoomState.js';
import type { CustomMoveDef } from '../../../shared/custom-moves.js';
import { PadSpatialIndex } from '../../../shared/platform-spatial.js';
import {
  createFromBlueprints,
  createObstaclesFromBlueprints,
  type ObstacleBlueprint,
  type PlatformBlueprint,
} from '../sim/platforms.js';
import { SolidFxHost } from '../sim/solid-fx-host.js';
import { ReactiveHost } from '../sim/reactive-host.js';
import {
  COMPETITIVE_MIN_PLAYERS_TO_START,
  LOBBY_COUNTDOWN_MS,
  OBSTACLE_DAMAGE,
  OBSTACLE_HIT_COOLDOWN_MS,
  PLAYER_RADIUS,
  SPAWN_Z,
  TICK_DT_MS,
  VOID_Z,
  WORLD_HEIGHT,
  resolveWallJumpEnabled,
} from '../sim/constants.js';
import {
  applyMovement,
  createSimScratch,
  DEFAULT_WORLD_BOUNDS,
  defaultInput,
  sanitizeInput,
  type MovementPhysicsOpts,
  type PlayerInput,
  type PlayerSimScratch,
  type WorldBounds,
} from '../sim/movement.js';
import {
  applyPlatformCarry,
  tickMovingPlatforms,
  type PlatformDelta,
  type PlatformMotionState,
} from '../sim/moving-platforms.js';
import { isPlayerHitByObstacle } from '../sim/collision.js';
import {
  applyLoadoutToPlayer,
  sanitizeWeaponCombat,
  applySanitizedWeaponToPlayer,
  refillAmmo,
  rememberWeapon,
  restoreWeapon,
  tryStartReload,
  finishReloadIfDue,
  tryConsumeShotAmmo,
} from '../sim/loadout.js';
import {
  effectiveWeaponCone,
  shooterAccuracy,
  isTargetHitByPellet,
  pelletAimOffsets,
  takeHeavyPunch,
  weaponPelletCount,
  weaponPelletDamage,
} from '../sim/weapon-combat.js';
import { fetchTrustedLoadout } from '../trusted-loadout.js';
import { applyAbilityStatsToPlayer, getMaxHealth, getMaxEnergyFor } from '../sim/ability-stats.js';
import { refreshPlayerAbilitiesFromTrustedLoadout } from '../sim/refresh-abilities.js';
import {
  activateAbility,
  applyAbilityLevelsToPlayer,
  isBerserkActive,
  tickActiveAbilityTimers,
} from '../sim/active-abilities.js';
import { getBurstEffectStatsByKey } from '../../../shared/ability-progression.js';
import { takeSlamImpact, slamDamageTo } from '../sim/slam.js';
import { powersEnabled } from '../../../shared/power-rules.js';
import { applyPowerUp } from '../sim/power-ups.js';
import {
  afterPowerupDamage,
  initPlayerPowerups,
  powerupAdjustDamage,
  startRoundPowerups,
  tickPowerupAuras,
  usePowerupSlot,
  type PowerupWorld,
} from '../sim/powerups.js';
import { avoidHazards, BOT_SKILLS, newBotMemory, planBot, type BotMemory, type BotSkill, type Lead, type Noise } from '../sim/bot-brain.js';
import { canSee } from '../../../shared/line-of-sight.js';
import { buildPadNavGraph, type NavGraph } from '../sim/horde-nav.js';
import { assignCompetitiveColor } from '../lib/body-colors.js';
import { HeldSeats, listWhileSeatsFree } from '../lib/seats.js';
import { shiftStartingCredits } from '../lib/credits.js';
import { broadcastKillFeed } from '../../../shared/kill-feed.js';
import {
  authenticateJoin,
  claimsFromAuth,
  type GameJoinClaims,
} from '../join-token.js';
import {
  applyAwardsByUserId,
  displayCompetitiveOutcome,
  DISPLAY_COMPETITIVE_REWARDS,
  reportMatchResults,
} from '../match-report.js';
import { fetchActiveMapPayload } from '../active-map.js';
import { RoomPluginRuntime } from '../plugin-runtime.js';
import { mergeShopPool } from '../plugin-catalog.js';
import { pluginRoomModeTag, publishedMapModeKey } from '../../../shared/plugin-source.js';
import { ensurePowerDefinitionsLoaded } from '../power-defs.js';
import {
  detectPlayerCommand,
  detectStaffMention,
  reportChatFlag,
  sanitizeChatText,
} from '../lib/chat.js';
import { handleEmotes, publishSurvival, resetShowTally, tallyDamage, tallySurvival } from '../lib/match-show.js';
import { RESULTS_MS } from '../../../shared/mvp.js';
import { reportAdminBan } from '../lib/admin-actions.js';
import { reportMatchAbandon } from '../lib/match-abandon.js';
import { mergeModeRules } from '../../../shared/mode-rules.js';
import { pluginModeRules } from '../mode-rules-registry.js';
import { MatchLogger, ReportLimiter, postToHub } from '../lib/match-log.js';
import { TriggerZones } from '../sim/trigger-zones.js';
import {
  buildCtfState,
  ctfWinner,
  sanitizeCtfFlag,
  stepCtf,
  type CtfFlagDef,
  type CtfFlagState,
} from '../../../shared/ctf.js';
import {
  hillScoreWinner,
  newControlPointState,
  sanitizeControlPoint,
  stepControlPoint,
  type ControlPointDef,
  type ControlPointState,
} from '../../../shared/control-point.js';
import { killLeader, killLimitWinner, normalizeKillLimit, type TeamKills } from '../../../shared/kill-limit.js';
import {
  PULSAR_CHECK_MS,
  PULSAR_CLOSE_CODE,
  PulsarMissCounter,
  fetchPulsarOnline,
  pulsarWatchConfigured,
} from '../lib/pulsar-watch.js';

/** Reconnection window for an unexpected disconnect mid-match — long enough
 * to restart a crashed client, short enough the team isn't stuck shorthanded. */
const RECONNECT_WINDOW_SEC = 120;

/** The spawn point with the most room around it; `preferred` settles ties. */
function safestSpawn<T extends { x: number; y: number }>(
  list: T[],
  others: { x: number; y: number }[],
  preferred: number
): T | undefined {
  let best = list[preferred] ?? list[0];
  let room = -1;
  for (let i = 0; i < list.length; i += 1) {
    const spot = list[(preferred + i) % list.length]!;
    const gap = Math.min(1e9, ...others.map((o) => Math.hypot(o.x - spot.x, o.y - spot.y)));
    if (gap > room) {
      room = gap;
      best = spot;
    }
  }
  return best;
}

const KP_DEFAULT = 1000;

interface JoinOptions {
  token?: string;
  userId?: string;
  steamId?: string;
  username?: string;
  avatarUrl?: string;
  isAdmin?: boolean;
  /** Admin OR moderator — eligible for the reserved staff join seat. */
  isStaff?: boolean;
  kp?: number;
  /** Premium / VIP — required for competitive_ranked (unless free week client flag). */
  isPremium?: boolean;
  /** Hub-granted Ranked access (Premium or free Ranked week). */
  rankedAccess?: boolean;
  /** Matchmaking bracket — tier name or `open`. */
  rankKey?: string;
  mmWaitSec?: number;
  minSameRankPlayers?: number;
  equippedSkinsJson?: string;
  loadoutToken?: string;
  weaponCombat?: {
    kind?: string;
    range?: number;
    damage?: number;
    cooldownMs?: number;
    coneRadians?: number;
  };
  /** Clan Wars: explicit team seat request so both clan lobbies land on
   * opposite sides instead of the default join-order balancing. Ignored
   * (falls back to balance) if that side is already full. */
  teamRequest?: 'team_a' | 'team_b';
  /** Clan Wars: ClanLobby id the joining player belongs to — recorded so the
   * final match-result report can attribute team_a/team_b to a clan. */
  clanLobbyId?: string;
  /** Party id: party members are seated on the same team when it has room. */
  partyId?: string;
}

export interface TestBotCfg {
  id: string;
  weaponId: string;
  behavior: 'stand' | 'strafe' | 'chase' | 'shoot';
  hostile: boolean;
  owner: string;
  home: { x: number; y: number; z: number };
  diedAt: number;
  /** A team-filling bot that plays the match: hunts enemies and stays dead until the next round. */
  match?: boolean;
  memory?: BotMemory;
}

const BOT_WEAPONS = ['pack_ar_4', 'pack_smg_2', 'pack_shotgun_2', 'pack_pistol_3'];
const MAX_TEST_BOTS = 11;
const HUNT_AFTER_MS = 14_000;

interface SpawnPoint {
  x: number;
  y: number;
  z: number;
}

interface CompetitiveModeSettings {
  warmupSec?: number;
  buyTimeSec?: number;
  roundTimeSec?: number;
  roundCount?: number;
  overtimeSec?: number;
  maxPlayersPerTeam?: number;
  friendlyFire?: boolean;
  respawnInRound?: boolean;
  /** Team Deathmatch: first team to this many kills wins the round (0 = off). */
  killLimit?: number;
  /** King of the Hill: first team to this many hill points wins the round (0 = off). */
  hillScoreLimit?: number;
  /** Capture the Flag: first team to this many captures wins the round (0 = off). */
  flagCaptureLimit?: number;
}

interface PushPayloadSim {
  railId: string;
  blockId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  t: number;
  pushStrength: number;
  pushRadius: number;
  winEpsilon: number;
}

interface ButtonZone {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  activatesObstacleIds: string[];
  holdMs: number;
  cooldownMs: number;
}

interface ActionZone extends ButtonZone {
  trigger: 'proximity' | 'interact' | 'collide' | 'always';
}

interface TeleportZone {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  cooldownMs: number;
}

/** The MVP show, then the results. */
const RESULTS_DISPLAY_MS = RESULTS_MS;
const ROUND_COUNTDOWN_MS = 4000;
const MAX_ROUNDS = 6;
const ROUND_TIME_MS = 120_000;
const DEFAULT_MM_WAIT_MS = 12_000;
const DEFAULT_MIN_SAME_RANK = 4;
/** @timeout / @surrender player commands. */
const MAX_TIMEOUTS_PER_TEAM = 3;
const TIMEOUT_DURATION_MS = 60_000;
const SURRENDER_VOTE_DURATION_MS = 30_000;

/**
 * Competitive 4v4 — best of 6 rounds (first to 4). Team elimination via hitscan.
 * Match rewards / KP are posted to Next.js via reportMatchResults when the match ends.
 */
export class CompetitiveRoom extends Room<RoomState> {
  /** Base capacity (maxPlayersPerTeam * 2) + 1 reserved staff-only seat —
   * see the `claims.isStaff` guard in onJoin. */
  maxClients = 9;

  protected latestInputs = new Map<string, PlayerInput>();
  private simScratch = new Map<string, PlayerSimScratch>();
  private padIndex = new PadSpatialIndex<PlatformState>();
  private solidFx = new SolidFxHost();
  /** Reaction-material props (break / explode / burn / shove). */
  private reactive = new ReactiveHost({
    players: () => this.state.players.values(),
    damagePlayer: (p, amount) => this.damagePlayer(p, amount),
    knockPlayer: (p, fromX, fromY, force) => {
      const sc = this.simScratch.get(p.sessionId);
      const dx = p.x - fromX;
      const dy = p.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      if (sc) {
        sc.velX += (dx / len) * force;
        sc.velY += (dy / len) * force;
      }
      p.vz = Math.max(p.vz, force * 0.55);
    },
    onPadsMoved: () => this.padIndex.rebuild(this.state.platforms),
    broadcast: (type, payload) => this.broadcast(type, payload),
  });

  protected minPlayersToStart = COMPETITIVE_MIN_PLAYERS_TO_START;
  private lastObstacleHitAt = new Map<string, number>();
  private lastShotAt = new Map<string, number>();
  private lastAbilityRefreshAt = new Map<string, number>();
  /** Edge-detects shootPressed for semi/bolt fire modes — see the fire loop
   *  below. Without this, weaponFireMode was stored/synced but never
   *  actually enforced: holding the trigger fired a "semi-auto" or
   *  "bolt-action" weapon exactly as fast as the cooldown allowed, i.e.
   *  full-auto regardless of the declared mode. */
  private wasShootHeld = new Map<string, boolean>();
  private resultsElapsedMs = 0;
  protected worldBounds: WorldBounds = { ...DEFAULT_WORLD_BOUNDS };
  private hostSessionId: string | null = null;
  private customMapLoaded = false;
  /** Practice rooms set false — never load/replace with published MAIN. */
  protected usePublishedActiveMap = true;
  /** Test play: every weapon, skin and power-up is free at any time. */
  protected freeShop = false;
  private mapPlugins = new RoomPluginRuntime();
  private adminSessions = new Set<string>();
  /** Admin OR moderator sessions — eligible for the reserved staff join seat. */
  private staffSessions = new Set<string>();
  private lastChatAt = new Map<string, number>();
  /** sessionId → mute expiry ms (Date.now()-based). */
  private mutedUntil = new Map<string, number>();
  /** sessionId → Steam64 ID. Deliberately NOT a schema field — PlayerState
   * syncs to every client in the room, and Steam IDs are admin-only info
   * (see adminGetPlayerSteamId, used by the website's Live Matches panel). */
  private steamIdBySession = new Map<string, string>();
  /** Player-facing @timeout / @surrender — see handle*Command below. */
  private teamTimeoutsUsed = new Map<string, number>();
  private teamTimeoutResumeAt: number | null = null;
  private surrenderVote: {
    team: string;
    yes: Set<string>;
    no: Set<string>;
    startedAt: number;
  } | null = null;

  protected teamASpawns: SpawnPoint[] = [];
  protected teamBSpawns: SpawnPoint[] = [];
  /** Battle Royale only (3rd team). Empty for Competitive. */
  protected teamCSpawns: SpawnPoint[] = [];
  private betweenRounds = false;
  private betweenRoundMs = 0;
  private matchStarted = false;
  private overtimeApplied = false;
  private pushPayloads: PushPayloadSim[] = [];
  private pushWinPending: 'team_a' | 'team_b' | null = null;
  private platformMotion = new Map<string, PlatformMotionState>();
  private matchElapsedMs = 0;

  private rankKey = 'open';
  private mmWaitMs = DEFAULT_MM_WAIT_MS;
  private minSameRank = DEFAULT_MIN_SAME_RANK;
  protected lobbyElapsedMs = 0;
  private openedToAll = false;
  private lobbyCountdownMs = LOBBY_COUNTDOWN_MS;
  private roundCountdownMs = ROUND_COUNTDOWN_MS;
  protected roundTimeMs = ROUND_TIME_MS;
  protected maxRounds = MAX_ROUNDS;
  private buyTimeMs = 0;
  private overtimeMs = 60_000;
  protected maxPlayersPerTeam = 3;
  /** Modes whose team size is part of their name ignore the map's setting. */
  protected fixedTeamSize = false;
  /** Clan Wars: lobby ids for team_a / team_b, set from join options when a
   * clan-war client connects. Undefined for normal matchmaking. */
  private clanLobbyIdByTeam: { team_a?: string; team_b?: string } = {};
  protected friendlyFire = false;
  protected respawnInRound = false;
  /** Team Deathmatch kill limit (0 = off) and this round's kills per team. */
  protected killLimit = 0;
  private roundKills: TeamKills = { team_a: 0, team_b: 0 };

  /** King of the Hill: zones from the map, their live state and this round's points. */
  protected hillScoreLimit = 0;
  protected flagCaptureLimit = 0;
  private zones = new TriggerZones();
  private ctfFlags: CtfFlagState[] | null = null;
  private ctfDefs: CtfFlagDef[] = [];
  private roundCaps: TeamKills = { team_a: 0, team_b: 0 };
  private ctfBroadcastMs = 0;

  private loadCtfFlags(raw: unknown): void {
    this.ctfDefs = Array.isArray(raw)
      ? raw.map((r, i) => sanitizeCtfFlag(r, i)).filter((f): f is CtfFlagDef => !!f)
      : [];
    this.resetCtf();
  }

  private resetCtf(): void {
    this.ctfFlags = buildCtfState(this.ctfDefs);
    this.roundCaps = { team_a: 0, team_b: 0 };
    this.ctfBroadcastMs = 0;
  }

  private tickCtf(dtMs: number): void {
    if (!this.ctfFlags) return;
    const players = Array.from(this.state.players.values()).map((p) => ({ id: p.sessionId, team: p.role, x: p.x, y: p.y, z: p.z, alive: p.isAlive }));
    const events = stepCtf(this.ctfFlags, players, this.roundCaps, dtMs);
    for (const e of events) {
      const name = e.by ? this.state.players.get(e.by)?.username ?? '' : '';
      this.broadcast('ctfEvent', { ...e, name });
    }
    const winner = ctfWinner(this.roundCaps, this.flagCaptureLimit);
    if (winner) this.pushWinPending = winner;
    this.ctfBroadcastMs -= dtMs;
    if (events.length || this.ctfBroadcastMs <= 0) {
      this.ctfBroadcastMs = 100;
      this.broadcast('ctf', {
        limit: this.flagCaptureLimit,
        score: this.roundCaps,
        flags: this.ctfFlags.map((f) => ({ id: f.id, team: f.team, status: f.status, x: f.x, y: f.y, z: f.z, carrier: f.carrier })),
      });
    }
  }

  private controlPoints: ControlPointDef[] = [];
  private pointStates: ControlPointState[] = [];
  private roundHill: TeamKills = { team_a: 0, team_b: 0 };
  private hillBroadcastMs = 0;

  private loadControlPoints(raw: unknown): void {
    this.controlPoints = Array.isArray(raw)
      ? raw.map((r, i) => sanitizeControlPoint(r, i)).filter((p): p is ControlPointDef => !!p).slice(0, 8)
      : [];
    this.resetHill();
  }

  private resetHill(): void {
    this.pointStates = this.controlPoints.map(() => newControlPointState());
    this.roundHill = { team_a: 0, team_b: 0 };
    this.hillBroadcastMs = 0;
  }

  private tickControlPoints(dtMs: number): void {
    if (!this.controlPoints.length) return;
    const alive = Array.from(this.state.players.values()).filter((p) => p.isAlive);
    this.controlPoints.forEach((def, i) => {
      const on = { team_a: 0, team_b: 0 };
      for (const p of alive) {
        if (p.role !== 'team_a' && p.role !== 'team_b') continue;
        if (Math.hypot(p.x - def.x, p.y - def.y) <= def.radius && Math.abs(p.z - def.z) <= 4) on[p.role] += 1;
      }
      const gained = stepControlPoint(this.pointStates[i]!, def, on, dtMs / 1000);
      if (gained) this.roundHill[gained.team] += gained.points;
    });
    const winner = hillScoreWinner(this.roundHill, this.hillScoreLimit);
    if (winner) this.pushWinPending = winner;
    this.hillBroadcastMs -= dtMs;
    if (this.hillBroadcastMs <= 0) {
      this.hillBroadcastMs = 250;
      this.broadcast('hill', {
        limit: this.hillScoreLimit,
        score: this.roundHill,
        points: this.controlPoints.map((d, i) => ({ id: d.id, owner: this.pointStates[i]!.owner, v: Math.round(this.pointStates[i]!.v * 100) / 100 })),
      });
    }
  }

  /** Count a kill for the shooter's team and end the round when the limit is hit. */
  private countTeamKill(shooter: PlayerState, victim: PlayerState): void {
    if (this.killLimit <= 0 || this.state.phase !== 'playing') return;
    // Killing a teammate (friendly fire) never scores for the team.
    if (shooter.role === victim.role) return;
    if (shooter.role !== 'team_a' && shooter.role !== 'team_b') return;
    this.roundKills[shooter.role] += 1;
    const winner = killLimitWinner(this.roundKills, this.killLimit);
    if (winner) this.pushWinPending = winner;
  }
  private combatPhysOpts: MovementPhysicsOpts = {};
  private shopItems: Array<{
    id: string;
    kind?: string;
    damage?: number;
    range?: number;
    cooldownMs?: number;
    coneRadians?: number;
    shopPrice?: number;
    textureUrl?: string;
    modelUrl?: string;
    fireMode?: string;
    pellets?: number;
    adsZoomFov?: number;
    adsConeScale?: number;
    hipfireConeScale?: number;
    magSize?: number;
    reserveAmmo?: number;
    reloadMs?: number;
    enabled?: boolean;
    modes?: string[];
  }> = [];
  private shopPowerUps: Array<{
    id: string;
    shopPrice?: number;
    effect?: string;
    enabled?: boolean;
    modes?: string[];
  }> = [];
  private shopSkins: Array<{
    id: string;
    shopPrice?: number;
    textureUrl?: string;
    enabled?: boolean;
    modes?: string[];
  }> = [];
  private startingCredits = 500;
  private creditsPerKill = 75;
  private customButtons: ButtonZone[] = [];
  private customActions: ActionZone[] = [];
  private customTeleports: TeleportZone[] = [];
  private buttonArmRemaining = new Map<string, number>();
  private lastButtonPressAt = new Map<string, number>();
  private lastTeleportAt = new Map<string, number>();

  onCreate(options: JoinOptions = {}) {
    this.setState(new RoomState());
    // Match state stream to the sim tick (30 Hz) for smooth movement.
    this.setPatchRate(TICK_DT_MS);
    const named = String((this as unknown as { roomName?: string }).roomName ?? '');
    this.state.modeTag = pluginRoomModeTag(named, 'competitive');

    this.rankKey =
      typeof options.rankKey === 'string' && options.rankKey.trim()
        ? options.rankKey.trim()
        : 'open';
    if (typeof options.mmWaitSec === 'number' && options.mmWaitSec > 0) {
      this.mmWaitMs = Math.max(3000, options.mmWaitSec * 1000);
    }
    if (typeof options.minSameRankPlayers === 'number' && options.minSameRankPlayers > 0) {
      this.minSameRank = Math.max(2, Math.floor(options.minSameRankPlayers));
    }

    if (this.isRankedRoom()) {
      this.setMetadata({ rankKey: this.rankKey });
      if (pulsarWatchConfigured()) {
        this.clock.setInterval(() => void this.checkPulsar(), PULSAR_CHECK_MS);
      }
    }

    this.state.platforms.push(
      ...createFromBlueprints([
        { x: 0, y: 0, z: 0, width: 18, depth: 22, kind: 'solid', height: 0.25, topOnly: true },
      ])
    );
    this.padIndex.rebuild(this.state.platforms);
    // Default arena is centered at origin — Deathrun's [0,W]×[0,H] clamp would
    // shove team spawns into a corner. Custom maps override via loadCustomMap.
    this.worldBounds = { minX: -12, maxX: 12, minY: -12, maxY: 12 };
    this.teamASpawns = [
      { x: -6, y: -3, z: 0.5 },
      { x: -6, y: -1, z: 0.5 },
      { x: -6, y: 1, z: 0.5 },
      { x: -6, y: 3, z: 0.5 },
    ];
    this.teamBSpawns = [
      { x: 6, y: -3, z: 0.5 },
      { x: 6, y: -1, z: 0.5 },
      { x: 6, y: 1, z: 0.5 },
      { x: 6, y: 3, z: 0.5 },
    ];

    this.onMessage('input', (client, input: unknown) => {
      if (!this.state.players.get(client.sessionId)) return;
      this.latestInputs.set(client.sessionId, {
        ...defaultInput(),
        ...this.latestInputs.get(client.sessionId),
        ...sanitizeInput(input),
      });
    });

    this.registerTestBotMessages();

    this.onMessage('forceStart', (client) => {
      if (this.state.phase !== 'lobby') return;
      if (!this.adminSessions.has(client.sessionId)) return;
      // Admin can launch even alone — skip matchmaking wait.
      this.state.phase = 'countdown';
      this.state.countdownMs = this.lobbyCountdownMs;
      console.log(
        `[CompetitiveRoom] admin forceStart (${this.state.players.size} player(s))`
      );
    });

    this.onMessage('buyWeapon', (client, preset: {
      itemId?: string;
      kind?: string;
      damage?: number;
      range?: number;
      cooldownMs?: number;
      coneRadians?: number;
    }) => {
      if (!preset || typeof preset !== 'object') return;
      if (!this.canBuyNow(client.sessionId)) return;
      const buyRemaining = this.matchStarted
        ? this.state.countdownMs - this.roundCountdownMs
        : this.state.countdownMs;
      if (!this.freeShop && buyRemaining <= 0 && !this.buyAnytime()) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      let combatRaw: Record<string, unknown> = { ...preset };
      let price = 0;
      let weaponId = typeof preset.itemId === 'string' ? preset.itemId : '';
      let modelUrl = '';
      const pool: CompetitiveRoom['shopItems'] = this.freeShop ? testShopPool(this.shopItems) : this.shopItems;
      if (pool.length > 0) {
        const hit = weaponId
          ? pool.find((it) => it.id === weaponId && it.enabled !== false)
          : undefined;
        if (!hit) return;
        if (
          !this.freeShop &&
          Array.isArray(hit.modes) &&
          hit.modes.length &&
          !hit.modes.includes('competitive')
        ) {
          return;
        }
        price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
        if (price > 0 && player.credits < price) return;
        combatRaw = {
          kind: hit.kind,
          damage: hit.damage,
          range: hit.range,
          cooldownMs: hit.cooldownMs,
          coneRadians: hit.coneRadians,
          fireMode: hit.fireMode,
          pellets: hit.pellets,
          adsZoomFov: hit.adsZoomFov,
          adsConeScale: hit.adsConeScale,
          hipfireConeScale: hit.hipfireConeScale,
          magSize: hit.magSize,
          reserveAmmo: hit.reserveAmmo,
          reloadMs: hit.reloadMs,
        };
        weaponId = hit.id;
        modelUrl = typeof hit.modelUrl === 'string' ? hit.modelUrl : '';
      } else if (typeof (preset as { modelUrl?: string }).modelUrl === 'string') {
        modelUrl = (preset as { modelUrl?: string }).modelUrl || '';
      }

      const sanitized = sanitizeWeaponCombat(combatRaw);
      if (price > 0) player.credits = Math.max(0, player.credits - price);
      applySanitizedWeaponToPlayer(player, sanitized, { weaponId, modelUrl });
    });

    this.onMessage('reload', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isAlive) return;
      tryStartReload(player, Date.now());
    });

    handleEmotes(this, (sid) => (this.mutedUntil.get(sid) ?? 0) > Date.now());
    this.onMessage(
      'chat',
      (client, payload: { text?: string; scope?: 'all' | 'team' } | undefined) => {
        const player = this.state.players.get(client.sessionId);
        if (!player) return;
        const muteExpiry = this.mutedUntil.get(client.sessionId);
        if (muteExpiry && muteExpiry > Date.now()) return;
        const text = sanitizeChatText(payload?.text);
        if (!text) return;
        const now = Date.now();
        const last = this.lastChatAt.get(client.sessionId) ?? 0;
        if (now - last < 1200) return;
        this.lastChatAt.set(client.sessionId, now);

        const scope: 'all' | 'team' = payload?.scope === 'team' ? 'team' : 'all';
        const msg = {
          sessionId: client.sessionId,
          username: player.username,
          text,
          scope,
          at: now,
        };

        if (scope === 'team') {
          // Team A / Team B — the mode this feature matters most for.
          for (const [sid, target] of this.state.players) {
            if (target.role === player.role) {
              this.clients.getById(sid)?.send('chat', msg);
            }
          }
        } else {
          this.broadcast('chat', msg);
        }

        const mention = detectStaffMention(text);
        if (mention) {
          void reportChatFlag({
            mode: 'competitive',
            roomId: this.roomId,
            username: player.username,
            userId: player.userId,
            text,
            mention,
          });
        }

        const command = detectPlayerCommand(text);
        if (command === 'timeout') this.handleTimeoutCommand(player);
        else if (command === 'surrender') this.handleSurrenderCommand(player);
        else if (command === 'vote_yes') this.handleVoteCommand(player, true);
        else if (command === 'vote_no') this.handleVoteCommand(player, false);
      }
    );

    // Players: report someone, or call an admin. Staff are notified through the website.
    this.onMessage(
      'reportPlayer',
      (client, payload: { targetSessionId?: string; reason?: string; note?: string } | undefined) => {
        const reporter = this.state.players.get(client.sessionId);
        if (!reporter) return;
        if (!this.reportLimiter.allow(reporter.userId)) {
          client.send('reportResult', { ok: false, error: 'Please wait a minute before sending another report.' });
          return;
        }
        const target = payload?.targetSessionId ? this.state.players.get(payload.targetSessionId) : undefined;
        if (target && target.sessionId === reporter.sessionId) return;
        const allowed = ['cheating', 'abuse', 'griefing', 'other', 'call_admin'];
        const reason = allowed.includes(String(payload?.reason)) ? String(payload?.reason) : 'other';
        const note = String(payload?.note ?? '').slice(0, 300);
        this.matchLog().note('report', `${reason}${note ? `: ${note}` : ''}`, reporter.userId, target?.userId);
        void postToHub('report', {
          reporterId: reporter.userId,
          targetUserId: target?.userId ?? null,
          reason,
          note,
          matchId: this.state.matchId || '',
          roomId: this.roomId,
          mode: this.isRankedRoom() ? 'competitive_ranked' : 'competitive',
          phase: this.state.phase,
        }).then((ok) => client.send('reportResult', ok ? { ok: true } : { ok: false, error: 'Could not reach staff right now.' }));
      }
    );

    this.onMessage('adminKick', (client, payload: { targetSessionId?: string } | undefined) => {
      if (!this.adminSessions.has(client.sessionId)) return;
      const targetSessionId = payload?.targetSessionId;
      if (!targetSessionId || targetSessionId === client.sessionId) return;
      this.adminKickPlayer(targetSessionId);
    });

    this.onMessage(
      'adminMute',
      (client, payload: { targetSessionId?: string; minutes?: number } | undefined) => {
        if (!this.adminSessions.has(client.sessionId)) return;
        const targetSessionId = payload?.targetSessionId;
        if (!targetSessionId || targetSessionId === client.sessionId) return;
        this.adminMutePlayer(targetSessionId, payload?.minutes ?? 5);
      }
    );

    this.onMessage(
      'adminBan',
      async (client, payload: { targetSessionId?: string; reason?: string } | undefined) => {
        if (!this.adminSessions.has(client.sessionId)) return;
        const admin = this.state.players.get(client.sessionId);
        const targetSessionId = payload?.targetSessionId;
        if (!admin || !targetSessionId || targetSessionId === client.sessionId) return;
        const result = await this.adminBanPlayer(
          targetSessionId,
          { userId: admin.userId, username: admin.username },
          payload?.reason
        );
        if (!result.ok) {
          console.error('[CompetitiveRoom] adminBan failed:', result.error);
        }
      }
    );

    this.onMessage('abandonMatch', async (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      // Only a genuine mid-match abandon is penalized — leaving from the
      // lobby or after results costs nothing.
      const midMatch = this.state.phase === 'countdown' || this.state.phase === 'playing';
      if (midMatch && !this.freeShop) {
        const result = await reportMatchAbandon(player.userId);
        if (!result.ok) {
          console.error('[CompetitiveRoom] reportMatchAbandon failed:', result.error);
        }
      }
      // Close code 4002 tells GameConnection this was deliberate — no
      // reconnection window, and it clears any stored rejoin token.
      client.leave(4002, 'abandoned');
    });

    this.onMessage('refreshAbilities', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const now = Date.now();
      const last = this.lastAbilityRefreshAt.get(client.sessionId) ?? 0;
      if (now - last < 750) return;
      this.lastAbilityRefreshAt.set(client.sessionId, now);
      if (powersEnabled(this.state.modeTag)) void refreshPlayerAbilitiesFromTrustedLoadout(player);
    });

    this.onMessage('usePowerup', (client, payload: { slot?: number } | undefined) => {
      if (this.state.phase !== 'playing' || this.state.adminPaused) return;
      if (!powersEnabled(this.state.modeTag)) return;
      const player = this.state.players.get(client.sessionId);
      const slot = Number(payload?.slot);
      if (!player || !Number.isInteger(slot) || slot < 0 || slot > 4) return;
      // Practice rooms (free shop) never touch the player's real stock.
      void usePowerupSlot(player, slot, { world: this.powerupWorld(), free: this.freeShop });
    });

    this.onMessage('activateAbility', (client, payload: { ability?: string } | undefined) => {
      // No thunder bolts during the buy time or after the match.
      if (this.state.phase !== 'playing') return;
      if (!powersEnabled(this.state.modeTag)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const now = Date.now();
      if (!activateAbility(player, payload?.ability, now, this.state.platforms)) return;
      if (payload?.ability) {
        let level = 0;
        try {
          level = JSON.parse(player.ability.levelsJson || '{}')[payload.ability] ?? 0;
        } catch {
          level = 0;
        }
        const stats = getBurstEffectStatsByKey(payload.ability, level);
        const radius = stats.kind === 'radius_damage' ? stats.radiusMeters || 0 : 0;
        const damage = stats.kind === 'radius_damage' ? stats.damage || 0 : 0;
        if (radius > 0 && damage > 0) {
          this.reactive.blast(player.x, player.y, player.z, radius, damage, 0, true);
          for (const target of this.state.players.values()) {
            if (target.sessionId === player.sessionId || !target.isAlive || target.hasFinished) continue;
            // Same friendly-fire rule regular gunfire respects — this AOE
            // used to skip it and could hurt teammates even with friendly
            // fire off.
            if (target.role === player.role && !this.friendlyFire) continue;
            const dx = target.x - player.x;
            const dy = target.y - player.y;
            if (Math.hypot(dx, dy) <= radius) {
              this.damagePlayer(target, damage, player);
            }
          }
        }
      }
    });

    this.onMessage('buyPowerUp', (client, data: { powerUpId?: string }) => {
      if (!this.canBuyNow(client.sessionId)) return;
      const buyRemaining = this.matchStarted
        ? this.state.countdownMs - this.roundCountdownMs
        : this.state.countdownMs;
      if (!this.freeShop && buyRemaining <= 0 && !this.buyAnytime()) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.powerUpId === 'string' ? data.powerUpId : '';
      const hit = this.shopPowerUps.find((p) => p.id === id && p.enabled !== false);
      if (!hit) return;
      if (
        Array.isArray(hit.modes) &&
        hit.modes.length &&
        !hit.modes.includes('competitive')
      ) {
        return;
      }
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (price > 0 && player.credits < price) return;
      if (!applyPowerUp(player, String(hit.effect || hit.id), Date.now())) return;
      if (price > 0) player.credits = Math.max(0, player.credits - price);
    });

    this.onMessage('buyWeaponSkin', (client, data: { skinId?: string }) => {
      if (!this.canBuyNow(client.sessionId)) return;
      const buyRemaining = this.matchStarted
        ? this.state.countdownMs - this.roundCountdownMs
        : this.state.countdownMs;
      if (!this.freeShop && buyRemaining <= 0 && !this.buyAnytime()) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.skinId === 'string' ? data.skinId : '';
      const hit = this.shopSkins.find((s) => s.id === id && s.enabled !== false);
      if (!hit) return;
      if (
        Array.isArray(hit.modes) &&
        hit.modes.length &&
        !hit.modes.includes('competitive')
      ) {
        return;
      }
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (player.weaponSkinId === hit.id) return;
      if (price > 0 && player.credits < price) return;
      if (price > 0) player.credits = Math.max(0, player.credits - price);
      player.weaponSkinId = hit.id;
    });

    this.onMessage('loadCustomMap', (client, data: Record<string, unknown>) => {
      if (this.state.phase !== 'lobby' && this.state.phase !== 'countdown') return;
      const isStaffOrHost =
        this.adminSessions.has(client.sessionId) || client.sessionId === this.hostSessionId;
      if (this.customMapLoaded && !isStaffOrHost) return;

      const platforms = data?.platforms as PlatformBlueprint[] | undefined;
      if (!Array.isArray(platforms) || platforms.length === 0) return;
      this.customMapLoaded = true;

      const settings = mergeModeRules(
        pluginModeRules(this.roomName),
        'competitive',
        (data?.modeSettings as Record<string, CompetitiveModeSettings | undefined> | undefined)?.[this.modeSettingsKey]
      );
      if (settings) {
        this.applyExtraModeSettings(settings as unknown as Record<string, unknown>);
        if (typeof settings.warmupSec === 'number' && Number.isFinite(settings.warmupSec)) {
          this.lobbyCountdownMs = Math.max(0, settings.warmupSec) * 1000;
        }
        if (typeof settings.buyTimeSec === 'number' && Number.isFinite(settings.buyTimeSec)) {
          this.buyTimeMs = Math.max(0, settings.buyTimeSec) * 1000;
        }
        if (
          typeof settings.roundTimeSec === 'number' &&
          Number.isFinite(settings.roundTimeSec)
        ) {
          this.roundTimeMs = Math.max(15, settings.roundTimeSec) * 1000;
        }
        if (typeof settings.roundCount === 'number' && Number.isFinite(settings.roundCount)) {
          this.maxRounds = Math.max(1, Math.min(12, Math.floor(settings.roundCount)));
        }
        if (
          typeof settings.overtimeSec === 'number' &&
          Number.isFinite(settings.overtimeSec)
        ) {
          this.overtimeMs = Math.max(0, settings.overtimeSec) * 1000;
        }
        if (
          !this.fixedTeamSize &&
          typeof settings.maxPlayersPerTeam === 'number' &&
          Number.isFinite(settings.maxPlayersPerTeam)
        ) {
          this.maxPlayersPerTeam = Math.max(1, Math.min(8, Math.floor(settings.maxPlayersPerTeam)));
          // +1 reserved staff-only seat — see the claims.isStaff guard in onJoin.
          this.maxClients = this.maxPlayersPerTeam * this.teamRoles().length + 1;
        }
        if (typeof settings.friendlyFire === 'boolean') {
          this.friendlyFire = settings.friendlyFire;
        }
        if (typeof settings.respawnInRound === 'boolean') {
          this.respawnInRound = settings.respawnInRound;
        }
        this.killLimit = normalizeKillLimit(settings.killLimit);
        this.hillScoreLimit = normalizeKillLimit(settings.hillScoreLimit);
        this.flagCaptureLimit = normalizeKillLimit(settings.flagCaptureLimit);
      }

      const shopRaw = data?.shopSettings as {
        items?: unknown[];
        powerUps?: unknown[];
        skins?: unknown[];
        startingCredits?: number;
        creditsPerKill?: number;
      } | undefined;
      if (shopRaw?.items && Array.isArray(shopRaw.items)) {
        this.shopItems = shopRaw.items.filter(
          (it) =>
            !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
        ) as CompetitiveRoom['shopItems'];
      }
      if (shopRaw?.powerUps && Array.isArray(shopRaw.powerUps)) {
        this.shopPowerUps = shopRaw.powerUps.filter(
          (it) =>
            !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
        ) as CompetitiveRoom['shopPowerUps'];
      }
      if (shopRaw?.skins && Array.isArray(shopRaw.skins)) {
        this.shopSkins = shopRaw.skins.filter(
          (it) =>
            !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
        ) as CompetitiveRoom['shopSkins'];
      }
      const previousCredits = this.startingCredits;
      if (typeof shopRaw?.startingCredits === 'number' && Number.isFinite(shopRaw.startingCredits)) {
        this.startingCredits = Math.max(0, shopRaw.startingCredits);
      }
      if (typeof shopRaw?.creditsPerKill === 'number' && Number.isFinite(shopRaw.creditsPerKill)) {
        this.creditsPerKill = Math.max(0, shopRaw.creditsPerKill);
      }
      shiftStartingCredits(this.state.players.values(), previousCredits, this.startingCredits);

      while (this.state.platforms.length > 0) this.state.platforms.pop();
      this.state.platforms.push(...createFromBlueprints(platforms));
      this.padIndex.rebuild(this.state.platforms);
      this.solidFx.load(platforms);
      this.reactive.load(platforms, this.state);
      this.platformMotion.clear();
      this.matchElapsedMs = 0;

      while (this.state.obstacles.length > 0) this.state.obstacles.pop();
      const hazards = Array.isArray(data?.obstacles)
        ? (data.obstacles as ObstacleBlueprint[])
        : [];
      if (hazards.length) {
        this.state.obstacles.push(...createObstaclesFromBlueprints(hazards));
      }

      const teamA = data?.teamASpawns as SpawnPoint[] | undefined;
      const teamB = data?.teamBSpawns as SpawnPoint[] | undefined;
      const teamC = data?.teamCSpawns as SpawnPoint[] | undefined;
      if (Array.isArray(teamC) && teamC.length) this.teamCSpawns = teamC.map((s) => ({ ...s }));
      if (Array.isArray(teamA) && teamA.length) {
        this.teamASpawns = teamA.map((s) => ({ ...s }));
      }
      if (Array.isArray(teamB) && teamB.length) {
        this.teamBSpawns = teamB.map((s) => ({ ...s }));
      }

      const payloads = data?.pushPayloads as PushPayloadSim[] | undefined;
      this.pushPayloads = Array.isArray(payloads)
        ? payloads.map((p) => ({
            ...p,
            t: typeof p.t === 'number' ? Math.min(1, Math.max(0, p.t)) : 0.5,
            pushStrength: Math.max(0.5, p.pushStrength ?? 3),
            pushRadius: Math.max(0.8, p.pushRadius ?? 1.8),
            winEpsilon: Math.max(0.02, p.winEpsilon ?? 0.08),
          }))
        : [];
      this.pushWinPending = null;
      this.loadControlPoints(data?.controlPoints);
      this.loadCtfFlags(data?.ctfFlags);
      this.zones.load(data?.triggerZones);

      this.customButtons = Array.isArray(data?.buttons) ? (data.buttons as ButtonZone[]) : [];
      this.customActions = Array.isArray(data?.actions) ? (data.actions as ActionZone[]) : [];
      this.customTeleports = Array.isArray(data?.teleports)
        ? (data.teleports as TeleportZone[])
        : [];
      this.buttonArmRemaining.clear();

      if (data.worldBounds) {
        this.worldBounds = { ...(data.worldBounds as WorldBounds) };
      }

      // Apply combat/physics overrides.
      const cs = data?.combatSettings as Record<string, unknown> | undefined;
      if (cs && typeof cs === 'object') {
        this.combatPhysOpts = {
          gravity: typeof cs.gravity === 'number' ? cs.gravity : undefined,
          jumpVelocity: typeof cs.jumpVelocity === 'number' ? cs.jumpVelocity : undefined,
          doubleJumpVelocity: typeof cs.doubleJumpVelocity === 'number' ? cs.doubleJumpVelocity : undefined,
          doubleJumpEnabled: typeof cs.doubleJumpEnabled === 'boolean' ? cs.doubleJumpEnabled : undefined,
          jumpCutMult: typeof cs.jumpCutMult === 'number' ? cs.jumpCutMult : undefined,
          coyoteMs: typeof cs.coyoteMs === 'number' ? cs.coyoteMs : undefined,
          jumpBufferMs: typeof cs.jumpBufferMs === 'number' ? cs.jumpBufferMs : undefined,
          walkSpeed: typeof cs.walkSpeed === 'number' ? cs.walkSpeed : undefined,
          sprintMult: typeof cs.sprintMult === 'number' ? cs.sprintMult : undefined,
          crouchMult: typeof cs.crouchMult === 'number' ? cs.crouchMult : undefined,
          maxFallSpeed: typeof cs.maxFallSpeed === 'number' ? cs.maxFallSpeed : undefined,
          apexGravMult: typeof cs.apexGravMult === 'number' ? cs.apexGravMult : undefined,
          slideEnabled: typeof cs.slideEnabled === 'boolean' ? cs.slideEnabled : undefined,
          slideMult: typeof cs.slideMult === 'number' ? cs.slideMult : undefined,
          slideDurationMs: typeof cs.slideDurationMs === 'number' ? cs.slideDurationMs : undefined,
          slideCooldownMs: typeof cs.slideCooldownMs === 'number' ? cs.slideCooldownMs : undefined,

          weaponWeight: cs.weaponWeight !== false,
          wallJumpEnabled: resolveWallJumpEnabled(cs),
          wallJumpHorizVel: typeof cs.wallJumpHorizVel === 'number' ? cs.wallJumpHorizVel : undefined,
          wallJumpVertVel: typeof cs.wallJumpVertVel === 'number' ? cs.wallJumpVertVel : undefined,
          wallSlideGravMult: typeof cs.wallSlideGravMult === 'number' ? cs.wallSlideGravMult : undefined,
          customMoves: Array.isArray(data?.customMoves)
            ? (data.customMoves as unknown as CustomMoveDef[])
            : undefined,
        };
      }

      this.assignTeamsAndSpawn();
      console.log(
        `[CompetitiveRoom] map loaded: ${platforms.length} pads, A=${this.teamASpawns.length} B=${this.teamBSpawns.length}, push=${this.pushPayloads.length}`
      );
      this.mapPlugins.load(data);
      this.shopItems = mergeShopPool(
        this.shopItems,
        this.mapPlugins.shopPool() as Parameters<typeof mergeShopPool>[1]
      );
    });

    void ensurePowerDefinitionsLoaded();

    this.syncActiveMapFromCloud();

    // Defense-in-depth alongside sanitizeInput above: no code path in the sim
    // should be able to throw here anymore, but there's no process-level
    // uncaughtException handler either — an uncaught throw in this callback
    // would otherwise crash the whole Node process, killing every room/match
    // on this server instance, not just this one. Skip the tick instead.
    this.setSimulationInterval(fixedStep(TICK_DT_MS, () => {
      try {
        this.update(TICK_DT_MS);
      } catch (err) {
        console.error('[CompetitiveRoom] tick error — skipping frame', err);
      }
    }), TICK_DT_MS / 4);
  }

  /**
   * Re-sync platforms/spawns/settings from the cloud Active map. Called at
   * room creation and again on every results→lobby round reset — a room can
   * live across many rounds, so without the second call a map republished
   * mid-session (taller walls, moved spawns) never reaches players until an
   * admin manually restarts Colyseus.
   */
  private syncActiveMapFromCloud(force = false) {
    if (!this.usePublishedActiveMap) return;
    void fetchActiveMapPayload(publishedMapModeKey(this.roomName)).then((active) => {
      if (!active) return;
      if (this.customMapLoaded && !force) return;
      const pads = active.payload.platforms as PlatformBlueprint[] | undefined;
      if (!Array.isArray(pads) || pads.length === 0) return;
      const data = active.payload;
      while (this.state.platforms.length > 0) this.state.platforms.pop();
      this.state.platforms.push(...createFromBlueprints(pads));
      this.padIndex.rebuild(this.state.platforms);
      this.solidFx.load(pads);
      this.reactive.load(pads, this.state);
      this.platformMotion.clear();
      this.matchElapsedMs = 0;
      while (this.state.obstacles.length > 0) this.state.obstacles.pop();
      const hazards = Array.isArray(data.obstacles)
        ? (data.obstacles as ObstacleBlueprint[])
        : [];
      if (hazards.length) {
        this.state.obstacles.push(...createObstaclesFromBlueprints(hazards));
      }
      const teamA = data.teamASpawns as { x: number; y: number; z: number }[] | undefined;
      const teamB = data.teamBSpawns as { x: number; y: number; z: number }[] | undefined;
      const teamC = data.teamCSpawns as { x: number; y: number; z: number }[] | undefined;
      if (Array.isArray(teamC) && teamC.length) this.teamCSpawns = teamC.map((s) => ({ ...s }));
      if (Array.isArray(teamA) && teamA.length) this.teamASpawns = teamA.map((s) => ({ ...s }));
      if (Array.isArray(teamB) && teamB.length) this.teamBSpawns = teamB.map((s) => ({ ...s }));
      const payloads = data.pushPayloads as PushPayloadSim[] | undefined;
      this.pushPayloads = Array.isArray(payloads)
        ? payloads.map((p) => ({
            ...p,
            t: typeof p.t === 'number' ? Math.min(1, Math.max(0, p.t)) : 0.5,
            pushStrength: Math.max(0.5, p.pushStrength ?? 3),
            pushRadius: Math.max(0.8, p.pushRadius ?? 1.8),
            winEpsilon: Math.max(0.02, p.winEpsilon ?? 0.08),
          }))
        : [];
      this.pushWinPending = null;
      this.loadControlPoints(data.controlPoints);
      this.loadCtfFlags(data.ctfFlags);
      this.zones.load(data.triggerZones);
      this.customButtons = Array.isArray(data.buttons) ? (data.buttons as ButtonZone[]) : [];
      this.customActions = Array.isArray(data.actions) ? (data.actions as ActionZone[]) : [];
      this.customTeleports = Array.isArray(data.teleports)
        ? (data.teleports as TeleportZone[])
        : [];
      this.buttonArmRemaining.clear();
      if (data.worldBounds) {
        this.worldBounds = { ...(data.worldBounds as WorldBounds) };
      }
      const cs = data.combatSettings as Record<string, unknown> | undefined;
      if (cs && typeof cs === 'object') {
        this.combatPhysOpts = {
          gravity: typeof cs.gravity === 'number' ? cs.gravity : undefined,
          jumpVelocity: typeof cs.jumpVelocity === 'number' ? cs.jumpVelocity : undefined,
          doubleJumpVelocity:
            typeof cs.doubleJumpVelocity === 'number' ? cs.doubleJumpVelocity : undefined,
          doubleJumpEnabled:
            typeof cs.doubleJumpEnabled === 'boolean' ? cs.doubleJumpEnabled : undefined,
          jumpCutMult: typeof cs.jumpCutMult === 'number' ? cs.jumpCutMult : undefined,
          coyoteMs: typeof cs.coyoteMs === 'number' ? cs.coyoteMs : undefined,
          jumpBufferMs: typeof cs.jumpBufferMs === 'number' ? cs.jumpBufferMs : undefined,
          walkSpeed: typeof cs.walkSpeed === 'number' ? cs.walkSpeed : undefined,
          sprintMult: typeof cs.sprintMult === 'number' ? cs.sprintMult : undefined,
          crouchMult: typeof cs.crouchMult === 'number' ? cs.crouchMult : undefined,
          maxFallSpeed: typeof cs.maxFallSpeed === 'number' ? cs.maxFallSpeed : undefined,
          apexGravMult: typeof cs.apexGravMult === 'number' ? cs.apexGravMult : undefined,
          slideEnabled: typeof cs.slideEnabled === 'boolean' ? cs.slideEnabled : undefined,
          slideMult: typeof cs.slideMult === 'number' ? cs.slideMult : undefined,
          slideDurationMs: typeof cs.slideDurationMs === 'number' ? cs.slideDurationMs : undefined,
          slideCooldownMs: typeof cs.slideCooldownMs === 'number' ? cs.slideCooldownMs : undefined,

          weaponWeight: cs.weaponWeight !== false,
          wallJumpEnabled: resolveWallJumpEnabled(cs),
          wallJumpHorizVel: typeof cs.wallJumpHorizVel === 'number' ? cs.wallJumpHorizVel : undefined,
          wallJumpVertVel: typeof cs.wallJumpVertVel === 'number' ? cs.wallJumpVertVel : undefined,
          wallSlideGravMult:
            typeof cs.wallSlideGravMult === 'number' ? cs.wallSlideGravMult : undefined,
          customMoves: Array.isArray(data?.customMoves)
            ? (data.customMoves as unknown as CustomMoveDef[])
            : undefined,
        };
      }
      this.customMapLoaded = true;
      this.assignTeamsAndSpawn();
      console.log(
        `[CompetitiveRoom] MAIN map loaded from server (${active.name}): ${pads.length} pads`
      );
      const shopRaw = data.shopSettings as { items?: unknown[] } | undefined;
      if (shopRaw?.items && Array.isArray(shopRaw.items)) {
        this.shopItems = shopRaw.items.filter(
          (it) =>
            !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
        ) as CompetitiveRoom['shopItems'];
      }
      this.mapPlugins.load(data as Record<string, unknown>);
      this.shopItems = mergeShopPool(
        this.shopItems,
        this.mapPlugins.shopPool() as Parameters<typeof mergeShopPool>[1]
      );
    });
  }

  /**
   * With this defined, Colyseus catches errors thrown by message handlers and
   * timers. Without it one bad message from one player stops the whole server.
   */
  onUncaughtException(error: Error, methodName: string) {
    console.error(`[CompetitiveRoom] error in ${methodName}`, error);
  }

  onAuth(_client: Client, options: JoinOptions): GameJoinClaims {
    return authenticateJoin(options);
  }

  private readonly heldSeats = new HeldSeats();

  async onJoin(client: Client, options: JoinOptions) {
    const claims = claimsFromAuth(client.auth, options);
    const ranked = this.isRankedRoom();
    const allowed = !!(
      claims.isPremium ||
      claims.rankedAccess ||
      claims.isAdmin
    );
    if (ranked && !allowed) {
      throw new Error('Premium required for Ranked Competitive');
    }
    // Ranked needs the Kilrun Pulsar anti-cheat online (admins are exempt for testing).
    if (ranked && !claims.pulsar && !claims.isAdmin) {
      throw new Error('Kilrun Pulsar anti-cheat must be running for Ranked');
    }

    await this.heldSeats.release(claims.userId);

    // The last seat (maxClients = maxPlayersPerTeam*2 + 1) is reserved for
    // staff — regular players cap out at maxPlayersPerTeam*2 even though
    // maxClients is higher.
    const baseCapacity = this.maxPlayersPerTeam * this.teamRoles().length;
    if (!claims.isStaff && this.state.players.size - this.staffSessions.size >= baseCapacity) {
      throw new Error('Room is full');
    }

    if (!this.hostSessionId) this.hostSessionId = client.sessionId;
    if (claims.isAdmin) this.adminSessions.add(client.sessionId);
    if (claims.isStaff) this.staffSessions.add(client.sessionId);

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.userId = claims.userId || client.sessionId;
    player.username =
      claims.username || `Player${client.sessionId.slice(0, 4)}`;
    player.avatarUrl = claims.avatarUrl || '';
    this.steamIdBySession.set(client.sessionId, claims.steamId || '');
    this.matchLog().join(player.userId, player.username, player.role);
    player.kp = claims.kp;
    const trusted = await fetchTrustedLoadout(player.userId, options.loadoutToken);
    // Competitive disallows body-replacement cosmetics (body/fullbody slots)
    // so Team A/B colors stay readable — small accessories still allowed.
    applyLoadoutToPlayer(player, trusted ?? options, { allowBodySkins: false });
    // Ranked is fought on equal terms: no power upgrades.
    const powers = powersEnabled(this.state.modeTag) ? trusted : null;
    applyAbilityStatsToPlayer(player, powers?.abilityStatBonuses);
    applyAbilityLevelsToPlayer(player, powers?.abilityLevels ?? null);
    // Shop power-ups: none in Ranked, same as skill-tree powers.
    await initPlayerPowerups(player, powersEnabled(this.state.modeTag));
    player.health = getMaxHealth(player);
    player.energy = getMaxEnergyFor(player);

    // Balance by current team sizes
    const partyId = typeof options.partyId === 'string' ? options.partyId.slice(0, 64) : '';
    if (partyId) this.partyIdBySession.set(client.sessionId, partyId);
    player.role = this.pickTeamForJoin(options.teamRequest, partyId) as PlayerRole;
    if (typeof options.clanLobbyId === 'string' && options.clanLobbyId) {
      const team = player.role === 'team_b' ? 'team_b' : 'team_a';
      this.clanLobbyIdByTeam[team] = options.clanLobbyId;
    }
    player.bodyColorIndex = assignCompetitiveColor(player.role);

    this.applyTeamSpawn(player);
    player.credits = this.startingCredits;
    rememberWeapon(player);
    this.state.players.set(client.sessionId, player);
    if (this.state.phase === 'playing' && powersEnabled(this.state.modeTag)) {
      void startRoundPowerups(player, String(this.state.roundIndex), this.powerupWorld());
    }
    this.latestInputs.set(client.sessionId, defaultInput());
    this.simScratch.set(client.sessionId, createSimScratch());
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.maxPlayersPerTeam * this.teamRoles().length);
  }

  async onLeave(client: Client, consented: boolean) {
    const player = this.state.players.get(client.sessionId);
    if (player) this.matchLog().leave(player.userId, consented ? 'left' : 'disconnected');
    const midMatch = this.state.phase === 'countdown' || this.state.phase === 'playing';
    // Unexpected drop (crash, network blip, tab kill) mid-match — hold the
    // seat open so the player can rejoin instead of losing it immediately.
    // A deliberate leave (consented — includes the abandonMatch 4002 close)
    // skips straight to cleanup below.
    if (!consented && player && midMatch) {
      try {
        await this.heldSeats.hold(player.userId, this.allowReconnection(client, RECONNECT_WINDOW_SEC));
        console.log(`[CompetitiveRoom] ${player.username} reconnected`);
        return;
      } catch {
        // Window expired without a reconnect. The explicit abandonMatch
        // message is the only other place this penalty fires — a force-quit
        // / tab-close / network drop never sends it, so without this a
        // ranked player could dodge the abandon penalty simply by not
        // clicking "leave". This is the same mid-match check that gate uses.
        const result = await reportMatchAbandon(player.userId);
        if (!result.ok) {
          console.error('[CompetitiveRoom] reportMatchAbandon (timeout) failed:', result.error);
        }
      }
    }
    this.state.players.delete(client.sessionId);
    this.latestInputs.delete(client.sessionId);
    this.simScratch.delete(client.sessionId);
    // lastObstacleHitAt is keyed `${sessionId}:${obstacleId}` (see the hit
    // check below), not bare sessionId — deleting by bare sessionId here was
    // dead code, a key that never existed. Every obstacle a player ever
    // touched leaked a permanent entry for the room instance's lifetime.
    const obstacleHitPrefix = `${client.sessionId}:`;
    for (const key of this.lastObstacleHitAt.keys()) {
      if (key.startsWith(obstacleHitPrefix)) this.lastObstacleHitAt.delete(key);
    }
    this.lastShotAt.delete(client.sessionId);
    this.lastAbilityRefreshAt.delete(client.sessionId);
    this.wasShootHeld.delete(client.sessionId);
    this.adminSessions.delete(client.sessionId);
    this.staffSessions.delete(client.sessionId);
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.maxPlayersPerTeam * this.teamRoles().length);
    this.lastChatAt.delete(client.sessionId);
    this.mutedUntil.delete(client.sessionId);
    this.steamIdBySession.delete(client.sessionId);
    this.partyIdBySession.delete(client.sessionId);
    if (this.hostSessionId === client.sessionId) {
      this.hostSessionId = this.state.players.keys().next().value ?? null;
    }
    if (this.state.phase === 'playing' && this.matchStarted && !this.betweenRounds) {
      this.checkRoundEnd();
    }
  }

  private readonly pulsarMisses = new PulsarMissCounter();
  private readonly reportLimiter = new ReportLimiter();
  private matchLogger: MatchLogger | null = null;

  protected matchLog(): MatchLogger {
    if (!this.matchLogger) this.matchLogger = new MatchLogger(this.roomId, this.state.modeTag || (this.isRankedRoom() ? 'competitive_ranked' : 'competitive'), this.isRankedRoom());
    return this.matchLogger;
  }

  /** Post the activity log to the website once. Safe to call from every end-of-match path. */
  protected flushMatchLog(cancelled: boolean): void {
    if (!this.matchLogger) return;
    const payload = this.matchLogger.finish({ matchId: this.state.matchId || this.roomId, winnerRole: this.state.winnerRole || '', cancelled });
    if (payload && payload.players.length) void postToHub('match-log', payload);
  }

  onDispose() {
    this.flushMatchLog(this.state.wasCancelled || this.state.phase !== 'results');
  }
  private pulsarChecking = false;

  /** Ranked: remove players whose Pulsar anti-cheat has stayed offline (admins are exempt). */
  private async checkPulsar() {
    if (this.pulsarChecking) return;
    this.pulsarChecking = true;
    try {
      const byUser = new Map<string, string>();
      for (const client of this.clients) {
        if (this.adminSessions.has(client.sessionId)) continue;
        const userId = this.state.players.get(client.sessionId)?.userId;
        if (userId) byUser.set(userId, client.sessionId);
      }
      const online = await fetchPulsarOnline([...byUser.keys()]);
      if (!online) return; // website unreachable: nobody is punished for it
      for (const userId of this.pulsarMisses.update(online)) {
        const sessionId = byUser.get(userId);
        if (!sessionId) continue;
        this.pulsarMisses.forget(userId);
        console.warn(`[CompetitiveRoom] removing ${userId}: Pulsar offline`);
        this.clients.getById(sessionId)?.leave(PULSAR_CLOSE_CODE, 'pulsar_offline');
      }
    } finally {
      this.pulsarChecking = false;
    }
  }

  /** Ranked queue (Premium required). Battle Royale overrides to include its own ranked tag. */
  protected isRankedRoom(): boolean {
    return this.state.modeTag === 'competitive_ranked';
  }

  /** Team roles in play. Competitive = A/B; Battle Royale overrides with A/B/C. */
  protected teamRoles(): string[] {
    return ['team_a', 'team_b'];
  }

  /** Least-populated team (honouring a valid, non-full request). */
  protected partyIdBySession = new Map<string, string>();

  protected pickTeamForJoin(requested?: string, partyId?: string): string {
    const roles = this.teamRoles();
    if (partyId) {
      // Seat with party-mates already in the room if their team still has space.
      for (const [sid, pid] of this.partyIdBySession) {
        if (pid !== partyId) continue;
        const mate = this.state.players.get(sid);
        if (!mate || !roles.includes(mate.role)) continue;
        const size = Array.from(this.state.players.values()).filter((p) => p.role === mate.role).length;
        if (size < this.maxPlayersPerTeam) return mate.role;
      }
    }
    const counts = roles.map(
      (r) => Array.from(this.state.players.values()).filter((p) => p.role === r).length
    );
    const wanted = requested ? roles.indexOf(requested) : -1;
    if (wanted >= 0 && counts[wanted]! < this.maxPlayersPerTeam) return roles[wanted]!;
    let best = 0;
    for (let i = 1; i < roles.length; i += 1) if (counts[i]! < counts[best]!) best = i;
    return roles[best]!;
  }

  protected spawnsFor(role: string): SpawnPoint[] {
    if (role === 'team_c') return this.teamCSpawns.length ? this.teamCSpawns : this.teamASpawns;
    return role === 'team_b' ? this.teamBSpawns : this.teamASpawns;
  }

  /** Lobby → countdown gate. Battle Royale overrides this to fill-or-start-smaller. */
  protected lobbyReady(minToStart: number, _dtMs: number): boolean {
    return this.state.players.size >= minToStart;
  }

  private assignTeamsAndSpawn() {
    const players = Array.from(this.state.players.values());
    const seated = new Map<string, number>();
    players.forEach((player, i) => {
      const roles = this.teamRoles();
      if (!roles.includes(player.role)) {
        player.role = roles[i % roles.length]! as PlayerRole;
      }
      player.bodyColorIndex = assignCompetitiveColor(player.role);
      const slot = seated.get(player.role) ?? 0;
      seated.set(player.role, slot + 1);
      this.applyTeamSpawn(player, slot);
      player.vz = 0;
    });
  }

  private applyTeamSpawn(player: PlayerState, slot?: number) {
    const list = this.spawnsFor(player.role);
    const teammates = Array.from(this.state.players.values()).filter(
      (p) => p.role === player.role && p.sessionId !== player.sessionId
    );
    const index = (slot ?? teammates.length) % Math.max(1, list.length);
    // Respawns and late joins take the point farthest from everyone alive, so
    // nobody lands inside a teammate or in front of the enemy.
    const spawn =
      slot === undefined
        ? safestSpawn(list, Array.from(this.state.players.values()).filter((p) => p.isAlive && p.sessionId !== player.sessionId), index)
        : list[index] ?? list[0];
    if (spawn) {
      player.x = spawn.x;
      player.y = spawn.y;
      player.z = spawn.z;
      return;
    }
    player.x = player.role === 'team_b' ? 6 : player.role === 'team_c' ? 0 : -6;
    player.y = (((index % 4) + 1) / 5) * WORLD_HEIGHT;
    player.z = SPAWN_Z;
  }

  private update(dtMs: number) {
    if (this.state.adminPaused) {
      if (this.teamTimeoutResumeAt !== null && Date.now() >= this.teamTimeoutResumeAt) {
        this.state.adminPaused = false;
        this.teamTimeoutResumeAt = null;
        this.systemMessage('Timeout over — match resumed.');
      } else {
        return;
      }
    }
    if (
      this.surrenderVote &&
      Date.now() - this.surrenderVote.startedAt > SURRENDER_VOTE_DURATION_MS
    ) {
      this.systemMessage(
        `Surrender vote (${this.surrenderVote.team === 'team_a' ? 'Team A' : 'Team B'}) expired without a majority.`
      );
      this.surrenderVote = null;
    }
    switch (this.state.phase) {
      case 'lobby': {
        this.lobbyElapsedMs += dtMs;
        // Same-rank bracket opens to everyone if not enough peers after wait.
        if (
          this.isRankedRoom() &&
          !this.openedToAll &&
          this.rankKey !== 'open' &&
          this.lobbyElapsedMs >= this.mmWaitMs &&
          this.state.players.size < this.minSameRank
        ) {
          this.openedToAll = true;
          this.rankKey = 'open';
          this.setMetadata({ rankKey: 'open' });
          console.log(
            `[CompetitiveRoom] same-rank underfilled (${this.state.players.size}/${this.minSameRank}) — opened lobby`
          );
        }
        // Same-rank bracket waits for minSameRank; after open (or casual) use 2+.
        const minToStart =
          this.isRankedRoom() &&
          !this.openedToAll &&
          this.rankKey !== 'open'
            ? this.minSameRank
            : this.minPlayersToStart;
        if (this.lobbyReady(minToStart, dtMs)) {
          this.state.phase = 'countdown';
          this.state.countdownMs = this.lobbyCountdownMs;
        }
        break;
      }
      case 'countdown':
        this.state.countdownMs -= dtMs;
        this.state.buyPhaseMs = this.matchStarted
          ? Math.max(0, this.state.countdownMs - this.roundCountdownMs)
          : Math.max(0, this.state.countdownMs);
        if (this.state.countdownMs <= 0) {
          if (!this.matchStarted) this.startMatch();
          else this.startRound();
        }
        break;
      case 'playing':
        this.state.buyPhaseMs = 0;
        if (this.betweenRounds) {
          this.betweenRoundMs -= dtMs;
          if (this.betweenRoundMs <= 0) {
            this.betweenRounds = false;
            this.state.phase = 'countdown';
            // Include buy window on every round, matching Map Editor buyTimeSec.
            this.state.countdownMs = this.roundCountdownMs + this.buyTimeMs;
            this.grantBuyPhaseCredits();
          }
          break;
        }
        this.tickPlaying(dtMs);
        break;
      case 'results':
        this.state.buyPhaseMs = 0;
        this.resultsElapsedMs += dtMs;
        if (this.resultsElapsedMs >= RESULTS_DISPLAY_MS) {
          this.matchStarted = false;
          this.state.phase = 'lobby';
          this.state.winnerRole = '';
          this.state.scoreA = 0;
          this.state.scoreB = 0;
          this.state.roundIndex = 0;
          this.state.rewardsReady = false;
          for (const player of this.state.players.values()) {
            player.kills = 0; player.deaths = 0;
            resetShowTally(player);
            player.killStreak = 0;
            player.score = 0;
            player.distance = 0;
            player.xpEarned = 0;
            player.vpEarned = 0;
            player.kpDelta = 0;
            // Everyone is back on their feet while the next match gathers.
            player.isAlive = true;
            player.health = getMaxHealth(player);
            player.vz = 0;
            player.shieldHp = 0;
            restoreWeapon(player);
          }
          this.assignTeamsAndSpawn();
          this.syncActiveMapFromCloud(true);
        }
        break;
    }
  }

  protected startMatch() {
    this.matchStarted = true;
    this.state.scoreA = 0;
    this.state.scoreB = 0;
    this.state.roundIndex = 0;
    this.state.winnerRole = '';
    this.state.matchId = `${this.roomId}-${Date.now()}`;
    this.state.rewardsReady = false;
    this.autoFillIfWanted();
    this.assignTeamsAndSpawn();
    for (const player of this.state.players.values()) {
      player.kills = 0; player.deaths = 0;
      resetShowTally(player);
      player.killStreak = 0;
      player.score = 0;
      player.distance = 0;
      player.xpEarned = 0;
      player.vpEarned = 0;
      player.kpDelta = 0;
    }
    this.state.phase = 'countdown';
    this.state.countdownMs = this.roundCountdownMs + this.buyTimeMs;
    this.grantBuyPhaseCredits(true);
    // Never reset before — this room cycles results -> lobby -> new match
    // without disposing, so a team's 3-timeout budget (and any leftover
    // surrender vote) silently persisted and depleted across consecutive
    // matches hosted by the same room instance instead of resetting per-match.
    this.teamTimeoutsUsed.clear();
    this.surrenderVote = null;
  }

  /** reset=true (match start / fresh join) sets credits to exactly
   *  startingCredits. Every other call (between-rounds buy phase) ADDS
   *  startingCredits as that round's stipend instead — buys only happen
   *  during countdown/buy-phase, and this used to unconditionally overwrite
   *  credits back to startingCredits right as that window opened, wiping out
   *  whatever a player had just earned via creditsPerKill kills the round
   *  before. Kill rewards could never actually be spent. */
  private grantBuyPhaseCredits(reset = false) {
    for (const p of this.state.players.values()) {
      p.credits = reset ? this.startingCredits : (p.credits || 0) + this.startingCredits;
    }
  }

  private startRound() {
    this.state.roundIndex += 1;
    this.state.roundCount = this.maxRounds;
    this.betweenRounds = false;
    this.autoFillIfWanted();
    for (const p of this.state.players.values()) refillAmmo(p);
    if (powersEnabled(this.state.modeTag)) {
      for (const p of this.state.players.values()) {
        void startRoundPowerups(p, String(this.state.roundIndex), this.powerupWorld());
      }
    }
    this.overtimeApplied = false;
    this.pushWinPending = null;
    this.roundKills = { team_a: 0, team_b: 0 };
    this.resetHill();
    this.resetCtf();
    this.zones.reset();
    this.state.phase = 'playing';
    this.state.matchTimeRemainingMs = this.roundTimeMs;
    this.matchElapsedMs = 0;
    this.platformMotion.clear();
    // Reset payload to mid-rail each round.
    for (const p of this.pushPayloads) {
      p.t = 0.5;
    }

    // Each teammate gets the next spawn point, so a team never starts stacked.
    const seated = new Map<string, number>();
    Array.from(this.state.players.values()).forEach((player) => {
      player.health = getMaxHealth(player);
      player.energy = getMaxEnergyFor(player);
      player.isAlive = true;
      player.hasFinished = false;
      const slot = seated.get(player.role) ?? 0;
      seated.set(player.role, slot + 1);
      this.applyTeamSpawn(player, slot);
      player.vz = 0;
      this.simScratch.set(player.sessionId, createSimScratch());
    });
  }

  protected tickPlaying(dtMs: number) {
    tallySurvival(this.state.players.values(), dtMs);
    this.state.matchTimeRemainingMs -= dtMs;
    this.matchElapsedMs += dtMs;
    this.state.motionElapsedMs = this.matchElapsedMs;
    const platformDeltas = tickMovingPlatforms(
      this.state.platforms,
      this.platformMotion,
      this.matchElapsedMs
    );
    this.padIndex.rebuild(this.state.platforms);
    this.tickSolidFx();
    this.tickReactive(dtMs);
    this.tickButtonArming(dtMs);
    this.tickTestBots(dtMs);
    this.tickPlayers(dtMs, platformDeltas);
    this.tickPushPayloads(dtMs / 1000);
    this.tickControlPoints(dtMs);
    this.tickCtf(dtMs);
    this.zones.tick(this.state.players.values(), Date.now(), {
      damage: (p, a) => this.damagePlayer(p, a),
      message: (id, text) => this.clients.find((c) => c.sessionId === id)?.send('zoneMessage', { text }),
    });

    if (this.pushWinPending) {
      const winner = this.pushWinPending;
      this.pushWinPending = null;
      this.endRound(winner);
      return;
    }

    if (this.state.matchTimeRemainingMs <= 0) {
      if (!this.overtimeApplied && this.state.scoreA === this.state.scoreB && this.overtimeMs > 0) {
        this.overtimeApplied = true;
        this.state.matchTimeRemainingMs = this.overtimeMs;
        return;
      }
      if (this.ctfFlags && this.flagCaptureLimit > 0) {
        const leader = killLeader(this.roundCaps);
        if (leader) {
          this.endRound(leader);
          return;
        }
      }
      if (this.controlPoints.length && this.hillScoreLimit > 0) {
        const leader = killLeader(this.roundHill);
        if (leader) {
          this.endRound(leader);
          return;
        }
      }
      if (this.killLimit > 0) {
        const leader = killLeader(this.roundKills);
        if (leader) {
          this.endRound(leader);
          return;
        }
      }
      // Prefer payload position when rails exist; otherwise alive-count.
      if (this.pushPayloads.length) {
        const avgT =
          this.pushPayloads.reduce((s, p) => s + p.t, 0) / this.pushPayloads.length;
        if (avgT <= 0.5) this.endRound('team_a');
        else this.endRound('team_b');
        return;
      }
      const aAlive = this.countAlive('team_a');
      const bAlive = this.countAlive('team_b');
      if (aAlive >= bAlive) this.endRound('team_a');
      else this.endRound('team_b');
      return;
    }

    this.checkRoundEnd();
  }

  /**
   * Payload objective: Team A pushes toward t→0 (their end), Team B toward t→1.
   * First team to reach their end wins the round — stops endless hide/draw.
   */
  private tickPushPayloads(dt: number) {
    if (!this.pushPayloads.length) return;
    const players = Array.from(this.state.players.values()).filter((p) => p.isAlive);
    for (const payload of this.pushPayloads) {
      const alongX = Math.sin(payload.yaw);
      const alongY = Math.cos(payload.yaw);
      const half = payload.length * 0.5;
      const blockX = payload.x + alongX * (payload.t - 0.5) * payload.length;
      const blockY = payload.y + alongY * (payload.t - 0.5) * payload.length;
      let force = 0;
      for (const p of players) {
        const dx = p.x - blockX;
        const dy = p.y - blockY;
        const dist = Math.hypot(dx, dy);
        if (dist > payload.pushRadius) continue;
        // Push direction: Team A decreases t, Team B increases t.
        const dir = p.role === 'team_a' ? -1 : p.role === 'team_b' ? 1 : 0;
        if (!dir) continue;
        const falloff = 1 - dist / payload.pushRadius;
        force += dir * payload.pushStrength * falloff;
      }
      if (force !== 0) {
        payload.t = Math.min(1, Math.max(0, payload.t + (force * dt) / Math.max(1, half)));
      }
      if (payload.t <= payload.winEpsilon) {
        this.pushWinPending = 'team_a';
        return;
      }
      if (payload.t >= 1 - payload.winEpsilon) {
        this.pushWinPending = 'team_b';
        return;
      }
    }
  }

  protected countAlive(team: string) {
    return Array.from(this.state.players.values()).filter(
      (p) => p.role === team && p.isAlive
    ).length;
  }

  protected checkRoundEnd() {
    // Practice dummies must never end a round when you knock them out.
    if (this.hasDummyBots()) return;
    const aAlive = this.countAlive('team_a');
    const bAlive = this.countAlive('team_b');
    const aTotal = Array.from(this.state.players.values()).filter((p) => p.role === 'team_a')
      .length;
    const bTotal = Array.from(this.state.players.values()).filter((p) => p.role === 'team_b')
      .length;

    // If a team has no players at all, don't end (solo testing both roles won't happen)
    const aWiped = aTotal > 0 && aAlive === 0;
    const bWiped = bTotal > 0 && bAlive === 0;
    if (aWiped && bWiped) {
      // Simultaneous double-elimination on the same tick — there's no signal
      // here for which side actually died last, and checking team A first
      // meant this always resolved in team B's favor regardless. Coin-flip
      // instead of a hardcoded bias.
      this.endRound(Math.random() < 0.5 ? 'team_a' : 'team_b');
      return;
    }
    if (aWiped) {
      this.endRound('team_b');
      return;
    }
    if (bWiped) {
      this.endRound('team_a');
    }
  }

  /**
   * Admin dashboard control surface — called via matchMaker.getLocalRoomById()
   * from the /admin/live-matches HTTP routes (server/src/index.ts).
   */
  public adminPause(): void {
    this.state.adminPaused = true;
    this.matchLog().note('pause', 'Paused by staff');
  }

  public adminResume(): void {
    this.state.adminPaused = false;
    this.matchLog().note('resume', 'Resumed by staff');
  }

  public adminCancelMatch(): void {
    if (this.state.phase === 'results') return;
    this.state.adminPaused = false;
    this.state.phase = 'results';
    publishSurvival(this.state.players.values());
    this.state.wasCancelled = true;
    this.matchStarted = false;
    this.flushMatchLog(true);
    // No reportRewards() — admin-cancelled, not a real conclusion. Also
    // means no KP is touched — critical for Ranked, where a bogus loss
    // would otherwise cost players Elo they didn't actually lose.
  }

  public adminBroadcastMessage(text: string): void {
    this.state.adminMessage = text;
    this.state.adminMessageSeq += 1;
  }

  /** Steam64 ID for a connected session — never synced via schema, see
   * steamIdBySession's declaration. Empty string if unknown/disconnected. */
  public adminGetPlayerSteamId(sessionId: string): string {
    return this.steamIdBySession.get(sessionId) ?? '';
  }

  /** Same kick used by the in-room X-panel's adminKick message, also callable
   * from the website's Live Matches panel with no in-room admin client
   * required. Returns false if the target isn't connected. */
  public adminKickPlayer(targetSessionId: string): boolean {
    const target = this.clients.getById(targetSessionId);
    if (!target) return false;
    target.leave(4000, 'kicked_by_admin');
    return true;
  }

  public adminMutePlayer(targetSessionId: string, minutes = 5): boolean {
    if (!this.state.players.has(targetSessionId)) return false;
    const clamped = Math.min(120, Math.max(1, Math.floor(minutes)));
    this.mutedUntil.set(targetSessionId, Date.now() + clamped * 60_000);
    return true;
  }

  public async adminBanPlayer(
    targetSessionId: string,
    actor: { userId: string; username: string },
    reason?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const target = this.state.players.get(targetSessionId);
    if (!target) return { ok: false, error: 'Player not found in this match' };
    const result = await reportAdminBan({
      actorUserId: actor.userId,
      actorUsername: actor.username,
      targetUserId: target.userId,
      mode: 'competitive',
      detail: reason,
    });
    if (result.ok) {
      this.clients.getById(targetSessionId)?.leave(4001, 'banned_by_admin');
    }
    return result;
  }

  protected endRound(winner: string) {
    if (this.state.phase === 'results' || this.betweenRounds) return;

    if (winner === 'team_a') this.state.scoreA += 1;
    else this.state.scoreB += 1;

    if (
      this.state.scoreA >= this.roundsToWin() ||
      this.state.scoreB >= this.roundsToWin() ||
      this.state.roundIndex >= this.maxRounds
    ) {
      const matchWinner =
        this.state.scoreA === this.state.scoreB
          ? winner
          : this.state.scoreA > this.state.scoreB
            ? 'team_a'
            : 'team_b';
      this.finishMatch(matchWinner);
      return;
    }

    // Short pause then countdown for next round
    this.betweenRounds = true;
    this.betweenRoundMs = 2000;
  }

  /** Concludes the WHOLE match (not just a round) — shared by endRound's
   * normal score-threshold path and the @surrender vote, which must force
   * an immediate conclusion regardless of current round score. */
  protected finishMatch(matchWinner: string) {
    this.state.phase = 'results';
    publishSurvival(this.state.players.values());
    this.state.winnerRole = matchWinner;
    this.resultsElapsedMs = 0;
    this.matchStarted = false;
    void this.reportRewards(matchWinner);
  }

  protected systemMessage(text: string): void {
    this.broadcast('chat', {
      sessionId: 'system',
      username: 'System',
      text,
      scope: 'all',
      at: Date.now(),
    });
  }

  private teamMembers(team: string): PlayerState[] {
    return Array.from(this.state.players.values()).filter((p) => p.role === team);
  }

  private handleTimeoutCommand(player: PlayerState): void {
    if (this.state.phase !== 'playing' || this.state.adminPaused) return;
    const team = player.role;
    const used = this.teamTimeoutsUsed.get(team) ?? 0;
    if (used >= MAX_TIMEOUTS_PER_TEAM) {
      this.systemMessage(`${team === 'team_a' ? 'Team A' : 'Team B'} has no timeouts left.`);
      return;
    }
    this.teamTimeoutsUsed.set(team, used + 1);
    this.state.adminPaused = true;
    this.teamTimeoutResumeAt = Date.now() + TIMEOUT_DURATION_MS;
    const remaining = MAX_TIMEOUTS_PER_TEAM - used - 1;
    this.systemMessage(
      `${player.username} called a timeout (${remaining} left for ${team === 'team_a' ? 'Team A' : 'Team B'}). Match paused for 60s.`
    );
  }

  private handleSurrenderCommand(player: PlayerState): void {
    if (this.state.phase !== 'playing') return;
    if (this.surrenderVote) {
      this.systemMessage('A surrender vote is already in progress.');
      return;
    }
    const team = player.role;
    const members = this.teamMembers(team);
    this.surrenderVote = {
      team,
      yes: new Set([player.sessionId]),
      no: new Set(),
      startedAt: Date.now(),
    };
    this.systemMessage(
      `${player.username} called for a surrender vote (${team === 'team_a' ? 'Team A' : 'Team B'})! Type @yes or @no — needs a majority of ${members.length}.`
    );
    this.checkSurrenderVote();
  }

  private handleVoteCommand(player: PlayerState, yes: boolean): void {
    if (!this.surrenderVote || this.surrenderVote.team !== player.role) return;
    this.surrenderVote.yes.delete(player.sessionId);
    this.surrenderVote.no.delete(player.sessionId);
    (yes ? this.surrenderVote.yes : this.surrenderVote.no).add(player.sessionId);
    this.checkSurrenderVote();
  }

  private checkSurrenderVote(): void {
    const vote = this.surrenderVote;
    if (!vote) return;
    const memberIds = new Set(this.teamMembers(vote.team).map((m) => m.sessionId));
    const yesCount = Array.from(vote.yes).filter((id) => memberIds.has(id)).length;
    const noCount = Array.from(vote.no).filter((id) => memberIds.has(id)).length;
    const needed = Math.floor(memberIds.size / 2) + 1;

    if (yesCount >= needed) {
      this.surrenderVote = null;
      const opposing: 'team_a' | 'team_b' = vote.team === 'team_a' ? 'team_b' : 'team_a';
      this.systemMessage(
        `Surrender vote passed — ${vote.team === 'team_a' ? 'Team A' : 'Team B'} surrendered.`
      );
      // Real conclusion (unlike admin cancel) — finishMatch's existing
      // reportRewards() still runs, including Ranked KP for the win/loss.
      this.finishMatch(opposing);
      return;
    }
    if (noCount >= needed) {
      this.surrenderVote = null;
      this.systemMessage('Surrender vote failed.');
    }
  }

  private avgEnemyKp(role: string): number {
    const enemyRole = role === 'team_a' ? 'team_b' : 'team_a';
    const enemies = Array.from(this.state.players.values()).filter(
      (p) => p.role === enemyRole
    );
    if (!enemies.length) return KP_DEFAULT;
    const sum = enemies.reduce(
      (acc, p) => acc + (typeof p.kp === 'number' ? p.kp : KP_DEFAULT),
      0
    );
    return sum / enemies.length;
  }

  protected async reportRewards(matchWinner: string) {
    const matchId = this.state.matchId || `${this.roomId}-${Date.now()}`;
    this.state.matchId = matchId;
    this.state.winnerRole = this.state.winnerRole || matchWinner;
    this.flushMatchLog(false);
    const ranked = this.isRankedRoom();
    const queue = ranked ? 'ranked' : 'casual';
    const mode = ranked ? 'competitive_ranked' : 'competitive';

    const players = Array.from(this.state.players.values()).map((p) => {
      const team = p.role === 'team_b' ? 'team_b' : 'team_a';
      return {
        userId: p.userId,
        role: team,
        isAlive: p.isAlive,
        kills: p.kills,
        deaths: p.deaths,
        score: p.score,
        opponentAvgKp: this.avgEnemyKp(team),
        roundsWon: team === 'team_a' ? this.state.scoreA : this.state.scoreB,
        roundsLost: team === 'team_a' ? this.state.scoreB : this.state.scoreA,
      };
    });

    const lobbyAId = this.clanLobbyIdByTeam.team_a;
    const lobbyBId = this.clanLobbyIdByTeam.team_b;
    const clanWar = lobbyAId && lobbyBId ? { lobbyAId, lobbyBId } : undefined;

    const awards = await reportMatchResults({
      matchId,
      mode,
      pluginMode: publishedMapModeKey(this.roomName),
      winnerRole: matchWinner,
      queue,
      room: { scoreA: this.state.scoreA, scoreB: this.state.scoreB },
      players,
      ...(clanWar ? { clanWar } : {}),
    });

    if (awards) {
      applyAwardsByUserId(this.state.players.values(), awards.players);
      this.state.rewardsReady = true;
    } else {
      for (const player of this.state.players.values()) {
        const outcome = displayCompetitiveOutcome(matchWinner, player.role);
        const reward = DISPLAY_COMPETITIVE_REWARDS[outcome];
        player.xpEarned = reward.xp;
        player.vpEarned = reward.vp;
        player.kpDelta = 0;
      }
      this.state.rewardsReady = false;
    }
  }

  private roundsToWin() {
    return Math.floor(this.maxRounds / 2) + 1;
  }

private tickReactive(dtMs: number) {
    if (this.reactive.size === 0) return;
    this.reactive.tick(dtMs, Date.now(), this.reactive.standing(this.simScratch));
  }

  private tickSolidFx() {
    if (this.solidFx.configs.size === 0) return;
    const players: { x: number; y: number; z: number; supportPadId: string | null }[] = [];
    this.state.players.forEach((player, sessionId) => {
      const scratch = this.simScratch.get(sessionId);
      players.push({
        x: player.x,
        y: player.y,
        z: player.z,
        supportPadId: scratch?.supportPadId ?? scratch?.supportPlatformId ?? null,
      });
    });
    this.solidFx.tick(Array.from(this.state.platforms), players, Date.now());
  }

  /** Decays button-armed obstacle activations. Mirrors DeathrunRoom.tickObstacles. */
  private tickButtonArming(dtMs: number) {
    for (const [id, remaining] of Array.from(this.buttonArmRemaining.entries())) {
      const next = remaining - dtMs;
      if (next <= 0) {
        this.buttonArmRemaining.delete(id);
        const obs = this.state.obstacles.find((o) => o.id === id);
        if (obs?.buttonControlled) obs.active = false;
        const door = this.state.platforms.find((p) => p.entityId === id && p.doorControlled);
        if (door) door.open = false;
      } else {
        this.buttonArmRemaining.set(id, next);
      }
    }
    for (const obstacle of this.state.obstacles) {
      if (obstacle.buttonControlled && this.buttonArmRemaining.has(obstacle.id)) {
        obstacle.active = true;
      }
    }
    for (const platform of this.state.platforms) {
      if (platform.doorControlled) {
        platform.open = this.buttonArmRemaining.has(platform.entityId);
      }
    }
  }

  private tryPressButtons(player: PlayerState, sessionId: string, now: number) {
    for (const btn of this.customButtons) {
      if (!this.isPlayerInActivationRadius(player, btn)) continue;
      this.activateObstacleZone(btn, `button:${sessionId}:${btn.id}`, now);
    }
  }

  private tryTriggerActions(
    player: PlayerState,
    sessionId: string,
    now: number,
    interactPressed: boolean
  ) {
    for (const action of this.customActions) {
      if (action.trigger === 'interact' && !interactPressed) continue;
      if (!this.isPlayerInActivationRadius(player, action)) continue;
      this.activateObstacleZone(action, `action:${sessionId}:${action.id}`, now);
    }
  }

  private isPlayerInActivationRadius(player: PlayerState, zone: ButtonZone): boolean {
    const dx = player.x - zone.x;
    const dy = player.y - zone.y;
    const dz = player.z - zone.z;
    return Math.hypot(dx, dy) <= zone.radius + PLAYER_RADIUS && Math.abs(dz) <= 2.2;
  }

  private activateObstacleZone(zone: ButtonZone, cooldownKey: string, now: number) {
    const last = this.lastButtonPressAt.get(cooldownKey) ?? 0;
    if (now - last < zone.cooldownMs) return;
    this.lastButtonPressAt.set(cooldownKey, now);
    for (const oid of zone.activatesObstacleIds) {
      const obs = this.state.obstacles.find((o) => o.id === oid);
      if (obs) {
        obs.active = true;
        const hold = zone.holdMs > 0 ? zone.holdMs : obs.activeMs || 1500;
        this.buttonArmRemaining.set(oid, hold);
        continue;
      }
      const door = this.state.platforms.find((p) => p.entityId === oid && p.doorControlled);
      if (door) {
        door.open = true;
        const hold = zone.holdMs > 0 ? zone.holdMs : 1500;
        this.buttonArmRemaining.set(oid, hold);
      }
    }
  }

  private tryTeleport(player: PlayerState, sessionId: string, now: number) {
    for (const portal of this.customTeleports) {
      const halfW = portal.width / 2 + PLAYER_RADIUS;
      const halfD = portal.depth / 2 + PLAYER_RADIUS;
      if (Math.abs(player.x - portal.x) > halfW || Math.abs(player.y - portal.y) > halfD) {
        continue;
      }
      if (player.z < portal.z - 0.4 || player.z > portal.z + Math.max(portal.height, 1.2)) {
        continue;
      }
      const key = `${sessionId}:${portal.id}`;
      const last = this.lastTeleportAt.get(key) ?? 0;
      if (now - last < portal.cooldownMs) continue;
      this.lastTeleportAt.set(key, now);
      player.x = portal.targetX;
      player.y = portal.targetY;
      player.z = portal.targetZ;
      player.vz = 0;
      break;
    }
  }

  /** What shop power-ups need from the room: pads for blinking, enemies for novas. */
  private powerupWorld(): PowerupWorld {
    return {
      padsAt: (x, y) => this.padIndex.nearby(x, y),
      bounds: this.worldBounds,
      players: Array.from(this.state.players.values()),
      isEnemy: (a, b) => a.role !== b.role,
    };
  }

  private tickPlayers(dtMs: number, platformDeltas: PlatformDelta[] = []) {
    const dtSeconds = dtMs / 1000;
    const now = Date.now();
    tickPowerupAuras(this.powerupWorld(), now);

    this.state.players.forEach((player, sessionId) => {
      if (!player.isAlive) return;

      const input = this.latestInputs.get(sessionId) ?? defaultInput();
      let scratch = this.simScratch.get(sessionId);
      if (!scratch) {
        scratch = createSimScratch();
        this.simScratch.set(sessionId, scratch);
      }

      applyPlatformCarry(player, scratch.supportPlatformId, platformDeltas);
      tickActiveAbilityTimers(player, now);
      applyMovement(player, input, dtSeconds, this.padIndex.nearby(player.x, player.y), scratch, this.worldBounds, this.combatPhysOpts);
      if (scratch.fallDamageThisTick > 0) this.damagePlayer(player, scratch.fallDamageThisTick);
      const slam = takeSlamImpact(player, now);
      if (slam) {
        this.reactive.blast(slam.x, slam.y, player.z, slam.radius, slam.damage, 0, true);
        for (const target of this.state.players.values()) {
          if (target.sessionId === player.sessionId || !target.isAlive || target.hasFinished) continue;
          if (target.role === player.role && !this.friendlyFire) continue;
          const dmg = slamDamageTo(slam, target.x, target.y, target.z, player.z);
          if (dmg > 0) this.damagePlayer(target, dmg, player);
        }
      }
      finishReloadIfDue(player, now);

      if (input.interactPressed) this.tryPressButtons(player, sessionId, now);
      this.tryTriggerActions(player, sessionId, now, input.interactPressed);
      this.tryTeleport(player, sessionId, now);

      for (const obstacle of this.state.obstacles) {
        if (!isPlayerHitByObstacle(player, obstacle)) continue;
        const hitKey = `${sessionId}:${obstacle.id}`;
        const lastHit = this.lastObstacleHitAt.get(hitKey) ?? 0;
        const cooldown =
          obstacle.alwaysActive && obstacle.intervalMs > 0
            ? obstacle.intervalMs
            : OBSTACLE_HIT_COOLDOWN_MS;
        if (now - lastHit < cooldown) continue;
        this.lastObstacleHitAt.set(hitKey, now);
        const amount = obstacle.instantKill
          ? Math.max(player.health, 9999)
          : obstacle.damage > 0
            ? obstacle.damage
            : OBSTACLE_DAMAGE;
        this.damagePlayer(player, amount);
      }

      this.mapPlugins.tickPlayer(player, dtSeconds, now, (n) => this.damagePlayer(player, n));

      if (player.z < VOID_Z) {
        this.damagePlayer(player, 100);
      }

      const shootHeldNow = !!input.shootPressed;
      const wasShootHeld = this.wasShootHeld.get(sessionId) ?? false;
      this.wasShootHeld.set(sessionId, shootHeldNow);
      const heavy = takeHeavyPunch(player, !!input.heavyPunch, now);
      const canFire = heavy || (shootHeldNow && (player.weaponFireMode === 'auto' || !wasShootHeld));
      if (canFire && player.weaponKind !== 'cosmetic') {
        const lastShot = this.lastShotAt.get(sessionId) ?? 0;
        const cooldown = player.weaponCooldownMs > 0 ? player.weaponCooldownMs : 350;
        if (heavy || now - lastShot >= cooldown) {
          if (tryConsumeShotAmmo(player, now)) {
            this.lastShotAt.set(sessionId, now);
            this.makeNoise(player, player.weaponKind === 'melee' ? 6 : 40, now);
            player.customMoves.heavyAttack = heavy;
            this.resolvePvPShot(player, !!input.aimHeld, heavy);
          }
        }
      }
    });
  }

  private resolvePvPShot(shooter: PlayerState, aimHeld = false, heavy = false) {
    if (shooter.weaponKind === 'cosmetic') return;
    const range = shooter.weaponRange > 0 ? shooter.weaponRange : 14;
    const damage = weaponPelletDamage(shooter, heavy);
    const berserkDamage = Math.max(damage, 999);
    const cone = effectiveWeaponCone(shooter, aimHeld);
    const pellets = weaponPelletCount(shooter);
    const offsets = pelletAimOffsets(pellets, cone, shooterAccuracy(shooter).scatter);

    const dmgById = new Map<string, { target: PlayerState; dmg: number }>();
    for (const off of offsets) {
      this.reactive.shoot(shooter, range, cone, off.yaw, off.pitch, damage, shooter.weaponKind === 'melee' ? 'melee' : 'bullet');
      let closest: PlayerState | null = null;
      let closestDistSq = Infinity;
      for (const target of this.state.players.values()) {
        if (!target.isAlive) continue;
        if (target.role === shooter.role && !this.friendlyFire) continue;
        if (target.sessionId === shooter.sessionId) continue;
        if (
          !isTargetHitByPellet(shooter, target, range, cone, off.yaw, off.pitch) ||
          !canSee(this.state.platforms, shooter, target)
        ) {
          continue;
        }
        const dx = target.x - shooter.x;
        const dy = target.y - shooter.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < closestDistSq) {
          closestDistSq = distSq;
          closest = target;
        }
      }
      if (!closest) continue;
      const shotDamage = isBerserkActive(shooter, Date.now()) ? berserkDamage : damage;
      const prev = dmgById.get(closest.sessionId);
      if (prev) prev.dmg += shotDamage;
      else dmgById.set(closest.sessionId, { target: closest, dmg: shotDamage });
    }

    for (const { target, dmg } of dmgById.values()) {
      this.damagePlayer(target, dmg, shooter);
      this.sendHitFx(shooter.sessionId, dmg, target.x, target.y, (target.z ?? 0) + 1.4, 'player');
    }
  }

  /** Tells the ATTACKER's own client a hit landed (amount + world position)
   * so it can pop a floating damage number — a targeted send, not a
   * broadcast, since only the attacker needs to see their own hit numbers. */
  private sendHitFx(
    attackerSessionId: string | undefined,
    amount: number,
    x: number,
    y: number,
    z: number,
    kind: 'player' | 'monster' = 'player'
  ): void {
    if (!attackerSessionId || amount <= 0) return;
    tallyDamage(this.state.players.get(attackerSessionId), amount);
    this.clients.getById(attackerSessionId)?.send('hitFx', { x, y, z, amount: Math.round(amount), kind });
  }

  /** Buy window. Competitive: countdown only. Battle Royale: anytime while alive. */
  protected canBuyNow(_sessionId: string): boolean {
    return this.freeShop || this.state.phase === 'countdown';
  }

  /** Battle Royale lets players buy whenever they are alive, not just in the countdown. */
  protected buyAnytime(): boolean {
    return false;
  }

  // ── Map-editor test bots (practice rooms only) ─────────────────────────
  /** Practice rooms flip this on to let the editor spawn controllable dummy opponents. */
  protected allowTestBots = false;
  /** Practice rooms fill both teams so the mode plays out with one person. */
  protected autoFillBots = false;
  private botSkill: BotSkill = 'normal';
  private botsFrozen = false;
  private testerInvincible = false;
  protected testBots = new Map<string, TestBotCfg>();
  private testBotSeq = 0;
  private ownerDeadAt = 0;

  /** Called from onCreate: bot menu messages. Bots are real PlayerState entries, so they share the sim, hit effects and model. */
  protected registerTestBotMessages() {
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    this.onMessage('botSpawn', (client, d: Record<string, unknown> | undefined) => {
      if (!this.allowTestBots) return;
      const owner = this.state.players.get(client.sessionId);
      if (!owner) return;
      const hostile = d?.team === 'friendly' ? false : true;
      const roles = this.teamRoles();
      this.addTestBot(owner, {
        role: (hostile ? roles.find((r) => r !== owner.role) ?? owner.role : owner.role) as PlayerRole,
        hostile,
        weaponId: typeof d?.weaponId === 'string' ? d.weaponId : 'hands',
        behavior: this.cleanBehavior(d?.behavior),
        at: { x: num(d?.x, owner.x + 6), y: num(d?.y, owner.y), z: num(d?.z, owner.z) },
      });
    });
    this.onMessage('botFill', (client) => {
      if (!this.allowTestBots) return;
      this.autoFillBots = true;
      const owner = this.state.players.get(client.sessionId);
      if (owner) this.fillTestBots(owner);
    });
    this.onMessage('botOptions', (_c, d: { skill?: unknown; frozen?: unknown; god?: unknown } | undefined) => {
      if (!this.allowTestBots) return;
      if (typeof d?.god === 'boolean') this.testerInvincible = d.god;
      if (typeof d?.skill === 'string' && Object.hasOwn(BOT_SKILLS, d.skill)) this.botSkill = d.skill as BotSkill;
      if (typeof d?.frozen === 'boolean') this.botsFrozen = d.frozen;
    });
    this.onMessage('botUpdate', (_c, d: Record<string, unknown> | undefined) => {
      const cfg = this.testBots.get(String(d?.id ?? ''));
      const bot = cfg && this.state.players.get(cfg.id);
      if (!cfg || !bot) return;
      if (typeof d?.weaponId === 'string') {
        cfg.weaponId = d.weaponId;
        this.applyTestBotWeapon(bot, d.weaponId);
      }
      if (d?.behavior !== undefined) {
        cfg.match = d.behavior === 'match';
        if (cfg.match) cfg.memory ??= newBotMemory();
        cfg.behavior = cfg.match ? 'chase' : this.cleanBehavior(d.behavior);
      }
      if (typeof d?.x === 'number' && typeof d?.y === 'number') {
        bot.x = d.x;
        bot.y = d.y;
        bot.z = num(d.z, bot.z);
        bot.vz = 0;
        cfg.home = { x: bot.x, y: bot.y, z: bot.z };
      }
    });
    this.onMessage('botRemove', (_c, d: { id?: string } | undefined) => this.removeTestBot(String(d?.id ?? '')));
    this.onMessage('botClear', () => {
      // Cleared by hand: do not top the teams back up next round.
      this.autoFillBots = false;
      for (const id of Array.from(this.testBots.keys())) this.removeTestBot(id);
    });
  }

  private addTestBot(
    owner: PlayerState,
    opts: {
      role: PlayerRole;
      hostile: boolean;
      weaponId: string;
      behavior: TestBotCfg['behavior'];
      at?: { x: number; y: number; z: number };
      match?: boolean;
    }
  ) {
    if (this.testBots.size >= MAX_TEST_BOTS) return;
    // The console reads "-m-" as a bot that plays the match.
    const id = `bot-${opts.match ? 'm-' : ''}${(this.testBotSeq += 1)}`;
    const bot = new PlayerState();
    bot.sessionId = id;
    bot.userId = id;
    bot.username = `Bot ${this.testBotSeq}`;
    bot.avatarUrl = owner.avatarUrl;
    // Same character, same cosmetics as the player so animations/materials match.
    bot.equippedSkinsJson = owner.equippedSkinsJson;
    bot.role = opts.role;
    bot.bodyColorIndex = assignCompetitiveColor(bot.role);
    bot.kp = 1000;
    applyAbilityStatsToPlayer(bot, undefined);
    applyAbilityLevelsToPlayer(bot, null);
    bot.health = getMaxHealth(bot);
    bot.energy = getMaxEnergyFor(bot);
    bot.isReady = true;
    this.state.players.set(id, bot);
    if (opts.at) {
      bot.x = opts.at.x;
      bot.y = opts.at.y;
      bot.z = opts.at.z;
    } else {
      this.applyTeamSpawn(bot);
    }
    const cfg: TestBotCfg = {
      id,
      weaponId: opts.weaponId,
      behavior: opts.behavior,
      hostile: opts.hostile,
      owner: owner.sessionId,
      home: { x: bot.x, y: bot.y, z: bot.z },
      diedAt: 0,
      match: opts.match,
      memory: opts.match ? newBotMemory() : undefined,
    };
    this.latestInputs.set(id, defaultInput());
    this.simScratch.set(id, createSimScratch());
    this.testBots.set(id, cfg);
    this.applyTestBotWeapon(bot, cfg.weaponId);
  }

  /** Tops every team up to the mode's size, so a solo tester gets a real match. */
  protected fillTestBots(owner: PlayerState) {
    for (const role of this.teamRoles()) {
      let have = Array.from(this.state.players.values()).filter((p) => p.role === role).length;
      while (have < this.maxPlayersPerTeam && this.testBots.size < MAX_TEST_BOTS) {
        this.addTestBot(owner, {
          role: role as PlayerRole,
          hostile: role !== owner.role,
          weaponId: BOT_WEAPONS[this.testBots.size % BOT_WEAPONS.length]!,
          behavior: 'chase',
          match: true,
        });
        have += 1;
      }
    }
  }

  private autoFillIfWanted() {
    if (!this.allowTestBots || !this.autoFillBots) return;
    const owner = Array.from(this.state.players.values()).find((p) => !this.testBots.has(p.sessionId));
    if (owner) this.fillTestBots(owner);
  }

  /** Hand-placed practice dummies keep a round open; match bots do not. */
  protected hasDummyBots(): boolean {
    for (const cfg of this.testBots.values()) if (!cfg.match) return true;
    return false;
  }

  /** Where match bots head when no enemy is close. */
  protected botObjective(_bot: PlayerState): { x: number; y: number } | null {
    return this.controlPoints[0] ?? null;
  }

  private botNav: { graph: NavGraph; platforms: number; at: number } | null = null;

  private botNavGraph(now: number): NavGraph {
    const count = this.state.platforms.length;
    if (!this.botNav || this.botNav.platforms !== count || now - this.botNav.at > 5000) {
      const traps = Array.from(this.state.obstacles).filter((o) => !o.buttonControlled || o.active);
      this.botNav = { graph: avoidHazards(buildPadNavGraph(Array.from(this.state.platforms)), traps), platforms: count, at: now };
    }
    return this.botNav.graph;
  }

  /** Sounds bots can hear: gunfire and footsteps, kept for a couple of seconds. */
  private noises: Noise[] = [];
  private callouts = new Map<string, Lead>();
  private lastHeardAt = new Map<string, { x: number; y: number; at: number }>();

  private makeNoise(player: PlayerState, radius: number, now: number) {
    if (!this.testBots.size) return;
    this.noises.push({ x: player.x, y: player.y, z: player.z, team: player.role, radius, at: now });
  }

  /** Running carries, walking less, crouching not at all. */
  private listenForSteps(now: number) {
    this.noises = this.noises.filter((n) => now - n.at < 2000);
    for (const [id, p] of this.state.players) {
      const before = this.lastHeardAt.get(id);
      if (before && now - before.at < 300) continue;
      this.lastHeardAt.set(id, { x: p.x, y: p.y, at: now });
      if (!before || !p.isAlive || this.latestInputs.get(id)?.crouch) continue;
      const speed = Math.hypot(p.x - before.x, p.y - before.y) / ((now - before.at) / 1000);
      // A respawn or teleport is not a footstep.
      if (speed > 2 && speed < 25) this.makeNoise(p, speed > 5.5 ? 18 : 8, now);
    }
  }

  private driveMatchBot(bot: PlayerState, cfg: TestBotCfg, now: number) {
    const input = defaultInput();
    const enemies = Array.from(this.state.players.values()).filter((p) => p.isAlive && p.role !== bot.role);
    // No contact for a while: the team goes hunting, so a round can't stall.
    let callout = this.callouts.get(bot.role) ?? null;
    if (!callout) this.callouts.set(bot.role, (callout = { x: bot.x, y: bot.y, at: now }));
    else if (now - callout.at > HUNT_AFTER_MS && enemies.length) {
      const prey = enemies[Math.floor(Math.random() * enemies.length)]!;
      this.callouts.set(bot.role, (callout = { x: prey.x, y: prey.y, at: now }));
    }
    const plan = planBot(
      {
        x: bot.x, y: bot.y, z: bot.z, team: bot.role,
        health: bot.health, maxHealth: getMaxHealth(bot),
        range: bot.weaponRange > 0 ? bot.weaponRange : 3, melee: bot.weaponKind === 'melee',
      },
      {
        enemies,
        canSee: (enemy) => canSee(this.state.platforms, bot, enemy),
        noises: this.noises,
        callout,
        objective: this.botObjective(bot),
        nav: this.botNavGraph(now),
      },
      cfg.memory!,
      now,
      this.botSkill
    );
    if (plan.spotted) this.callouts.set(bot.role, plan.spotted);
    input.moveX = plan.moveX;
    input.moveY = plan.moveY;
    input.aimAngle = input.cameraYaw = input.facingYaw = plan.aimAngle;
    input.aimPitch = plan.aimPitch;
    input.sprint = plan.sprint;
    input.jumpPressed = plan.jump;
    // Semi-auto guns need a fresh press each shot.
    input.shootPressed = plan.shoot && (bot.weaponFireMode === 'auto' || Math.floor(now / 60) % 2 === 0);
    // Real reloads, endless spare ammo. They top up when nobody is in sight.
    if (bot.weaponMagSize > 0 && (bot.ammoInMag <= 0 || (!plan.spotted && bot.ammoInMag < bot.weaponMagSize / 2))) {
      bot.reserveAmmo = Math.max(bot.reserveAmmo, bot.weaponMagSize);
      tryStartReload(bot, now);
    }
    this.latestInputs.set(cfg.id, input);
  }

  private cleanBehavior(v: unknown): TestBotCfg['behavior'] {
    return v === 'strafe' || v === 'chase' || v === 'shoot' ? v : 'stand';
  }

  private removeTestBot(id: string) {
    if (!this.testBots.delete(id)) return;
    this.state.players.delete(id);
    this.latestInputs.delete(id);
    this.simScratch.delete(id);
    this.lastShotAt.delete(id);
    this.wasShootHeld.delete(id);
  }

  private applyTestBotWeapon(bot: PlayerState, weaponId: string) {
    const hit = testShopPool([]).find((it) => it.id === weaponId) ?? testShopPool([]).find((it) => it.id === 'hands');
    if (!hit) return;
    const sanitized = sanitizeWeaponCombat({
      kind: hit.kind, damage: hit.damage, range: hit.range, cooldownMs: hit.cooldownMs,
      coneRadians: hit.coneRadians, fireMode: hit.fireMode, pellets: hit.pellets,
      adsZoomFov: hit.adsZoomFov, adsConeScale: hit.adsConeScale, hipfireConeScale: hit.hipfireConeScale,
      magSize: hit.magSize, reserveAmmo: hit.reserveAmmo, reloadMs: hit.reloadMs,
    });
    applySanitizedWeaponToPlayer(bot, sanitized, {
      weaponId: hit.id,
      modelUrl: typeof hit.modelUrl === 'string' ? hit.modelUrl : '',
    });
  }

  /** Drive every bot through the SAME input path as a human, one tick at a time. */
  protected tickTestBots(_dtMs: number) {
    if (!this.testBots.size) return;
    const now = Date.now();
    this.listenForSteps(now);
    // Practice: bring the tester back 2s after dying so a hostile bot never ends the session.
    const owners = this.hasDummyBots() ? new Set(Array.from(this.testBots.values()).map((c) => c.owner)) : [];
    for (const owner of owners) {
      const me = this.state.players.get(owner);
      if (!me) continue;
      if (me.isAlive) {
        this.ownerDeadAt = 0;
        continue;
      }
      if (!this.ownerDeadAt) this.ownerDeadAt = now;
      if (now - this.ownerDeadAt > 2000) {
        me.isAlive = true;
        me.health = getMaxHealth(me);
        me.vz = 0;
        this.applyTeamSpawn(me);
        this.ownerDeadAt = 0;
      }
    }
    for (const cfg of this.testBots.values()) {
      const bot = this.state.players.get(cfg.id);
      if (!bot) continue;
      if (this.botsFrozen) {
        this.latestInputs.set(cfg.id, defaultInput());
        continue;
      }
      if (cfg.match) {
        if (bot.isAlive) this.driveMatchBot(bot, cfg, now);
        else this.latestInputs.set(cfg.id, defaultInput());
        continue;
      }
      if (!bot.isAlive) {
        if (!cfg.diedAt) cfg.diedAt = now;
        if (now - cfg.diedAt > 3000) {
          bot.isAlive = true;
          bot.health = getMaxHealth(bot);
          bot.x = cfg.home.x;
          bot.y = cfg.home.y;
          bot.z = cfg.home.z;
          bot.vz = 0;
          this.applyTestBotWeapon(bot, cfg.weaponId);
          cfg.diedAt = 0;
        }
        continue;
      }
      const input = defaultInput();
      const target = this.state.players.get(cfg.owner);
      if (target && target.isAlive) {
        const dx = target.x - bot.x;
        const dy = target.y - bot.y;
        const dist = Math.hypot(dx, dy);
        // Humanlike aim error so a bot does not delete the tester instantly.
        const jitter = (Math.random() - 0.5) * (cfg.hostile ? 0.22 : 0.03);
        const angle = Math.atan2(dy, dx) + jitter;
        input.aimAngle = angle;
        input.cameraYaw = angle;
        input.facingYaw = angle;
        input.aimPitch = Math.max(-0.6, Math.min(0.6, Math.atan2(target.z - bot.z - 0.3, Math.max(0.5, dist))));
        const range = bot.weaponRange > 0 ? bot.weaponRange : 3;
        const t = now / 1000;
        if (cfg.behavior === 'strafe') {
          // moveX/moveY are WORLD-space wish vectors (the client rotates them), so strafe = perpendicular.
          const side = Math.sin(t * 1.4) > 0 ? 1 : -1;
          input.moveX = -Math.sin(angle) * side;
          input.moveY = Math.cos(angle) * side;
          input.jumpPressed = Math.sin(t * 0.9) > 0.98;
        } else if (cfg.behavior === 'chase') {
          const stop = bot.weaponKind === 'melee' ? 1.4 : Math.min(8, range * 0.5);
          if (dist > stop) {
            input.moveX = Math.cos(angle);
            input.moveY = Math.sin(angle);
            input.sprint = dist > 10;
          }
        }
        if (cfg.hostile && (cfg.behavior === 'chase' || cfg.behavior === 'shoot') && dist <= range * 0.95) {
          // Alternate the trigger so semi-auto weapons see a fresh press every other tick.
          // Bursts: ~0.7s of fire then ~0.9s pause.
          const burst = (now % 1600) < 700;
          input.shootPressed = burst && (bot.weaponFireMode === 'auto' ? true : Math.floor(now / 60) % 2 === 0);
          if (bot.weaponMagSize > 0 && bot.ammoInMag <= 0) bot.ammoInMag = bot.weaponMagSize;
        }
      }
      this.latestInputs.set(cfg.id, input);
    }
  }

  /** Which modeSettings key this room reads (Battle Royale uses its own). */
  protected modeSettingsKey = 'competitive';

  /** Hook for subclasses to read extra fields from their mode settings. */
  protected applyExtraModeSettings(_settings: Record<string, unknown>): void {}

  protected damagePlayer(player: PlayerState, amount: number, shooter?: PlayerState) {
    if (this.testerInvincible && !this.testBots.has(player.sessionId)) return;
    if (isBerserkActive(player, Date.now())) {
      return;
    }
    const wasAlive = player.isAlive && player.health > 0;
    const strikeAt = Date.now();
    let dmg = powerupAdjustDamage(player, amount, shooter, strikeAt);
    if (player.shieldHp > 0) {
      const absorbed = Math.min(player.shieldHp, dmg);
      player.shieldHp -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      this.matchLog().seen(player.userId, player.username, player.role);
      if (shooter) this.matchLog().seen(shooter.userId, shooter.username, shooter.role);
      this.matchLog().damage(shooter?.userId, player.userId, Math.min(dmg, player.health));
      player.health = Math.max(0, player.health - dmg);
      afterPowerupDamage(player, dmg, shooter, strikeAt, (who, n) => this.damagePlayer(who, n));
    }
    if (player.health <= 0) {
      if (wasAlive) {
        player.deaths = (player.deaths || 0) + 1;
        player.killStreak = 0;
        this.matchLog().kill(shooter?.userId, player.userId, shooter?.weaponId || undefined);
      }
      if (this.respawnInRound) {
        // Respawn: send back to spawn point at full health after a brief moment.
        player.health = getMaxHealth(player);
        this.applyTeamSpawn(player);
        if (wasAlive && shooter && shooter.sessionId !== player.sessionId) {
          shooter.kills += 1;
          this.countTeamKill(shooter, player);
          shooter.killStreak += 1;
          shooter.score = shooter.kills;
          shooter.credits = (shooter.credits || 0) + this.creditsPerKill;
          broadcastKillFeed(this, {
            killer: shooter.username,
            killerId: shooter.sessionId,
            victim: player.username,
            victimId: player.sessionId,
            kind: 'player',
            weaponId: shooter.weaponId || undefined,
          });
        }
      } else {
        player.isAlive = false;
        if (wasAlive && shooter && shooter.sessionId !== player.sessionId) {
          shooter.kills += 1;
          this.countTeamKill(shooter, player);
          shooter.killStreak += 1;
          shooter.score = shooter.kills;
          shooter.credits = (shooter.credits || 0) + this.creditsPerKill;
          broadcastKillFeed(this, {
            killer: shooter.username,
            killerId: shooter.sessionId,
            victim: player.username,
            victimId: player.sessionId,
            kind: 'player',
            weaponId: shooter.weaponId || undefined,
          });
        } else if (wasAlive) {
          broadcastKillFeed(this, {
            killer: '',
            victim: player.username,
            victimId: player.sessionId,
            kind: 'world',
          });
        }
      }
    }
  }
}
