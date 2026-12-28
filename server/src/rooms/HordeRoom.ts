import { fixedStep } from '../sim/fixed-step.js';
import { TriggerZones } from '../sim/trigger-zones.js';
import { mergeModeRules } from '../../../shared/mode-rules.js';
import { pluginModeRules } from '../mode-rules-registry.js';
import { testShopPool } from '../../../shared/weapon-pack.js';
import { Client, Room } from 'colyseus';
import { ObstacleState, PlayerState, PlatformState, RoomState } from '../schema/RoomState.js';
import type { CustomMoveDef } from '../../../shared/custom-moves.js';
import { PadSpatialIndex } from '../../../shared/platform-spatial.js';
import {
  astarPadPath,
  buildPadNavGraph,
  canStepBetween,
  navCellKey,
  nextNavWaypoint,
  NAV_CELL,
  type NavGraph,
  type NavPoint,
} from '../sim/horde-nav.js';
import {
  buildMonster,
  planWave,
  DEFAULT_BOSS_EVERY,
  HORDE_MAX_ALIVE,
  type MonsterKind,
  type MonsterSpawnType,
} from '../../../shared/horde-waves.js';
import { bossLookJson, configuredBoss, emptyHordeConfig } from '../../../shared/horde-config.js';
import { fetchHordeConfig } from '../lib/horde-config.js';
import { huntTarget, newBossMind, SLAM_DODGE_HEIGHT, tickBoss, type BossMind } from '../sim/boss-powers.js';

/** How near an enemy up beside its quarry walks straight at them, floor or no floor. */
const ALOFT_REACH = 5;
import { avoidHazards, type BotSkill } from '../sim/bot-brain.js';
import { CAMP_MS, leapAt, newLeap, ROPE_EVERY_MS, ROPE_REACH, type Leap } from '../sim/horde-climb.js';
import { checkpoints, CREDITS_PER_SKIPPED_WAVE, firstWaveOfLevel, isDarkLevel, LEVEL_BREAK_MS, levelOfWave, MAX_LEVEL, PLACE_SWAP_AT_MS, placeKeyOf, placeOfLevel } from '../../../shared/horde-levels.js';
import { fetchHighestLevel, fetchHordePlace } from '../lib/horde-places.js';
import { hordeSmarts, isAimedAt } from '../sim/horde-smarts.js';
import {
  createFromBlueprints,
  createObstaclesFromBlueprints,
  type ObstacleBlueprint,
  type PlatformBlueprint,
} from '../sim/platforms.js';
import { SolidFxHost } from '../sim/solid-fx-host.js';
import { ReactiveHost } from '../sim/reactive-host.js';
import {
  HORDE_MIN_PLAYERS_TO_START,
  HORDE_SEARCH_MS,
  LOBBY_COUNTDOWN_MS,
  OBSTACLE_DAMAGE,
  OBSTACLE_HIT_COOLDOWN_MS,
  PLAYER_RADIUS,
  SPAWN_X,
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
import { applyPowerUp } from '../sim/power-ups.js';
import {
  initPlayerPowerups,
  playerPowerupMods,
  powerupAdjustDamage,
  startRoundPowerups,
  tickPowerupAuras,
  usePowerupSlot,
  type PowerupWorld,
} from '../sim/powerups.js';
import { nextHordeColor } from '../lib/body-colors.js';
import { HeldSeats, listWhileSeatsFree } from '../lib/seats.js';
import { canSee } from '../../../shared/line-of-sight.js';
import { shiftStartingCredits } from '../lib/credits.js';
import { broadcastKillFeed } from '../../../shared/kill-feed.js';
import {
  authenticateJoin,
  claimsFromAuth,
  type GameJoinClaims,
} from '../join-token.js';
import {
  applyAwardsByUserId,
  displayHordeOutcome,
  DISPLAY_HORDE_REWARDS,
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
  equippedSkinsJson?: string;
  loadoutToken?: string;
  weaponCombat?: {
    kind?: string;
    range?: number;
    damage?: number;
    cooldownMs?: number;
    coneRadians?: number;
  };
}

interface SpawnPoint {
  x: number;
  y: number;
  z: number;
}

interface MonsterSpawnBlueprint {
  id: string;
  x: number;
  y: number;
  z: number;
  monsterType?: MonsterSpawnType;
  /** Body size relative to a player; 0 = automatic. */
  size?: number;
  displayName?: string;
  modelUrl?: string;
  modelId?: string;
  level?: number;
  hp?: number;
  damage?: number;
  speed?: number;
  radius?: number;
  waveMin?: number;
  waveMax?: number;
  countPerWave?: number;
  spawnIntervalSec?: number;
}

interface PadZone {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  healPerTick?: number;
  intervalMs?: number;
  /** Stop healing above this percent of max HP; 0 or 100 = heal to full. */
  maxHealPercent?: number;
  damagePerTick?: number;
  /** Authored red-zone "instant kill" toggle, sent as 1/0. */
  instantKill?: number;
  reviveTimeMs?: number;
  /** Max players this pad may revive in one tick. */
  capacity?: number;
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

interface HordeModeSettings {
  warmupSec?: number;
  waveTimeSec?: number;
  intermissionSec?: number;
  maxPlayers?: number;
  startingWave?: number;
  totalWaves?: number;
  waveBuyTimeSec?: number;
  respawnOnWaveClear?: boolean;
  difficultyScale?: number;
  bossEvery?: number;
}

interface MonsterSim {
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  height: number;
  kind: MonsterKind;
  strafeSign: number;
  attackMs: number;
  windupMs: number;
  reach: number;
  bounty: number;
  /** The synced entry clients draw. */
  net: ObstacleState;
  path: NavPoint[];
  nextPathAt: number;
  nextAttackAt: number;
  /** A swing in progress, landing at `at`. */
  strike: { at: number; targetId: string } | null;
  boss?: BossMind;
  /** Off the ground: on a jump pad's arc or a rope. */
  leap?: Leap | null;
  /** No way to walk to its quarry. */
  stumped?: boolean;
  /** Half speed until this moment of the match. */
  slowUntil?: number;
}

const MONSTER_NAMES: Record<MonsterKind, string> = {
  basic: 'Grunt',
  fast: 'Runner',
  brute: 'Brute',
  boss: 'Boss',
  runt: 'Runt',
  giant: 'Giant',
};


/** Moving platforms and doors change where enemies can walk. */
const NAV_REBUILD_MS = 500;

/** The MVP show, then the results. */
const RESULTS_DISPLAY_MS = RESULTS_MS;
/** Fifty boss waves, five apart. */
const MAX_WAVES = 250;
const ENDLESS_WAVES = 999;
const WAVE_CLEAR_PAUSE_MS = 2500;
const HORDE_MATCH_MS = 600_000;
/** @timeout / @surrender player commands. */
const MAX_SQUAD_TIMEOUTS = 3;
const TIMEOUT_DURATION_MS = 60_000;
const SURRENDER_VOTE_DURATION_MS = 30_000;
/** Matches CompetitiveRoom's grace window — a WiFi blip mid-wave used to
 *  permanently eject the player instead of holding their seat, and if they
 *  were the last one alive, ended the match instantly with no chance to
 *  reconnect. */
const RECONNECT_WINDOW_SEC = 120;

/**
 * Horde co-op — up to 4 survivors clear escalating waves from map monster spawns.
 */
export class HordeRoom extends Room<RoomState> {
  /** Base capacity (default 4) + 1 reserved staff-only seat — see the
   * `claims.isStaff` guard in onJoin. */
  maxClients = 5;
  private baseCapacity = 4;
  /** Solo, duo, trio or squad, as picked by whoever opened the room. */
  private squadSize = 4;
  private searchLeftMs = HORDE_SEARCH_MS;
  /** Test play only: pretend this many survivors, to try the difficulty. */
  protected squadOverride = 0;

  private get capacity() {
    return Math.min(this.baseCapacity, this.squadSize);
  }

  private get squadCount() {
    return this.squadOverride || this.state.players.size;
  }
  protected minPlayersToStart = HORDE_MIN_PLAYERS_TO_START;
  private padIndex = new PadSpatialIndex<PlatformState>();
  private monsterNav: NavGraph | null = null;
  /** Matchmade Horde plays through levels and places; test play and plugin modes keep their own map. */
  private levelMode = false;
  private startLevel = 1;
  /** Set between a cleared level and the next wave. */
  private levelBreak = false;
  /** The next place's map, once fetched, waiting for its moment. */
  private nextPlace: { id: string; data: Record<string, unknown> } | null = null;
  private placeId = '';
  private navShape = 0;
  private navBuiltAtMs = 0;
  private bossEvery = DEFAULT_BOSS_EVERY;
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
    damageMonstersNear: (x, y, z, radius, damage) => {
      for (const mon of [...this.monsters]) {
        if (Math.hypot(mon.x - x, mon.y - y) >= radius || Math.abs(mon.z - z) > radius + 2) continue;
        mon.hp -= damage;
        mon.net.hp = Math.max(0, mon.hp);
        this.sendHitFx(undefined, damage, mon.x, mon.y, mon.z + mon.height * 0.85, 'monster');
        if (mon.hp <= 0) this.killMonster(mon.id);
      }
    },
    onPadsMoved: () => this.padIndex.rebuild(this.state.platforms),
    broadcast: (type, payload) => this.broadcast(type, payload),
  });


  private latestInputs = new Map<string, PlayerInput>();
  private simScratch = new Map<string, PlayerSimScratch>();
  private lastObstacleHitAt = new Map<string, number>();
  private lastShotAt = new Map<string, number>();
  private lastAbilityRefreshAt = new Map<string, number>();
  /** Edge-detects shootPressed for semi/bolt fire modes — see the fire loop
   *  below. Without this, holding the trigger fired a "semi-auto"/
   *  "bolt-action" weapon as fast as the cooldown allowed. */
  private wasShootHeld = new Map<string, boolean>();
  private lastHealAt = new Map<string, number>();
  private resultsElapsedMs = 0;
  private worldBounds: WorldBounds = { ...DEFAULT_WORLD_BOUNDS };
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
  /** Player-facing @timeout / @surrender. Horde is co-op (everyone is
   * role='survivor'), so there's a single squad-wide counter/vote, not a
   * per-team one like Deathrun/Competitive. */
  private squadTimeoutsUsed = 0;
  private squadTimeoutResumeAt: number | null = null;
  private surrenderVote: { yes: Set<string>; no: Set<string>; startedAt: number } | null = null;

  private playerSpawns: SpawnPoint[] = [];
  private monsterSpawnPoints: MonsterSpawnBlueprint[] = [];
  private waveAnchors: { waveNumber: number; difficultyMultiplier: number }[] = [];
  private zones = new TriggerZones();
  private healthFloors: PadZone[] = [];
  private redZones: PadZone[] = [];
  private revivePads: PadZone[] = [];
  private staticHazards: ObstacleBlueprint[] = [];
  private customButtons: ButtonZone[] = [];
  private customActions: ActionZone[] = [];
  private customTeleports: TeleportZone[] = [];
  private buttonArmRemaining = new Map<string, number>();
  private lastButtonPressAt = new Map<string, number>();
  private lastTeleportAt = new Map<string, number>();

  private monsters: MonsterSim[] = [];
  private waveSpawnQueue: {
    point: MonsterSpawnBlueprint;
    kind: MonsterSpawnType;
    remaining: number;
    intervalMs: number;
    /** Match clock (not wall clock), so a pause really pauses. */
    nextAt: number;
    /** Boss stage: waits until the rest of the wave is dead. */
    afterClear?: boolean;
    delayMs: number;
  }[] = [];
  private bossStageOpen = false;
  private betweenWavesMs = 0;
  private matchKills = 0;
  private lobbyCountdownMs = LOBBY_COUNTDOWN_MS;
  private matchDurationMs = HORDE_MATCH_MS;
  private waveClearPauseMs = WAVE_CLEAR_PAUSE_MS;
  private maxWaves = MAX_WAVES;
  private startingWave = 1;
  private waveTimeMs = 0;
  private waveElapsedMs = 0;
  private waveBuyTimeMs = 0;
  private respawnOnWaveClear = true;
  private difficultyScale = 1.0;
  private combatPhysOpts: MovementPhysicsOpts = {};
  private platformMotion = new Map<string, PlatformMotionState>();
  private matchElapsedMs = 0;
  /** Authoritative shop pool from map shopSettings (empty = legacy freeform buy). */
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
  private creditsPerKill = 50;
  private creditsPerWaveClear = 100;

  /** The admin's rules, bosses and enemy numbers; re-read as each wave starts. */
  private config = emptyHordeConfig();

  private refreshConfig() {
    void fetchHordeConfig().then((config) => {
      if (config) this.config = config;
    });
  }

  private bossDef() {
    return configuredBoss(this.config, this.state.wave, this.bossEvery);
  }

  /** The admin's choice of boss spacing, else the map's. 0 on the map means no bosses at all. */
  private bossSpacing(): number {
    return this.bossEvery > 0 ? this.config.rules.bossEvery || this.bossEvery : 0;
  }

  onCreate(options?: { squadSize?: unknown; startLevel?: unknown }) {
    this.setState(new RoomState());
    this.levelMode = this.roomName === 'horde';
    const level = Math.floor(Number(options?.startLevel));
    this.startLevel = this.levelMode && checkpoints(MAX_LEVEL).includes(level) ? level : 1;
    this.state.level = this.startLevel;
    if (this.levelMode) this.usePublishedActiveMap = false;
    const asked = Math.floor(Number(options?.squadSize));
    this.squadSize = asked >= 1 && asked <= 4 ? asked : 4;
    this.state.squadSize = this.capacity;
    this.maxClients = this.capacity + 1;
    this.refreshConfig();
    // Match state stream to the sim tick (30 Hz) for smooth movement.
    this.setPatchRate(TICK_DT_MS);
    this.state.modeTag = pluginRoomModeTag(this.roomName, 'horde');
    // Small default arena until MAIN map loads
    this.state.platforms.push(
      ...createFromBlueprints([
        { x: 0, y: 0, z: 0, width: 14, depth: 14, kind: 'solid', height: 0.25, topOnly: true },
      ])
    );
    this.padIndex.rebuild(this.state.platforms);
    this.monsterNav = buildPadNavGraph(Array.from(this.state.platforms));
    this.playerSpawns = [{ x: 0, y: 0, z: 0.5 }];
    this.monsterSpawnPoints = [
      {
        id: 'default_m1',
        x: 6,
        y: 0,
        z: 0.5,
        monsterType: 'mixed',
        waveMin: 1,
        countPerWave: 3,
        spawnIntervalSec: 1.2,
      },
    ];

    this.onMessage('input', (client, input: unknown) => {
      if (!this.state.players.get(client.sessionId)) return;
      this.latestInputs.set(client.sessionId, {
        ...defaultInput(),
        ...this.latestInputs.get(client.sessionId),
        ...sanitizeInput(input),
      });
    });

    this.onMessage('forceStart', (client) => {
      if (this.state.phase !== 'lobby') return;
      if (!this.adminSessions.has(client.sessionId)) return;
      if (this.state.players.size < 1) return;
      // Admin can launch even alone — skip waiting for a full squad of 4.
      this.state.phase = 'countdown';
      this.state.countdownMs = this.lobbyCountdownMs;
      console.log(
        `[HordeRoom] admin forceStart (${this.state.players.size} player(s))`
      );
    });

    this.onMessage('startNow', (client) => {
      if (this.state.phase !== 'lobby' || !this.state.players.get(client.sessionId)) return;
      this.beginCountdown();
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
      // Allowed during lobby countdown or between-waves intermission (playing + betweenWavesMs > 0).
      const canBuy =
        this.state.phase === 'countdown' ||
        this.levelBreak ||
        (this.state.phase === 'playing' && this.betweenWavesMs > 0 && this.waveBuyTimeMs > 0 &&
          this.betweenWavesMs <= this.waveBuyTimeMs);
      if (!canBuy && !this.freeShop) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      let combatRaw: Record<string, unknown> = { ...preset };
      let price = 0;
      let weaponId = typeof preset.itemId === 'string' ? preset.itemId : '';
      let modelUrl = '';
      const pool: HordeRoom['shopItems'] = this.freeShop ? testShopPool(this.shopItems) : this.shopItems;
      if (pool.length > 0) {
        const hit = weaponId
          ? pool.find((it) => it.id === weaponId && it.enabled !== false)
          : undefined;
        if (!hit) return;
        if (
          !this.freeShop &&
          Array.isArray(hit.modes) && hit.modes.length && !hit.modes.includes('horde')) return;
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

        // Horde is co-op — everyone is on the same side, so "team" scope is
        // functionally identical to "all" here. Still honor the field the
        // client sent for a consistent message shape across modes.
        const scope: 'all' | 'team' = payload?.scope === 'team' ? 'team' : 'all';
        this.broadcast('chat', {
          sessionId: client.sessionId,
          username: player.username,
          text,
          scope,
          at: now,
        });

        const mention = detectStaffMention(text);
        if (mention) {
          void reportChatFlag({
            mode: 'horde',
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
          console.error('[HordeRoom] adminBan failed:', result.error);
        }
      }
    );

    this.onMessage('refreshAbilities', (client) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const now = Date.now();
      const last = this.lastAbilityRefreshAt.get(client.sessionId) ?? 0;
      if (now - last < 750) return;
      this.lastAbilityRefreshAt.set(client.sessionId, now);
      void refreshPlayerAbilitiesFromTrustedLoadout(player);
    });

    this.onMessage('usePowerup', (client, payload: { slot?: number } | undefined) => {
      if (this.state.phase !== 'playing' || this.state.adminPaused) return;
      const player = this.state.players.get(client.sessionId);
      const slot = Number(payload?.slot);
      if (!player || !Number.isInteger(slot) || slot < 0 || slot > 4) return;
      // Practice rooms (free shop) never touch the player's real stock.
      void usePowerupSlot(player, slot, { world: this.powerupWorld(), free: this.freeShop });
    });

    this.onMessage('activateAbility', (client, payload: { ability?: string } | undefined) => {
      // Nothing to use a power on before the first wave or after the match.
      if (this.state.phase !== 'playing') return;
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
        // Generic burst "radius_damage" dispatch — works for the original
        // Thunder Bolt power AND any custom power reusing this template.
        // Horde is co-op vs AI monsters, so this hits monsters, not
        // teammates (it used to loop `this.state.players`, which meant
        // activating it only ever damaged your own team and never the
        // monsters it's meant to kill).
        const stats = getBurstEffectStatsByKey(payload.ability, level);
        const radius = stats.kind === 'radius_damage' ? stats.radiusMeters || 0 : 0;
        const damage = stats.kind === 'radius_damage' ? stats.damage || 0 : 0;
        if (radius > 0 && damage > 0) {
          this.reactive.blast(player.x, player.y, player.z, radius, damage, 0, true);
          const hits: MonsterSim[] = [];
          for (const mon of this.monsters) {
            const dx = mon.x - player.x;
            const dy = mon.y - player.y;
            if (Math.hypot(dx, dy) <= radius) hits.push(mon);
          }
          for (const mon of hits) {
            mon.hp -= damage;
            mon.net.hp = Math.max(0, mon.hp);
            this.sendHitFx(client.sessionId, damage, mon.x, mon.y, mon.z + mon.height * 0.85, 'monster');
            if (mon.hp <= 0) this.killMonster(mon.id, client.sessionId);
          }
        }
      }
    });

    this.onMessage('buyPowerUp', (client, data: { powerUpId?: string }) => {
      const canBuy =
        this.state.phase === 'countdown' ||
        (this.state.phase === 'playing' && this.betweenWavesMs > 0 && this.waveBuyTimeMs > 0 &&
          this.betweenWavesMs <= this.waveBuyTimeMs);
      if (!canBuy && !this.freeShop) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.powerUpId === 'string' ? data.powerUpId : '';
      const hit = this.shopPowerUps.find((p) => p.id === id && p.enabled !== false);
      if (!hit) return;
      if (Array.isArray(hit.modes) && hit.modes.length && !hit.modes.includes('horde')) return;
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (price > 0 && player.credits < price) return;
      if (!applyPowerUp(player, String(hit.effect || hit.id), Date.now())) return;
      if (price > 0) player.credits = Math.max(0, player.credits - price);
    });

    this.onMessage('buyWeaponSkin', (client, data: { skinId?: string }) => {
      const canBuy =
        this.state.phase === 'countdown' ||
        (this.state.phase === 'playing' && this.betweenWavesMs > 0 && this.waveBuyTimeMs > 0 &&
          this.betweenWavesMs <= this.waveBuyTimeMs);
      if (!canBuy && !this.freeShop) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.skinId === 'string' ? data.skinId : '';
      const hit = this.shopSkins.find((s) => s.id === id && s.enabled !== false);
      if (!hit) return;
      if (Array.isArray(hit.modes) && hit.modes.length && !hit.modes.includes('horde')) return;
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
      // The places decide the map here, not whoever joined first.
      if (this.levelMode) return;

      const platforms = data?.platforms as PlatformBlueprint[] | undefined;
      if (!Array.isArray(platforms) || platforms.length === 0) return;
      this.customMapLoaded = true;

      this.applyModeSettings(data);
      this.applyShopSettings(data);

      while (this.state.platforms.length > 0) this.state.platforms.pop();
      this.state.platforms.push(...createFromBlueprints(platforms));
      this.padIndex.rebuild(this.state.platforms);
    this.monsterNav = buildPadNavGraph(Array.from(this.state.platforms));
      this.solidFx.load(platforms);
      this.reactive.load(platforms, this.state);
      this.platformMotion.clear();
      this.matchElapsedMs = 0;

      this.staticHazards = Array.isArray(data?.obstacles)
        ? (data.obstacles as ObstacleBlueprint[])
        : [];
      this.rebuildStaticObstacles();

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

      if (Array.isArray(data?.playerSpawns) && (data.playerSpawns as SpawnPoint[]).length) {
        this.playerSpawns = (data.playerSpawns as SpawnPoint[]).map((s) => ({ ...s }));
      } else if (data?.spawn) {
        this.playerSpawns = [{ ...(data.spawn as SpawnPoint) }];
      }

      this.monsterSpawnPoints = Array.isArray(data?.monsterSpawns)
        ? (data.monsterSpawns as MonsterSpawnBlueprint[]).map((m) => ({ ...m }))
        : this.monsterSpawnPoints;
      this.waveAnchors = Array.isArray(data?.waveAnchors)
        ? (data.waveAnchors as { waveNumber: number; difficultyMultiplier: number }[]).map((w) => ({
            ...w,
          }))
        : [];

      this.healthFloors = Array.isArray(data?.healthFloors)
        ? (data.healthFloors as PadZone[])
        : [];
      this.redZones = Array.isArray(data?.redZones) ? (data.redZones as PadZone[]) : [];
      this.revivePads = Array.isArray(data?.revivePads) ? (data.revivePads as PadZone[]) : [];
      this.customButtons = Array.isArray(data?.buttons) ? (data.buttons as ButtonZone[]) : [];
      this.zones.load(data?.triggerZones);
      this.customActions = Array.isArray(data?.actions) ? (data.actions as ActionZone[]) : [];
      this.customTeleports = Array.isArray(data?.teleports)
        ? (data.teleports as TeleportZone[])
        : [];
      this.buttonArmRemaining.clear();

      if (data.worldBounds) {
        this.worldBounds = { ...(data.worldBounds as WorldBounds) };
      }

      Array.from(this.state.players.values()).forEach((player, index) => {
        this.applySpawnPosition(player, index);
        player.vz = 0;
      });

      console.log(
        `[HordeRoom] map loaded: ${platforms.length} pads, ${this.monsterSpawnPoints.length} monster spawns`
      );
      this.mapPlugins.load(data);
      this.shopItems = mergeShopPool(
        this.shopItems,
        this.mapPlugins.shopPool() as Parameters<typeof mergeShopPool>[1]
      );
    });

    void ensurePowerDefinitionsLoaded();

    this.syncActiveMapFromCloud();
          if (this.levelMode) void this.showPlace(this.startLevel, !this.placeId);

    // Defense-in-depth alongside sanitizeInput above: no code path in the sim
    // should be able to throw here anymore, but there's no process-level
    // uncaughtException handler either — an uncaught throw in this callback
    // would otherwise crash the whole Node process, killing every room/match
    // on this server instance, not just this one. Skip the tick instead.
    this.setSimulationInterval(fixedStep(TICK_DT_MS, () => {
      try {
        this.update(TICK_DT_MS);
      } catch (err) {
        console.error('[HordeRoom] tick error — skipping frame', err);
      }
    }), TICK_DT_MS / 4);
  }

  private applyModeSettings(data: Record<string, unknown>) {
    const settings = mergeModeRules(
      pluginModeRules(this.roomName),
      'horde',
      (data?.modeSettings as { horde?: HordeModeSettings } | undefined)?.horde
    );
    if (settings) {
      if (typeof settings.warmupSec === 'number' && Number.isFinite(settings.warmupSec)) {
        this.lobbyCountdownMs = Math.max(0, settings.warmupSec) * 1000;
      }
      if (
        typeof settings.intermissionSec === 'number' &&
        Number.isFinite(settings.intermissionSec)
      ) {
        this.waveClearPauseMs = Math.max(0, settings.intermissionSec) * 1000;
      }
      if (typeof settings.maxPlayers === 'number' && Number.isFinite(settings.maxPlayers)) {
        this.baseCapacity = Math.max(1, Math.min(4, Math.floor(settings.maxPlayers)));
        // +1 reserved staff-only seat — see the claims.isStaff guard in onJoin.
        this.maxClients = this.capacity + 1;
        this.state.squadSize = this.capacity;
      }
      if (
        typeof settings.startingWave === 'number' &&
        Number.isFinite(settings.startingWave)
      ) {
        this.startingWave = Math.max(1, Math.floor(settings.startingWave));
        this.maxWaves = Math.max(this.maxWaves, this.startingWave);
      }
      if (typeof settings.waveTimeSec === 'number' && Number.isFinite(settings.waveTimeSec)) {
        this.waveTimeMs = settings.waveTimeSec > 0 ? Math.max(1, settings.waveTimeSec) * 1000 : 0;
      }
      if (typeof settings.totalWaves === 'number' && Number.isFinite(settings.totalWaves)) {
        // 0 = endless: waves keep coming until the squad falls or time runs out.
        this.maxWaves =
          settings.totalWaves > 0 ? Math.max(1, Math.floor(settings.totalWaves)) : ENDLESS_WAVES;
      }
      if (typeof settings.waveBuyTimeSec === 'number' && Number.isFinite(settings.waveBuyTimeSec)) {
        this.waveBuyTimeMs = Math.max(0, settings.waveBuyTimeSec) * 1000;
      }
      if (typeof settings.respawnOnWaveClear === 'boolean') {
        this.respawnOnWaveClear = settings.respawnOnWaveClear;
      }
      if (typeof settings.difficultyScale === 'number' && Number.isFinite(settings.difficultyScale)) {
        this.difficultyScale = Math.max(0.1, settings.difficultyScale);
      }
      if (typeof settings.bossEvery === 'number' && Number.isFinite(settings.bossEvery)) {
        this.bossEvery = Math.max(0, Math.floor(settings.bossEvery));
      }
    }
  }

  private applyShopSettings(data: Record<string, unknown>) {
    const shopRaw = data?.shopSettings as {
      items?: unknown[];
      powerUps?: unknown[];
      skins?: unknown[];
      startingCredits?: number;
      creditsPerKill?: number;
      creditsPerWaveClear?: number;
    } | undefined;
    if (shopRaw?.items && Array.isArray(shopRaw.items)) {
      this.shopItems = shopRaw.items.filter(
        (it) =>
          !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
      ) as HordeRoom['shopItems'];
    }
    if (shopRaw?.powerUps && Array.isArray(shopRaw.powerUps)) {
      this.shopPowerUps = shopRaw.powerUps.filter(
        (it) =>
          !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
      ) as HordeRoom['shopPowerUps'];
    }
    if (shopRaw?.skins && Array.isArray(shopRaw.skins)) {
      this.shopSkins = shopRaw.skins.filter(
        (it) =>
          !!it && typeof it === 'object' && typeof (it as { id?: unknown }).id === 'string'
      ) as HordeRoom['shopSkins'];
    }
    const previousCredits = this.startingCredits;
    if (typeof shopRaw?.startingCredits === 'number' && Number.isFinite(shopRaw.startingCredits)) {
      this.startingCredits = Math.max(0, shopRaw.startingCredits);
    }
    if (typeof shopRaw?.creditsPerKill === 'number' && Number.isFinite(shopRaw.creditsPerKill)) {
      this.creditsPerKill = Math.max(0, shopRaw.creditsPerKill);
    }
    if (
      typeof shopRaw?.creditsPerWaveClear === 'number' &&
      Number.isFinite(shopRaw.creditsPerWaveClear)
    ) {
      this.creditsPerWaveClear = Math.max(0, shopRaw.creditsPerWaveClear);
    }
    shiftStartingCredits(this.state.players.values(), previousCredits, this.startingCredits);
  }

  /**
   * Re-sync platforms/spawns/settings from the cloud Active map. Called at
   * room creation and again on every results→lobby round reset — a room can
   * live across many rounds, so without the second call a map republished
   * mid-session (taller walls, moved spawns) never reaches players until an
   * admin manually restarts Colyseus.
   */
  /** Fetch a place and show it: walls, spawns and routes change under everyone's feet. */
  protected async showPlace(level: number, withSettings = false): Promise<void> {
    const { id } = placeOfLevel(level);
    const data = id === this.placeId ? null : await fetchHordePlace(id);
    if (data) this.applyPlace(id, data, withSettings);
    this.state.placeKey = placeKeyOf(level);
  }

  private applyPlace(id: string, data: Record<string, unknown>, withSettings: boolean) {
    if (!this.applyMapGeometry(data)) return;
    this.placeId = id;
    if (withSettings) this.applyMapSettings(data);
  }

  /** The published map's waves, economy and shop. */
  private applyMapSettings(data: Record<string, unknown>) {
    this.applyModeSettings(data);
    this.applyShopSettings(data);
    this.mapPlugins.load(data);
    this.shopItems = mergeShopPool(
      this.shopItems,
      this.mapPlugins.shopPool() as Parameters<typeof mergeShopPool>[1]
    );
  }

  private syncActiveMapFromCloud(force = false) {
    if (!this.usePublishedActiveMap) return;
    void fetchActiveMapPayload(publishedMapModeKey(this.roomName)).then((active) => {
      if (!active) return;
      if (this.customMapLoaded && !force) return;
      if (!this.applyMapGeometry(active.payload)) return;
      console.log(`[HordeRoom] MAIN map loaded from server (${active.name})`);
      this.applyMapSettings(active.payload as Record<string, unknown>);
    });
  }

  // Map documents are untyped JSON.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private applyMapGeometry(data: Record<string, any>): boolean {
      const pads = data.platforms as PlatformBlueprint[] | undefined;
      if (!Array.isArray(pads) || pads.length === 0) return false;
      while (this.state.platforms.length > 0) this.state.platforms.pop();
      this.state.platforms.push(...createFromBlueprints(pads));
      this.padIndex.rebuild(this.state.platforms);
      this.monsterNav = buildPadNavGraph(Array.from(this.state.platforms));
      this.solidFx.load(pads);
      this.reactive.load(pads, this.state);
      this.platformMotion.clear();
      this.matchElapsedMs = 0;
      this.staticHazards = Array.isArray(data.obstacles)
        ? (data.obstacles as ObstacleBlueprint[])
        : [];
      this.rebuildStaticObstacles();
      if (Array.isArray(data.playerSpawns) && (data.playerSpawns as unknown[]).length) {
        this.playerSpawns = (data.playerSpawns as { x: number; y: number; z: number }[]).map(
          (s) => ({ ...s })
        );
      }
      if (Array.isArray(data.monsterSpawns)) {
        this.monsterSpawnPoints = data.monsterSpawns as MonsterSpawnBlueprint[];
      }
      this.waveAnchors = Array.isArray(data.waveAnchors)
        ? (data.waveAnchors as { waveNumber: number; difficultyMultiplier: number }[])
        : [];
      this.healthFloors = Array.isArray(data.healthFloors)
        ? (data.healthFloors as PadZone[])
        : [];
      this.redZones = Array.isArray(data.redZones) ? (data.redZones as PadZone[]) : [];
      this.revivePads = Array.isArray(data.revivePads)
        ? (data.revivePads as PadZone[])
        : [];
      this.customButtons = Array.isArray(data.buttons) ? (data.buttons as ButtonZone[]) : [];
      this.zones.load(data.triggerZones);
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
      Array.from(this.state.players.values()).forEach((player, index) => {
        this.applySpawnPosition(player, index);
        player.vz = 0;
      });
      return true;
  }

  /**
   * With this defined, Colyseus catches errors thrown by message handlers and
   * timers. Without it one bad message from one player stops the whole server.
   */
  onUncaughtException(error: Error, methodName: string) {
    console.error(`[HordeRoom] error in ${methodName}`, error);
  }

  onAuth(_client: Client, options: JoinOptions): GameJoinClaims {
    return authenticateJoin(options);
  }

  private readonly heldSeats = new HeldSeats();

  async onJoin(client: Client, options: JoinOptions) {
    const claims = claimsFromAuth(client.auth, options);

    if (this.levelMode && this.startLevel > 1) {
      const highest = await fetchHighestLevel(claims.userId);
      if (highest !== null && !checkpoints(highest).includes(this.startLevel)) throw new Error('You have not reached that level yet');
    }

    await this.heldSeats.release(claims.userId);

    // The last seat (maxClients = baseCapacity + 1) is reserved for staff —
    // regular players cap out at baseCapacity even though maxClients is higher.
    if (!claims.isStaff && this.state.players.size - this.staffSessions.size >= this.capacity) {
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
    player.role = 'survivor';
    player.kp = claims.kp;
    const trusted = await fetchTrustedLoadout(player.userId, options.loadoutToken);
    applyLoadoutToPlayer(player, trusted ?? options);
    applyAbilityStatsToPlayer(player, trusted?.abilityStatBonuses);
    applyAbilityLevelsToPlayer(player, trusted?.abilityLevels ?? null);
    await initPlayerPowerups(player, true);
    player.health = getMaxHealth(player);
    player.energy = getMaxEnergyFor(player);
    this.applySpawnPosition(player, this.state.players.size);
    const usedColors = Array.from(this.state.players.values()).map((p) => p.bodyColorIndex);
    player.bodyColorIndex = nextHordeColor(usedColors);
    player.credits = this.openingCredits;
    rememberWeapon(player);

    this.state.players.set(client.sessionId, player);
    if (this.state.phase === 'playing') {
      void startRoundPowerups(player, this.state.matchId, this.powerupWorld());
    }
    this.latestInputs.set(client.sessionId, defaultInput());
    this.simScratch.set(client.sessionId, createSimScratch());
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.capacity);
  }

  async onLeave(client: Client, consented: boolean) {
    const player = this.state.players.get(client.sessionId);
    // Unexpected drop (crash, network blip, tab kill) mid-wave — hold the
    // seat open so the player can rejoin, same grace window CompetitiveRoom
    // already has. Without this, HordeRoom permanently ejected on ANY
    // disconnect, and if the disconnecting player was the last one alive it
    // ended the match instantly — a WiFi blip could turn into an
    // unrecoverable loss with zero chance to reconnect.
    if (!consented && player && this.state.phase === 'playing') {
      try {
        await this.heldSeats.hold(player.userId, this.allowReconnection(client, RECONNECT_WINDOW_SEC));
        console.log(`[HordeRoom] ${player.username} reconnected`);
        return;
      } catch {
        // Window expired without a reconnect — fall through to full cleanup.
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
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.capacity);
    this.lastChatAt.delete(client.sessionId);
    this.mutedUntil.delete(client.sessionId);
    this.steamIdBySession.delete(client.sessionId);
    if (this.hostSessionId === client.sessionId) {
      this.hostSessionId = this.state.players.keys().next().value ?? null;
    }
    if (this.state.phase === 'playing') {
      const alive = Array.from(this.state.players.values()).filter((p) => p.isAlive);
      if (alive.length === 0) this.endMatch('horde');
    }
  }

  private applySpawnPosition(player: PlayerState, laneIndex: number) {
    const spawn = this.playerSpawns[laneIndex % Math.max(1, this.playerSpawns.length)];
    const laneSpread = ((laneIndex % 4) - 1.5) * 0.7;
    if (spawn) {
      player.x = spawn.x;
      player.y = spawn.y + laneSpread;
      player.z = spawn.z;
      return;
    }
    player.x = SPAWN_X;
    player.y = (((laneIndex % 4) + 1) / 5) * WORLD_HEIGHT;
    player.z = SPAWN_Z;
  }

  private rebuildStaticObstacles() {
    while (this.state.obstacles.length > 0) this.state.obstacles.pop();
    if (this.staticHazards.length) {
      this.state.obstacles.push(...createObstaclesFromBlueprints(this.staticHazards));
    }
    for (const zone of this.redZones) {
      const o = new ObstacleState();
      o.id = zone.id || `red_${Math.random().toString(36).slice(2, 8)}`;
      o.kind = 'damage';
      o.x = zone.x;
      o.y = zone.y;
      o.z = zone.z;
      o.width = zone.width;
      o.height = Math.max(zone.height, 1.2);
      o.instantKill = !!zone.instantKill;
      o.damage = o.instantKill ? 9999 : zone.damagePerTick ?? 15;
      o.intervalMs = zone.intervalMs ?? 500;
      o.activeMs = 999999;
      o.alwaysActive = true;
      o.active = true;
      this.state.obstacles.push(o);
    }
  }

  private beginCountdown() {
    this.searchLeftMs = HORDE_SEARCH_MS;
    this.state.phase = 'countdown';
    this.state.countdownMs = this.lobbyCountdownMs;
  }

  private update(dtMs: number) {
    if (this.state.adminPaused) {
      if (this.squadTimeoutResumeAt !== null && Date.now() >= this.squadTimeoutResumeAt) {
        this.state.adminPaused = false;
        this.squadTimeoutResumeAt = null;
        this.systemMessage('Timeout over — match resumed.');
      } else {
        return;
      }
    }
    if (
      this.surrenderVote &&
      Date.now() - this.surrenderVote.startedAt > SURRENDER_VOTE_DURATION_MS
    ) {
      this.systemMessage('Surrender vote expired without a majority.');
      this.surrenderVote = null;
    }
    switch (this.state.phase) {
      case 'lobby': {
        if (this.state.players.size === 0) {
          this.searchLeftMs = HORDE_SEARCH_MS;
          break;
        }
        this.searchLeftMs -= dtMs;
        this.state.countdownMs = Math.max(0, this.searchLeftMs);
        const full = this.state.players.size >= Math.min(this.minPlayersToStart, this.capacity);
        if (full || this.searchLeftMs <= 0) this.beginCountdown();
        break;
      }
      case 'countdown':
        this.state.countdownMs -= dtMs;
        this.state.buyPhaseMs = Math.max(0, this.state.countdownMs);
        if (this.state.countdownMs <= 0) this.startMatch();
        break;
      case 'playing':
        this.tickPlaying(dtMs);
        break;
      case 'results':
        this.state.buyPhaseMs = 0;
        this.resultsElapsedMs += dtMs;
        if (this.resultsElapsedMs >= RESULTS_DISPLAY_MS) {
          this.state.phase = 'lobby';
          this.state.winnerRole = '';
          this.state.wave = 0;
          this.state.monstersAlive = 0;
          this.state.rewardsReady = false;
          this.clearMonsters();
          Array.from(this.state.players.values()).forEach((player, i) => {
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
            player.credits = this.openingCredits;
            player.shieldHp = 0;
            restoreWeapon(player);
            this.applySpawnPosition(player, i);
          });
          this.syncActiveMapFromCloud(true);
          if (this.levelMode) void this.showPlace(this.startLevel, !this.placeId);
        }
        break;
    }
  }

  /** A later checkpoint comes with money for the waves it skipped, spendable before the start. */
  private get openingCredits() {
    const skipped = this.levelMode ? firstWaveOfLevel(this.startLevel, this.bossSpacing() || 5) - 1 : 0;
    return this.startingCredits + skipped * CREDITS_PER_SKIPPED_WAVE;
  }

  private startMatch() {
    this.matchKills = 0;
    this.state.teamKills = 0;
    this.state.wave = 0;
    this.state.winnerRole = '';
    this.state.matchId = `${this.roomId}-${Date.now()}`;
    this.state.rewardsReady = false;
    this.clearMonsters();

    Array.from(this.state.players.values()).forEach((player, i) => {
      player.role = 'survivor';
      player.health = getMaxHealth(player);
      player.energy = getMaxEnergyFor(player);
      player.isAlive = true;
      player.hasFinished = false;
      player.kills = 0; player.deaths = 0;
      resetShowTally(player);
      player.killStreak = 0;
      player.score = 0;
      player.distance = 0;
      player.xpEarned = 0;
      player.vpEarned = 0;
      player.kpDelta = 0;
      this.applySpawnPosition(player, i);
      player.vz = 0;
      this.simScratch.set(player.sessionId, createSimScratch());
    });

    this.state.phase = 'playing';
    this.state.matchTimeRemainingMs = -1;
    this.levelBreak = false;
    this.nextPlace = null;
    if (this.levelMode) {
      const every = this.bossSpacing() || 5;
      this.startingWave = firstWaveOfLevel(this.startLevel, every);
      this.maxWaves = MAX_LEVEL * every;
    }
    this.matchElapsedMs = 0;
    for (const p of this.state.players.values()) {
      void startRoundPowerups(p, this.state.matchId, this.powerupWorld());
    }
    this.platformMotion.clear();
    // Never reset before — this room cycles results -> lobby -> new match
    // without disposing, so the squad's 3-timeout budget (and any leftover
    // surrender vote) silently persisted and depleted across consecutive
    // matches hosted by the same room instance instead of resetting per-match.
    this.squadTimeoutsUsed = 0;
    this.surrenderVote = null;
    this.beginWave(this.startingWave);
  }

  /** Wave Anchor override for this wave number, on top of the mode-wide difficultyScale. */
  private waveDifficultyMult(wave: number): number {
    const anchor = this.waveAnchors.find((w) => w.waveNumber === wave);
    return anchor ? anchor.difficultyMultiplier : 1;
  }

  protected beginWave(wave: number) {
    this.levelBreak = false;
    this.state.wavesPerLevel = this.bossSpacing() || 5;
    this.state.level = levelOfWave(wave, this.state.wavesPerLevel);
    if (this.levelMode) this.state.placeKey = placeKeyOf(this.state.level);
    if (wave <= this.startingWave) {
      this.bossesBeaten = [];
      this.bossFinalBlows.clear();
    }
    this.refreshConfig();
    this.state.wave = wave;
    this.betweenWavesMs = 0;
    this.state.buyPhaseMs = 0;
    this.waveElapsedMs = 0;
    this.clearMonsters();
    this.waveSpawnQueue = [];

    // Respawn downed players when a wave begins (after intermission).
    if (this.respawnOnWaveClear && wave > this.startingWave) {
      const players = Array.from(this.state.players.values());
      players.forEach((player, index) => {
        if (!player.isAlive) {
          player.health = getMaxHealth(player);
          player.isAlive = true;
          this.applySpawnPosition(player, index);
        }
      });
    }

    const points = this.monsterSpawnPoints.length
      ? this.monsterSpawnPoints
      : [{ id: 'fallback', x: 5, y: 0, z: 0.5, monsterType: 'mixed' as const, countPerWave: 4 }];
    this.waveSpawnQueue = planWave<MonsterSpawnBlueprint>({
      wave,
      maxWaves: this.maxWaves,
      points,
      difficultyScale: this.difficultyScale,
      waveMult: this.waveDifficultyMult(wave),
      players: this.squadCount,
      bossEvery: this.bossSpacing(),
      bossCrowd: this.config.rules.bossCrowd,
    }).map((g) => ({
      point: g.point,
      kind: g.kind,
      remaining: g.count,
      intervalMs: g.intervalMs,
      nextAt: this.matchElapsedMs + g.delayMs,
      afterClear: g.afterClear,
      delayMs: g.delayMs,
    }));
    this.bossStageOpen = false;
  }

  /** Until then everything holds still while a boss is introduced. */
  private bossIntroUntil = 0;

  /** The direction with the most open floor, so the introduction camera has room. */
  private openFacing(x: number, y: number, z: number): number {
    const toward = Array.from(this.state.players.values()).find((p) => p.isAlive);
    const preferred = toward ? Math.atan2(toward.y - y, toward.x - x) : 0;
    let best = preferred;
    let bestScore = -1;
    for (let i = 0; i < 16; i++) {
      const angle = preferred + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 8);
      let open = 0;
      while (open < 9) {
        const at = navCellKey(x + Math.cos(angle) * (open + 1), y + Math.sin(angle) * (open + 1));
        const floor = this.monsterNav?.heightAt.get(at);
        if (this.monsterNav && (!this.monsterNav.walkable.has(at) || floor === undefined || floor > z + 1)) break;
        open += 1;
      }
      if (open > bestScore) {
        bestScore = open;
        best = angle;
      }
    }
    return best;
  }

  /** Marked floor waiting to go off. */
  private dangerZones: { at: number; x: number; y: number; z: number; radius: number; damage: number; kind: 'fire' | 'acid' }[] = [];

  private landDangerZones(players: PlayerState[], clock: number) {
    this.dangerZones = this.dangerZones.filter((zone) => {
      if (clock < zone.at) return true;
      for (const p of players) {
        if (Math.hypot(p.x - zone.x, p.y - zone.y) > zone.radius + PLAYER_RADIUS || Math.abs(p.z - zone.z) > 1.6) continue;
        this.damagePlayer(p, zone.damage);
        if (zone.kind === 'acid') this.clients.find((c) => c.sessionId === p.sessionId)?.send('acidHit', {});
      }
      return false;
    });
  }

  /** Test console: drop everything but the boss, so its moves can be watched. */
  protected keepOnlyBosses() {
    for (const mon of this.monsters.filter((m) => m.kind !== 'boss')) {
      const i = this.state.obstacles.indexOf(mon.net);
      if (i >= 0) this.state.obstacles.splice(i, 1);
    }
    this.monsters = this.monsters.filter((m) => m.kind === 'boss');
    for (const q of this.waveSpawnQueue) if (q.kind !== 'boss') q.remaining = 0;
    this.state.monstersAlive = this.monsters.length;
  }

  private clearMonsters() {
    this.dangerZones = [];
    this.campers.clear();
    this.bossIntroUntil = 0;
    // Remove monster obstacles (ids starting with mon_)
    for (let i = this.state.obstacles.length - 1; i >= 0; i--) {
      if (this.state.obstacles[i].id.startsWith('mon_')) {
        this.state.obstacles.splice(i, 1);
      }
    }
    this.monsters = [];
    this.state.monstersAlive = 0;
  }

  private spawnMonster(point: MonsterSpawnBlueprint, asked: MonsterSpawnType) {
    const built = buildMonster({
      point,
      kind: asked,
      wave: this.state.wave,
      difficultyScale: this.difficultyScale,
      waveMult: this.waveDifficultyMult(this.state.wave),
      players: this.squadCount,
      stats: this.config.monsters,
    });
    // A spawner's own name and model don't dress up the automatic boss.
    const ownLook = built.kind !== 'boss' || point.monsterType === 'boss';
    const id = `mon_${Math.random().toString(36).slice(2, 9)}`;
    const obs = new ObstacleState();
    obs.id = id;
    obs.kind = 'damage';
    obs.monsterKind = built.kind;
    obs.elite = built.elite;
    obs.x = point.x + (Math.random() - 0.5) * 1.2;
    obs.y = point.y + (Math.random() - 0.5) * 1.2;
    obs.z = point.z;
    obs.width = built.radius * 2;
    obs.depth = built.radius * 2;
    obs.height = built.height;
    obs.hp = built.hp;
    obs.maxHp = built.hp;
    obs.damage = built.damage;
    obs.intervalMs = built.attackMs;
    obs.activeMs = 999999;
    obs.alwaysActive = true;
    obs.active = true;
    obs.modelUrl = ownLook ? point.modelUrl ?? '' : '';
    obs.modelId = ownLook ? point.modelId ?? '' : '';
    // Older maps carry the type itself as a name; that isn't worth a nameplate.
    const name = (point.displayName ?? '').trim();
    obs.displayName = ownLook && !/^(basic|fast|brute|boss|runt|giant|mixed|custom)$/i.test(name) ? name : '';
    // The automatic boss is the next of the fifty; a mapper's own keeps its authored numbers.
    const def = built.kind === 'boss' ? configuredBoss(this.config, this.state.wave, this.bossSpacing()) : null;
    if (def && !obs.displayName) obs.displayName = def.name;
    if (def && !ownLook) {
      obs.hp = obs.maxHp = Math.round(built.hp * def.hp);
      obs.width = obs.depth = built.radius * 2 * def.size;
      obs.height = built.height * def.size;
      obs.modelUrl = def.modelUrl;
    }
    if (def) obs.bossLook = bossLookJson(def, this.config.rules);
    if (built.kind === 'boss' && this.config.rules.introSeconds > 0) {
      this.bossIntroUntil = this.matchElapsedMs + this.config.rules.introSeconds * 1000;
      obs.power = 'intro';
      obs.facing = this.openFacing(obs.x, obs.y, obs.z);
    }
    this.state.obstacles.push(obs);

    this.monsters.push({
      id,
      x: obs.x,
      y: obs.y,
      z: obs.z,
      hp: built.hp,
      speed: built.speed,
      damage: built.damage,
      radius: built.radius,
      height: built.height,
      kind: built.kind,
      strafeSign: Math.random() < 0.5 ? -1 : 1,
      attackMs: built.attackMs,
      windupMs: built.windupMs,
      reach: built.reach,
      bounty: built.bounty,
      net: obs,
      path: [],
      nextPathAt: 0,
      // A freshly spawned enemy needs a moment before its first swing.
      nextAttackAt: this.matchElapsedMs + 600,
      strike: null,
    });
    this.state.monstersAlive = this.monsters.length;
  }

  private tickPlaying(dtMs: number) {
    tallySurvival(this.state.players.values(), dtMs);
    this.matchElapsedMs += dtMs;

    this.state.motionElapsedMs = this.matchElapsedMs;
    const platformDeltas = tickMovingPlatforms(
      this.state.platforms,
      this.platformMotion,
      this.matchElapsedMs
    );
    this.padIndex.rebuild(this.state.platforms);
    if (!this.monsterNav || Math.abs(this.matchElapsedMs - this.navBuiltAtMs) >= NAV_REBUILD_MS) {
      this.navBuiltAtMs = this.matchElapsedMs;
      // Rebuilt only when something actually moved, opened or was added.
      let shape = this.state.platforms.length;
      for (const p of this.state.platforms) shape = (shape * 31 + p.x * 7 + p.y * 11 + p.z * 13 + p.width + p.depth * 3 + (p.open ? 17 : 0)) % 1_000_000_007;
      if (!this.monsterNav || shape !== this.navShape) {
        this.monsterNav = buildPadNavGraph(Array.from(this.state.platforms));
        this.navShape = shape;
      }
    }
    this.tickSolidFx();
    this.tickReactive(dtMs);
    this.tickSpawnQueue();
    this.tickMonsters(dtMs / 1000);
    this.tickButtonArming(dtMs);
    this.tickPlayers(dtMs, platformDeltas);
    this.zones.tick(this.state.players.values(), Date.now(), {
      damage: (p, a) => this.damagePlayer(p, a),
      message: (id, text) => this.clients.find((c) => c.sessionId === id)?.send('zoneMessage', { text }),
    });
    this.tickPads();

    const alivePlayers = Array.from(this.state.players.values()).filter((p) => p.isAlive);
    if (alivePlayers.length === 0) {
      this.endMatch('horde');
      return;
    }

    // A timed wave (waveTimeSec) used to jump straight to beginWave() the
    // instant its clock ran out, completely bypassing the "wave clear" block
    // below — the only place creditsPerWaveClear is granted and the
    // between-wave buy window opens. Any map using waveTimeSec had a
    // permanently dead economy: no wave-clear credits, no buy phase, ever.
    // Clearing monsters/queue here (mirroring what beginWave() itself does)
    // and falling into the shared block below fixes that while keeping the
    // "time's up, move on regardless of what's left alive" behavior.
    let waveClearedByTimer = false;
    const bossWave = this.bossSpacing() > 0 && this.state.wave % this.bossSpacing() === 0;
    if (!bossWave && this.waveTimeMs > 0) {
      this.waveElapsedMs += dtMs;
      if (this.waveElapsedMs >= this.waveTimeMs) {
        if (this.state.wave >= this.maxWaves) {
          this.endMatch('survivor');
          return;
        }
        waveClearedByTimer = true;
        this.clearMonsters();
        this.waveSpawnQueue = [];
      }
    }

    // Wave clear: queue empty and no monsters left (or the wave timer expired).
    if (
      waveClearedByTimer ||
      (this.waveSpawnQueue.every((q) => q.remaining <= 0) && this.monsters.length === 0)
    ) {
      if (this.state.wave >= this.maxWaves) {
        this.endMatch('survivor');
        return;
      }
      if (this.betweenWavesMs <= 0 && bossWave && !waveClearedByTimer) this.clearLevel();
      if (this.betweenWavesMs <= 0 && this.creditsPerWaveClear > 0) {
        for (const p of this.state.players.values()) {
          if (p.isAlive) p.credits = (p.credits || 0) + this.creditsPerWaveClear;
        }
      }
      this.betweenWavesMs += dtMs;
      if (this.levelBreak) {
        // The whole break is for shopping; a new place arrives part of the way in.
        this.state.buyPhaseMs = Math.max(0, LEVEL_BREAK_MS - this.betweenWavesMs);
        if (this.nextPlace && this.betweenWavesMs >= PLACE_SWAP_AT_MS) {
          this.applyPlace(this.nextPlace.id, this.nextPlace.data, false);
          this.state.placeKey = placeKeyOf(levelOfWave(this.state.wave + 1, this.bossSpacing() || 5));
          this.nextPlace = null;
        }
        if (this.betweenWavesMs >= LEVEL_BREAK_MS) this.beginWave(this.state.wave + 1);
        return;
      }
      // Buy window = first waveBuyTimeMs of intermission
      if (this.waveBuyTimeMs > 0 && this.betweenWavesMs <= this.waveBuyTimeMs) {
        this.state.buyPhaseMs = Math.max(0, this.waveBuyTimeMs - this.betweenWavesMs);
      } else {
        this.state.buyPhaseMs = 0;
      }
      if (this.betweenWavesMs >= this.waveClearPauseMs) {
        this.beginWave(this.state.wave + 1);
      }
    }
  }

  /** The boss is down: heal and revive everyone, and get the next level ready. */
  private clearLevel() {
    const every = this.bossSpacing() || 5;
    const level = levelOfWave(this.state.wave, every);
    this.levelBreak = true;
    const next = placeOfLevel(level + 1);
    const moving = this.levelMode && next.id !== this.placeId;
    Array.from(this.state.players.values()).forEach((player, index) => {
      player.health = getMaxHealth(player);
      if (!player.isAlive) {
        player.isAlive = true;
        this.applySpawnPosition(player, index);
      }
    });
    this.broadcast('levelCleared', {
      level,
      place: this.config.places[placeOfLevel(level).id]?.name || placeOfLevel(level).name,
      nextPlace: moving ? this.config.places[next.id]?.name || next.name : '',
      dark: isDarkLevel(level + 1),
      seconds: Math.round(LEVEL_BREAK_MS / 1000),
    });
    if (!this.levelMode) return;
    if (moving) {
      void fetchHordePlace(next.id).then((data) => {
        if (data && this.levelBreak) this.nextPlace = { id: next.id, data };
      });
    } else {
      this.state.placeKey = placeKeyOf(level + 1);
    }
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

  /** Once the ordinary wave is dead: a breath, the boss and its introduction, then its escort. */
  private openBossStage(now: number) {
    if (this.bossStageOpen || this.monsters.length > 0) return;
    if (this.waveSpawnQueue.some((q) => !q.afterClear && q.remaining > 0)) return;
    if (!this.waveSpawnQueue.some((q) => q.afterClear && q.remaining > 0)) return;
    this.bossStageOpen = true;
    for (const q of this.waveSpawnQueue) {
      if (!q.afterClear) continue;
      const intro = q.kind === 'boss' ? 0 : this.config.rules.introSeconds * 1000 + 800;
      q.nextAt = now + 1500 + intro + q.delayMs;
    }
  }

  private tickSpawnQueue() {
    const now = this.matchElapsedMs;
    this.openBossStage(now);
    for (const q of this.waveSpawnQueue) {
      if (q.remaining <= 0 || (q.afterClear && !this.bossStageOpen)) continue;
      if (now < q.nextAt) continue;
      if (this.monsters.length >= HORDE_MAX_ALIVE) return;
      this.spawnMonster(q.point, q.kind);
      q.remaining -= 1;
      q.nextAt = now + q.intervalMs;
    }
  }

  /** 'auto' climbs with the wave; the test console can pin it. */
  protected enemySkill: BotSkill | 'auto' = 'auto';
  private trapNav: { from: NavGraph; graph: NavGraph } | null = null;
  private playerTracks = new Map<string, { x: number; y: number; at: number; vx: number; vy: number }>();

  private enemyNav(avoidTraps: boolean): NavGraph | null {
    const nav = this.monsterNav;
    if (!nav || !avoidTraps) return nav;
    if (this.trapNav?.from !== nav) {
      const traps = Array.from(this.state.obstacles).filter((o) => !o.monsterKind && (!o.buttonControlled || o.active));
      this.trapNav = { from: nav, graph: avoidHazards(nav, traps) };
    }
    return this.trapNav.graph;
  }

  /** Smoothed speed of each player, so clever enemies can cut them off. */
  private trackPlayers(players: PlayerState[], clock: number) {
    for (const p of players) {
      const t = this.playerTracks.get(p.sessionId);
      if (!t) {
        this.playerTracks.set(p.sessionId, { x: p.x, y: p.y, at: clock, vx: 0, vy: 0 });
      } else if (clock - t.at >= 150) {
        const s = (clock - t.at) / 1000;
        const vx = (p.x - t.x) / s;
        const vy = (p.y - t.y) / s;
        const jumped = Math.hypot(vx, vy) > 25;
        this.playerTracks.set(p.sessionId, { x: p.x, y: p.y, at: clock, vx: jumped ? 0 : vx, vy: jumped ? 0 : vy });
      }
    }
  }

  /** Player -> since when they have been out of reach, and when the next rope goes up. */
  private campers = new Map<string, { since: number; nextRopeAt: number }>();

  /** A stumped enemy throws a rope up to a player who has camped too long. */
  private tryRope(mon: MonsterSim, target: PlayerState, clock: number): boolean {
    const camp = this.campers.get(target.sessionId);
    if (!camp || clock - camp.since < CAMP_MS || clock < camp.nextRopeAt) return false;
    const dx = target.x - mon.x;
    const dy = target.y - mon.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist > ROPE_REACH) return false;
    // Over the edge beside them when there is floor there, else right where they are.
    const floorAt = (x: number, y: number) => this.monsterNav?.heightAt.get(navCellKey(x, y));
    const spot = [0.9, 0]
      .map((back) => ({ x: target.x - (dx / dist) * back, y: target.y - (dy / dist) * back }))
      .find((s) => Math.abs((floorAt(s.x, s.y) ?? Infinity) - target.z) <= 0.7)
      // Containers, walls and crates have no floor of their own: the rope goes to their feet.
      ?? { x: target.x, y: target.y };
    camp.nextRopeAt = clock + ROPE_EVERY_MS;
    mon.strike = null;
    const floor = floorAt(spot.x, spot.y);
    const z = floor !== undefined && Math.abs(floor - target.z) <= 0.7 ? floor : target.z;
    mon.leap = newLeap(mon, { ...spot, z }, clock, true);
    this.broadcast('bossZone', {
      kind: 'rope', x: spot.x, y: spot.y, z: mon.leap.to.z, radius: 0, delayMs: mon.leap.ms,
      fromX: mon.x, fromY: mon.y, fromZ: mon.z,
    });
    return true;
  }

  private tickMonsters(dtSec: number) {
    const clock = this.matchElapsedMs;
    const wall = Date.now();
    // Enemies can't see a player who has the Visibility power running.
    const players = Array.from(this.state.players.values()).filter(
      (p) => p.isAlive && !p.isInvisible && !((p.ability?.visibilityEndsAt ?? 0) > wall)
    );
    const smarts = hordeSmarts(this.state.wave, this.enemySkill);
    this.trackPlayers(players, clock);

    tickPowerupAuras(this.powerupWorld(), wall);
    if (clock < this.bossIntroUntil) return;
    const summons: MonsterSim[] = [];
    this.landDangerZones(players, clock);
    for (const mon of this.monsters) {
      mon.net.slowed = (mon.slowUntil ?? 0) > clock;
      // A boss shrugs off half of it.
      const speed = mon.speed * (mon.net.slowed ? (mon.kind === 'boss' ? 0.75 : 0.5) : 1);
      if (mon.leap) {
        const at = leapAt(mon.leap, clock);
        mon.x = mon.net.x = at.x;
        mon.y = mon.net.y = at.y;
        mon.z = mon.net.z = at.z;
        if (at.done) {
          mon.leap = null;
          mon.path = [];
          mon.nextPathAt = clock;
        }
        continue;
      }
      let target: PlayerState | null = null;
      let best = Infinity;
      for (const p of players) {
        const d = (p.x - mon.x) ** 2 + (p.y - mon.y) ** 2 + (p.z - mon.z) ** 2;
        if (d < best) {
          best = d;
          target = p;
        }
      }

      // A boss goes after its chosen quarry, not just whoever is nearest.
      let boss: BossMind | null = null;
      if (mon.kind === 'boss') {
        boss = mon.boss ??= newBossMind(clock);
        if (mon.net.power === 'intro') mon.net.power = '';
        const prey = huntTarget(boss, clock, players.map((p) => p.sessionId), Math.random, this.config.rules.huntSeconds * 1000);
        target = players.find((p) => p.sessionId === prey) ?? target;
        mon.net.prey = prey;
      }

      const attackRange = mon.radius + PLAYER_RADIUS + mon.reach;
      const reachUp = Math.max(1.4, mon.height);

      const turn = boss
        ? tickBoss(boss, this.bossDef(), clock, mon.hp / Math.max(1, mon.net.maxHp), mon,
            target ? [target, ...players.filter((p) => p !== target)] : players, Math.random, this.config.rules)
        : null;
      let lift = 0;
      // Up on a container or wall beside their quarry, where there is no floor to path over.
      let aloft = false;
      if (turn) {
        mon.net.power = turn.power;
        if (turn.move) {
          mon.x = turn.move.x;
          mon.y = turn.move.y;
          lift = turn.move.lift;
          mon.z = this.monsterNav?.heightAt.get(navCellKey(mon.x, mon.y)) ?? mon.z;
          if (target) mon.net.facing = Math.atan2(target.y - mon.y, target.x - mon.x);
        }
        for (let i = 0; i < turn.summon; i++) summons.push(mon);
        const hit = mon.damage * this.bossDef().damage;
        for (const zone of turn.zones) {
          const z = this.monsterNav?.heightAt.get(navCellKey(zone.x, zone.y)) ?? mon.z;
          if (zone.kind !== 'slam') {
            this.dangerZones.push({ at: clock + zone.delayMs, x: zone.x, y: zone.y, z, radius: zone.radius, damage: Math.round(hit * zone.damage), kind: zone.kind });
          }
          this.broadcast('bossZone', {
            kind: zone.kind, x: zone.x, y: zone.y, z, radius: zone.radius, delayMs: zone.delayMs,
            fromX: mon.x, fromY: mon.y, fromZ: mon.z + mon.height * 0.8,
          });
        }
        if (turn.slamLands) {
          for (const p of players) {
            if (Math.hypot(p.x - mon.x, p.y - mon.y) <= this.config.rules.slamRadius && p.z - mon.z < SLAM_DODGE_HEIGHT && p.z > mon.z - 2) {
              this.damagePlayer(p, Math.round(hit), mon);
            }
          }
        }
      }

      if (turn?.rooted) {
        mon.strike = null;
      } else if (mon.strike) {
        // Rooted while swinging: stepping back in time dodges the hit.
        if (clock >= mon.strike.at) {
          const victim = this.state.players.get(mon.strike.targetId);
          if (
            victim?.isAlive &&
            Math.hypot(victim.x - mon.x, victim.y - mon.y) <= attackRange + 0.3 &&
            Math.abs(victim.z - mon.z) < reachUp
          ) {
            this.damagePlayer(victim, mon.damage, mon);
          }
          mon.strike = null;
        }
      } else if (target) {
        const dx = target.x - mon.x;
        const dy = target.y - mon.y;
        const dist = Math.hypot(dx, dy) || 1;
        aloft = dist < ALOFT_REACH && mon.z > 0.9 && Math.abs(target.z - mon.z) < 0.7 &&
          !this.monsterNav?.walkable.has(navCellKey(target.x, target.y));
        if (aloft && dist > attackRange) {
          const step = Math.min(speed * dtSec, dist);
          mon.x += (dx / dist) * step;
          mon.y += (dy / dist) * step;
          mon.net.facing = Math.atan2(dy, dx);
        } else if (dist <= attackRange && Math.abs(target.z - mon.z) < reachUp) {
          this.campers.delete(target.sessionId);
          mon.net.facing = Math.atan2(dy, dx);
          if (clock >= mon.nextAttackAt) {
            const windup = Math.max(150, mon.windupMs * smarts.windup);
            mon.strike = { at: clock + windup, targetId: target.sessionId };
            mon.nextAttackAt = clock + mon.attackMs * smarts.cooldown * (turn?.cooldown ?? 1);
            mon.net.attackSeq = (mon.net.attackSeq + 1) & 0xffff;
          } else if (mon.kind === 'fast') {
            // Runners circle between swings.
            const step = speed * 0.6 * dtSec;
            this.moveMonster(mon, (-dy / dist) * mon.strafeSign * step, (dx / dist) * mon.strafeSign * step);
          }
        } else {
          let mx = dx / dist;
          let my = dy / dist;
          const nav = this.enemyNav(smarts.avoidTraps);
          // Head for where a running player is going, not where they were.
          const track = this.playerTracks.get(target.sessionId);
          const reach = Math.min(1, dist / 8) * smarts.lead;
          const aim = { x: target.x + (track?.vx ?? 0) * reach, y: target.y + (track?.vy ?? 0) * reach };
          if (reach > 0) {
            const len = Math.hypot(aim.x - mon.x, aim.y - mon.y) || 1;
            mx = (aim.x - mon.x) / len;
            my = (aim.y - mon.y) / len;
          }
          if (nav && nav.walkable.size > 0) {
            if (clock >= mon.nextPathAt) {
              mon.path = astarPadPath(nav.walkable, mon, aim, nav.heightAt, nav.links);
              // A way that only ends underneath them is no way: that is what the ropes are for.
              const end = mon.path[mon.path.length - 1];
              const endZ = end ? nav.heightAt.get(navCellKey(end.x, end.y)) ?? mon.z : mon.z;
              mon.stumped = !end || target.z - endZ >= reachUp ||
                // Stood on a barrier or crate: no floor to path to, so no walking up to them.
                (target.z - endZ > 0.7 && !nav.walkable.has(navCellKey(target.x, target.y))) ||
                (target.z - mon.z >= reachUp && Math.hypot(end.x - aim.x, end.y - aim.y) > NAV_CELL * 2);
              // Looking again straight away for a way that isn't there is wasted work.
              mon.nextPathAt = clock + (mon.stumped ? 1000 : 300) + Math.random() * 150;
              if (!mon.stumped) this.campers.delete(target.sessionId);
              else if (!this.campers.has(target.sessionId)) this.campers.set(target.sessionId, { since: clock, nextRopeAt: 0 });
            }
            if (mon.stumped && this.tryRope(mon, target, clock)) continue;
            // Standing on a jump pad that leads where it is going: take it.
            const throws = nav.links?.get(navCellKey(mon.x, mon.y));
            const landing = throws && mon.path.find((p) => throws.includes(navCellKey(p.x, p.y)));
            if (landing) {
              const z = nav.heightAt.get(navCellKey(landing.x, landing.y)) ?? mon.z;
              mon.leap = newLeap(mon, { ...landing, z }, clock, false);
              continue;
            }
            // Close in a straight line over the last stretch.
            const wp = dist > NAV_CELL * 1.5 ? nextNavWaypoint(mon.path, mon.x, mon.y) : null;
            if (wp) {
              const wdx = wp.x - mon.x;
              const wdy = wp.y - mon.y;
              const wdist = Math.hypot(wdx, wdy) || 1;
              mx = wdx / wdist;
              my = wdy / wdist;
            }
          }
          // Spread out a little on the approach instead of forming a queue.
          const flank = (mon.kind === 'boss' ? 0 : dist > attackRange * 4 ? 0.12 : 0.25) * smarts.flank;
          // Jink when someone has them in their sights.
          const dodging = mon.kind !== 'boss' && smarts.dodge > 0 &&
            players.some((p) => isAimedAt(p, this.latestInputs.get(p.sessionId)?.aimAngle ?? p.aimAngle, mon));
          const jink = dodging ? smarts.dodge * (Math.floor(clock / 350 + mon.height * 10) % 2 ? 1 : -1) : 0;
          const side = mon.strafeSign * flank + jink;
          const sx = mx - my * side;
          const sy = my + mx * side;
          const mag = Math.hypot(sx, sy) || 1;
          const step = Math.min(speed * (turn?.speed ?? 1) * dtSec, dist);
          this.moveMonster(mon, (sx / mag) * step, (sy / mag) * step);
          mon.net.facing = Math.atan2(sy, sx);
        }
      }

      // Separation: push apart so bodies don't merge.
      for (const other of this.monsters) {
        if (other === mon || other.leap) continue;
        const ox = mon.x - other.x;
        const oy = mon.y - other.y;
        const od = Math.hypot(ox, oy);
        const room = mon.radius + other.radius;
        if (od > 0 && od < room) {
          // The bigger body gives way less.
          const give = other.radius / (mon.radius + other.radius);
          const push = Math.min(room - od, mon.speed * dtSec) * give * 1.6;
          this.moveMonster(mon, (ox / od) * push, (oy / od) * push);
        }
      }

      const cellZ = this.monsterNav?.heightAt.get(navCellKey(mon.x, mon.y));
      if (!aloft && typeof cellZ === 'number') mon.z = cellZ;
      mon.net.x = mon.x;
      mon.net.y = mon.y;
      mon.net.z = mon.z + lift;
    }
    // Thorns may have finished some off; the list must not change while it is being walked.
    for (const kill of this.thornKills.splice(0)) this.killMonster(kill.monster, kill.by);
    for (const boss of summons) this.spawnMonster({ id: boss.id, x: boss.x, y: boss.y, z: boss.z }, 'runt');
    this.state.monstersAlive = this.monsters.length;
  }

  /** Step an enemy, sliding along walls instead of walking into them. */
  private moveMonster(mon: MonsterSim, dx: number, dy: number) {
    const blocked = this.monsterNav?.blocked;
    // One already inside a wall cell may walk out of it.
    const heights = this.monsterNav?.heightAt;
    const free = !blocked || !blocked.has(navCellKey(mon.x, mon.y));
    // They walk, they do not jump: a wall of floor above a kerb's height stops them.
    const here = heights?.get(navCellKey(mon.x, mon.y));
    const canEnter = (x: number, y: number) => canStepBetween(here, heights?.get(navCellKey(x, y)));
    if ((!free || !blocked?.has(navCellKey(mon.x + dx, mon.y))) && canEnter(mon.x + dx, mon.y)) mon.x += dx;
    const hereY = heights?.get(navCellKey(mon.x, mon.y));
    if ((!free || !blocked?.has(navCellKey(mon.x, mon.y + dy))) && canStepBetween(hereY, heights?.get(navCellKey(mon.x, mon.y + dy)))) mon.y += dy;
  }

  /** What shop power-ups need from the room: pads for blinking, enemies for novas. */
  private powerupWorld(): PowerupWorld {
    return {
      padsAt: (x, y) => this.padIndex.nearby(x, y),
      bounds: this.worldBounds,
      players: Array.from(this.state.players.values()),
      isEnemy: () => false,
      slowOthers: (x, y, radius, ms) => {
        for (const mon of this.monsters) {
          if (Math.hypot(mon.x - x, mon.y - y) <= radius + mon.radius) {
            mon.slowUntil = Math.max(mon.slowUntil ?? 0, this.matchElapsedMs + ms);
          }
        }
      },
    };
  }

  private tickPlayers(dtMs: number, platformDeltas: PlatformDelta[] = []) {
    const dtSeconds = dtMs / 1000;
    const now = Date.now();

    this.state.players.forEach((player, sessionId) => {
      if (!player.isAlive) {
        // Allow movement only if revived later — keep dead still for MVP
        return;
      }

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
        // Co-op: the shockwave hits the monsters, harder the closer they stand.
        for (const mon of [...this.monsters]) {
          const dmg = slamDamageTo(slam, mon.x, mon.y, mon.z, player.z);
          if (dmg <= 0) continue;
          mon.hp -= dmg;
          mon.net.hp = Math.max(0, mon.hp);
          this.sendHitFx(sessionId, dmg, mon.x, mon.y, mon.z + mon.height * 0.85, 'monster');
          if (mon.hp <= 0) this.killMonster(mon.id, sessionId);
        }
      }
      finishReloadIfDue(player, now);

      if (input.interactPressed) this.tryPressButtons(player, sessionId, now);
      this.tryTriggerActions(player, sessionId, now, input.interactPressed);
      this.tryTeleport(player, sessionId, now);

      for (const obstacle of this.state.obstacles) {
        // Enemies hurt with their swings (see tickMonsters), not by overlap.
        if (obstacle.monsterKind) continue;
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
          if (!tryConsumeShotAmmo(player, now)) {
            // Empty / reloading — no shot.
          } else {
            this.lastShotAt.set(sessionId, now);
            player.customMoves.heavyAttack = heavy;
            this.resolveSurvivorShot(player, sessionId, !!input.aimHeld, heavy);
          }
        }
      }
    });
  }

  private tickPads() {
    const now = Date.now();
    // Authored "Max simultaneous revives" per pad — a pad with capacity 1 no
    // longer revives a whole downed squad standing on it in the same tick.
    const revivesUsed = new Map<string, number>();
    for (const player of this.state.players.values()) {
      if (!player.isAlive) {
        // Revive pad: standing teammate not required for MVP — auto revive if body on pad
        for (const pad of this.revivePads) {
          if (!this.isOnPad(player, pad)) continue;
          const capacity = Math.max(1, Math.round(pad.capacity ?? 1));
          const used = revivesUsed.get(pad.id) ?? 0;
          if (used >= capacity) continue;
          revivesUsed.set(pad.id, used + 1);
          player.health = Math.min(getMaxHealth(player), 60);
          player.isAlive = true;
          player.z = pad.z + 0.1;
          break;
        }
        continue;
      }
      for (const floor of this.healthFloors) {
        if (!this.isOnPad(player, floor)) continue;
        const key = `${player.sessionId}:${floor.id}`;
        const last = this.lastHealAt.get(key) ?? 0;
        const interval = floor.intervalMs ?? 500;
        if (now - last < interval) continue;
        const maxHealth = getMaxHealth(player);
        // Authored heal cap (percent of max HP). 0 means "no cap" per
        // EntityHealthFloor, and so does 100 — both heal to full.
        const percent = floor.maxHealPercent ?? 100;
        const ceiling =
          percent > 0 && percent < 100
            ? Math.min(maxHealth, Math.round((maxHealth * percent) / 100))
            : maxHealth;
        if (player.health >= ceiling) continue;
        this.lastHealAt.set(key, now);
        player.health = Math.min(ceiling, player.health + (floor.healPerTick ?? 8));
      }
    }
  }

  private isOnPad(player: PlayerState, pad: PadZone): boolean {
    const halfW = pad.width / 2 + PLAYER_RADIUS;
    const halfD = pad.depth / 2 + PLAYER_RADIUS;
    if (Math.abs(player.x - pad.x) > halfW || Math.abs(player.y - pad.y) > halfD) return false;
    return player.z >= pad.z - 0.5 && player.z <= pad.z + Math.max(pad.height, 1.2);
  }

  private resolveSurvivorShot(
    shooter: PlayerState,
    shooterSessionId: string,
    aimHeld = false,
    heavy = false
  ) {
    if (shooter.weaponKind === 'cosmetic') return;
    const range = shooter.weaponRange > 0 ? shooter.weaponRange : 14;
    const damage = weaponPelletDamage(shooter, heavy);
    const berserkDamage = Math.max(damage, 999);
    const cone = effectiveWeaponCone(shooter, aimHeld);
    const pellets = weaponPelletCount(shooter);
    const offsets = pelletAimOffsets(pellets, cone, shooterAccuracy(shooter).scatter);

    // Accumulate damage per monster across pellets.
    const dmgById = new Map<string, { mon: MonsterSim; dmg: number }>();
    for (const off of offsets) {
      this.reactive.shoot(shooter, range, cone, off.yaw, off.pitch, damage, shooter.weaponKind === 'melee' ? 'melee' : 'bullet');
      let best: MonsterSim | null = null;
      let bestDist = range;
      for (const mon of this.monsters) {
        if (mon.net.power === 'intro') continue;
        if (
          !isTargetHitByPellet(shooter, mon, range, cone, off.yaw, off.pitch, {
            targetHeight: mon.height,
            targetRadius: mon.radius,
          }) ||
          !canSee(this.state.platforms, shooter, mon)
        ) {
          continue;
        }
        const d = Math.hypot(mon.x - shooter.x, mon.y - shooter.y);
        if (d < bestDist) {
          bestDist = d;
          best = mon;
        }
      }
      if (!best) continue;
      // Berserk one-punches the rank and file; a boss only takes triple.
      const shotDamage = !isBerserkActive(shooter, Date.now())
        ? damage
        : best.kind === 'boss'
          ? damage * 3
          : Math.max(berserkDamage, best.hp);
      const prev = dmgById.get(best.id);
      if (prev) prev.dmg += shotDamage;
      else dmgById.set(best.id, { mon: best, dmg: shotDamage });
    }

    const shooterMods = playerPowerupMods(shooter, Date.now());
    for (const { mon, dmg: baseDmg } of dmgById.values()) {
      const dmg = baseDmg * shooterMods.damageMult;
      mon.hp -= dmg;
      mon.net.hp = Math.max(0, mon.hp);
      if (shooterMods.lifesteal > 0 && shooter.isAlive) {
        shooter.health = Math.min(getMaxHealth(shooter), shooter.health + dmg * shooterMods.lifesteal);
      }
      this.sendHitFx(shooterSessionId, dmg, mon.x, mon.y, mon.z + mon.height * 0.85, 'monster');
      if (mon.hp <= 0) {
        this.killMonster(mon.id, shooterSessionId);
      }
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

  private killMonster(id: string, shooterSessionId?: string) {
    const mon = this.monsters.find((m) => m.id === id);
    if (!mon) return;
    const victimName =
      mon.net.displayName.trim() || `${mon.net.elite ? 'Elite ' : ''}${MONSTER_NAMES[mon.kind]}`;
    this.monsters = this.monsters.filter((m) => m.id !== id);
    const idx = this.state.obstacles.findIndex((o) => o.id === id);
    if (idx >= 0) this.state.obstacles.splice(idx, 1);
    if (mon.kind === 'boss') {
      const spacing = this.bossSpacing() || 5;
      this.bossesBeaten.push(Math.min(50, Math.max(1, Math.ceil(this.state.wave / spacing))));
      const by = shooterSessionId ? this.state.players.get(shooterSessionId)?.userId : undefined;
      if (by) this.bossFinalBlows.set(by, (this.bossFinalBlows.get(by) ?? 0) + 1);
    }
    this.matchKills += 1;
    this.state.teamKills = this.matchKills;
    this.state.monstersAlive = this.monsters.length;
    if (shooterSessionId) {
      const shooter = this.state.players.get(shooterSessionId);
      if (shooter) {
        shooter.kills += 1;
        shooter.killStreak += 1;
        shooter.score = shooter.kills;
        shooter.credits = (shooter.credits || 0) + this.creditsPerKill * mon.bounty;
        broadcastKillFeed(this, {
          killer: shooter.username,
          killerId: shooter.sessionId,
          victim: victimName,
          victimId: id,
          kind: 'monster',
          weaponId: shooter.weaponId || undefined,
        });
      }
    }
  }

  /** Boss numbers beaten this match, and who landed each last hit (userId). */
  private bossesBeaten: number[] = [];
  private bossFinalBlows = new Map<string, number>();

  /** Set from the test-play console in practice rooms only. */
  protected testerInvincible = false;

  private thornKills: { monster: string; by: string }[] = [];

  private damagePlayer(player: PlayerState, amount: number, by?: MonsterSim) {
    if (this.testerInvincible) return;
    if (isBerserkActive(player, Date.now())) {
      return;
    }
    let dmg = powerupAdjustDamage(player, amount, undefined, Date.now());
    if (player.shieldHp > 0) {
      const absorbed = Math.min(player.shieldHp, dmg);
      player.shieldHp -= absorbed;
      dmg -= absorbed;
    }
    if (dmg <= 0) return;
    const thorns = by && by.hp > 0 ? dmg * playerPowerupMods(player, Date.now()).reflect : 0;
    if (by && thorns > 0) {
      by.hp -= thorns;
      by.net.hp = Math.max(0, by.hp);
      this.sendHitFx(player.sessionId, thorns, by.x, by.y, by.z + by.height * 0.85, 'monster');
      if (by.hp <= 0) this.thornKills.push({ monster: by.id, by: player.sessionId });
    }
    const wasAlive = player.isAlive && player.health > 0;
    player.health = Math.max(0, player.health - dmg);
    if (player.health <= 0) {
      player.isAlive = false;
      if (wasAlive) {
        player.deaths = (player.deaths || 0) + 1;
        player.killStreak = 0;
      }
    }
  }

  /**
   * Admin dashboard control surface — called via matchMaker.getLocalRoomById()
   * from the /admin/live-matches HTTP routes (server/src/index.ts).
   */
  public adminPause(): void {
    this.state.adminPaused = true;
  }

  public adminResume(): void {
    this.state.adminPaused = false;
  }

  public adminCancelMatch(): void {
    if (this.state.phase === 'results') return;
    this.state.adminPaused = false;
    this.state.phase = 'results';
    publishSurvival(this.state.players.values());
    this.state.wasCancelled = true;
    this.clearMonsters();
    // No reportRewards() — admin-cancelled, not a real conclusion.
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
      mode: 'horde',
      detail: reason,
    });
    if (result.ok) {
      this.clients.getById(targetSessionId)?.leave(4001, 'banned_by_admin');
    }
    return result;
  }

  private systemMessage(text: string): void {
    this.broadcast('chat', {
      sessionId: 'system',
      username: 'System',
      text,
      scope: 'all',
      at: Date.now(),
    });
  }

  private handleTimeoutCommand(player: PlayerState): void {
    if (this.state.phase !== 'playing' || this.state.adminPaused) return;
    if (this.squadTimeoutsUsed >= MAX_SQUAD_TIMEOUTS) {
      this.systemMessage('The squad has no timeouts left.');
      return;
    }
    this.squadTimeoutsUsed += 1;
    this.state.adminPaused = true;
    this.squadTimeoutResumeAt = Date.now() + TIMEOUT_DURATION_MS;
    const remaining = MAX_SQUAD_TIMEOUTS - this.squadTimeoutsUsed;
    this.systemMessage(
      `${player.username} called a timeout (${remaining} left). Match paused for 60s.`
    );
  }

  private handleSurrenderCommand(player: PlayerState): void {
    if (this.state.phase !== 'playing') return;
    if (this.surrenderVote) {
      this.systemMessage('A surrender vote is already in progress.');
      return;
    }
    const memberCount = this.state.players.size;
    this.surrenderVote = { yes: new Set([player.sessionId]), no: new Set(), startedAt: Date.now() };
    this.systemMessage(
      `${player.username} called for a surrender vote! Type @yes or @no — needs a majority of ${memberCount}.`
    );
    this.checkSurrenderVote();
  }

  private handleVoteCommand(player: PlayerState, yes: boolean): void {
    if (!this.surrenderVote) return;
    this.surrenderVote.yes.delete(player.sessionId);
    this.surrenderVote.no.delete(player.sessionId);
    (yes ? this.surrenderVote.yes : this.surrenderVote.no).add(player.sessionId);
    this.checkSurrenderVote();
  }

  private checkSurrenderVote(): void {
    const vote = this.surrenderVote;
    if (!vote) return;
    const memberIds = new Set(this.state.players.keys());
    const yesCount = Array.from(vote.yes).filter((id) => memberIds.has(id)).length;
    const noCount = Array.from(vote.no).filter((id) => memberIds.has(id)).length;
    const needed = Math.floor(memberIds.size / 2) + 1;

    if (yesCount >= needed) {
      this.surrenderVote = null;
      this.systemMessage('Surrender vote passed — the squad gave up.');
      // Real conclusion (unlike admin cancel) — endMatch's existing
      // reportRewards() still runs, granting the normal "loss" rewards.
      this.endMatch('horde');
      return;
    }
    if (noCount >= needed) {
      this.surrenderVote = null;
      this.systemMessage('Surrender vote failed.');
    }
  }

  private endMatch(winnerRole: 'survivor' | 'horde') {
    if (this.state.phase === 'results') return;
    this.state.phase = 'results';
    publishSurvival(this.state.players.values());
    this.state.winnerRole = winnerRole;
    this.resultsElapsedMs = 0;
    this.clearMonsters();
    void this.reportRewards(winnerRole);
  }

  protected async reportRewards(winnerRole: 'survivor' | 'horde') {
    const matchId = this.state.matchId || `${this.roomId}-${Date.now()}`;
    this.state.matchId = matchId;
    const survived = winnerRole === 'survivor';
    // Counted from where the map starts, so a late starting wave pays nothing extra.
    const wavesCleared = Math.max(0, this.state.wave - this.startingWave + (survived ? 1 : 0));

    const players = Array.from(this.state.players.values()).map((p) => ({
      userId: p.userId,
      role: p.role,
      isAlive: p.isAlive,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      wavesCleared,
      bosses: this.bossesBeaten,
      bossFinalBlows: this.bossFinalBlows.get(p.userId) ?? 0,
      bestWave: this.state.wave,
    }));

    const awards = await reportMatchResults({
      matchId,
      mode: 'horde',
      pluginMode: publishedMapModeKey(this.roomName),
      winnerRole,
      room: { wave: this.state.wave, teamKills: this.state.teamKills },
      players,
    });

    if (awards) {
      applyAwardsByUserId(this.state.players.values(), awards.players);
      this.state.rewardsReady = true;
    } else {
      for (const player of this.state.players.values()) {
        const outcome = displayHordeOutcome(winnerRole, player.isAlive);
        const reward = DISPLAY_HORDE_REWARDS[outcome] ?? DISPLAY_HORDE_REWARDS.loss;
        const bonusXp = Math.min(80, wavesCleared * 4);
        player.xpEarned = reward.xp + bonusXp;
        player.vpEarned = reward.vp;
        player.kpDelta = 0;
      }
      this.state.rewardsReady = false;
    }
  }
}
