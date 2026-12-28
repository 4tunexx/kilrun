import { fixedStep } from '../sim/fixed-step.js';
import { TriggerZones } from '../sim/trigger-zones.js';
import { mergeModeRules } from '../../../shared/mode-rules.js';
import { pluginModeRules } from '../mode-rules-registry.js';
import { Client, Room } from 'colyseus';
import { PlayerState, PlatformState, RoomState } from '../schema/RoomState.js';
import { DeathrunHuntController, TRAPPER_POWERS, type TrapperPower } from './deathrun-hunt-controller.js';
import type { CustomMoveDef } from '../../../shared/custom-moves.js';
import { PadSpatialIndex } from '../../../shared/platform-spatial.js';
import { WEAPON_PACK, findWeaponPackDef, weaponPackModelUrl, packShopItem, testShopPool } from '../../../shared/weapon-pack.js';
import {
  createFromBlueprints,
  createObstaclesFromBlueprints,
  type ObstacleBlueprint,
  type PlatformBlueprint,
} from '../sim/platforms.js';
import { SolidFxHost } from '../sim/solid-fx-host.js';
import { ReactiveHost } from '../sim/reactive-host.js';
import {
  FINISH_X,
  LOBBY_COUNTDOWN_MS,
  MATCH_DURATION_MS,
  MIN_PLAYERS_TO_START,
  OBSTACLE_DAMAGE,
  OBSTACLE_HIT_COOLDOWN_MS,
  PLAYER_HEIGHT,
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
import { isHitByShot, isPlayerHitByObstacle } from '../sim/collision.js';
import {
  applyLoadoutToPlayer,
  applySanitizedWeaponToPlayer,
  sanitizeWeaponCombat,
  tryStartReload,
  finishReloadIfDue,
  tryConsumeShotAmmo,
  type SanitizedWeapon,
} from '../sim/loadout.js';
import {
  applyPlatformCarry,
  tickMovingPlatforms,
} from '../sim/moving-platforms.js';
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
import { powerBlockReason } from '../../../shared/power-rules.js';
import { applyPowerUp } from '../sim/power-ups.js';
import {
  initPlayerPowerups,
  powerupAdjustDamage,
  startRoundPowerups,
  tickPowerupAuras,
  usePowerupSlot,
  type PowerupWorld,
} from '../sim/powerups.js';
import { assignDeathrunColors, nextHordeColor, BODY_COLOR_NONE } from '../lib/body-colors.js';
import { HeldSeats, listWhileSeatsFree } from '../lib/seats.js';
import { canSee } from '../../../shared/line-of-sight.js';
import { broadcastKillFeed } from '../../../shared/kill-feed.js';
import {
  authenticateJoin,
  claimsFromAuth,
  type GameJoinClaims,
} from '../join-token.js';
import {
  applyAwardsByUserId,
  displayDeathrunOutcome,
  DISPLAY_DEATHRUN_REWARDS,
  reportMatchResults,
} from '../match-report.js';
import { fetchActiveMapPayload } from '../active-map.js';
import { RoomPluginRuntime } from '../plugin-runtime.js';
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
  /** Staff / map publisher — allowed to push MAIN custom maps. */
  isAdmin?: boolean;
  /** Admin OR moderator — eligible for the reserved staff join seat. */
  isStaff?: boolean;
  /** Compact SkinAttachment[] JSON for remote cosmetics. */
  equippedSkinsJson?: string;
  /** HMAC loadout minted from DB — preferred over client skins JSON. */
  loadoutToken?: string;
  /** Optional weapon combat override (clamped server-side). */
  weaponCombat?: {
    kind?: string;
    range?: number;
    damage?: number;
    cooldownMs?: number;
    coneRadians?: number;
  };
}

interface FinishZone {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

interface SpawnPoint {
  x: number;
  y: number;
  z: number;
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
/** @timeout / @surrender player commands — see handle*Command below. */
const MAX_TIMEOUTS_PER_TEAM = 3;
const TIMEOUT_DURATION_MS = 60_000;
const SURRENDER_VOTE_DURATION_MS = 30_000;
/** Matches CompetitiveRoom's grace window — a WiFi blip mid-match used to
 *  permanently eject the player instead of holding their seat. */
const RECONNECT_WINDOW_SEC = 120;

/** Credits each player is topped up to when the buy window opens. */
const DEFAULT_DEATHRUN_STARTING_CREDITS = 500;
/** Countdown is the buy window — never shorter than this while a shop exists. */
const DEATHRUN_MIN_BUY_WINDOW_MS = 15_000;

type DeathrunShopItem = {
  id: string;
  kind: 'hitscan' | 'melee';
  shopPrice: number;
  modelUrl: string;
  damage?: number;
  range?: number;
  cooldownMs?: number;
  coneRadians?: number;
  fireMode?: string;
  pellets?: number;
  adsZoomFov?: number;
  adsConeScale?: number;
  hipfireConeScale?: number;
  magSize?: number;
  reserveAmmo?: number;
  reloadMs?: number;
};

/** Fallback deathrun buy menu — must match the client's shopItemsForMode('deathrun'). */
const DEFAULT_DEATHRUN_WEAPON_SHOP: DeathrunShopItem[] = WEAPON_PACK.filter((p) =>
  p.modes.includes('deathrun')
).map(packShopItem);

/** Enabled, deathrun-tagged weapon skins (price is all the server needs —
 *  the look itself is rendered client-side from the map's skin design). */
function parseDeathrunShopSkins(raw: unknown): Array<{ id: string; shopPrice: number }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ id: string; shopPrice: number }> = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    if (o.enabled === false) continue;
    if (!Array.isArray(o.modes) || !o.modes.includes('deathrun')) continue;
    if (typeof o.id !== 'string' || !o.id) continue;
    const price = Number(o.shopPrice);
    out.push({ id: o.id.slice(0, 64), shopPrice: Number.isFinite(price) ? Math.max(0, price) : 0 });
  }
  return out;
}

/** Keep only enabled, deathrun-tagged items from a map's shopSettings.items. */
function parseDeathrunShopItems(raw: unknown): DeathrunShopItem[] {
  if (!Array.isArray(raw)) return [];
  const out: DeathrunShopItem[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    if (o.enabled === false) continue;
    if (!Array.isArray(o.modes) || !o.modes.includes('deathrun')) continue;
    const id = typeof o.id === 'string' ? o.id : '';
    if (!id) continue;
    const pack = findWeaponPackDef(id) ?? findWeaponPackDef(String(o.catalogId || ''));
    const modelUrl =
      typeof o.modelUrl === 'string' && o.modelUrl && !o.modelUrl.startsWith('data:')
        ? o.modelUrl
        : pack
          ? weaponPackModelUrl(pack)
          : '';
    const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined);
    out.push({
      id,
      kind: o.kind === 'melee' ? 'melee' : 'hitscan',
      shopPrice: Math.max(0, num('shopPrice') ?? 0),
      modelUrl,
      damage: num('damage'),
      range: num('range'),
      cooldownMs: num('cooldownMs'),
      coneRadians: num('coneRadians'),
      fireMode: typeof o.fireMode === 'string' ? o.fireMode : undefined,
      pellets: num('pellets'),
      adsZoomFov: num('adsZoomFov'),
      adsConeScale: num('adsConeScale'),
      hipfireConeScale: num('hipfireConeScale'),
      magSize: num('magSize'),
      reserveAmmo: num('reserveAmmo'),
      reloadMs: num('reloadMs'),
    });
  }
  return out;
}

/**
 * Deathrun match room — authoritative platformer sim shared by all modes.
 * Clients send intent only (`input`); never trusted position.
 */
export class DeathrunRoom extends Room<RoomState> {
  /** Base capacity (`maxRunners`, default 8) + 1 reserved staff-only seat —
   * see the `claims.isStaff` guard in onJoin. */
  maxClients = 9;

  private latestInputs = new Map<string, PlayerInput>();
  private simScratch = new Map<string, PlayerSimScratch>();
  private obstacleTimers: number[] = [];
  private lastObstacleHitAt = new Map<string, number>();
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

  /** Shop pool for deathrun warmup (empty = no buy menu). */
  private shopPowerUps: Array<{
    id: string;
    effect?: string;
    shopPrice?: number;
    enabled?: boolean;
    modes?: string[];
  }> = [];
  private startingCredits = DEFAULT_DEATHRUN_STARTING_CREDITS;
  /** Already given their buy money, so spending it all is not topped back up. */
  private readonly fundedPlayers = new WeakSet<PlayerState>();
  /** Map-authored weapon items tagged for deathrun (empty = shared pack). */
  private shopItems: DeathrunShopItem[] = [];
  /** Test play: every weapon, skin and power-up is free at any time. */
  protected freeShop = false;
  /** Map-authored weapon skins tagged for deathrun (Skin Maker / textures). */
  private shopSkins: Array<{ id: string; shopPrice: number }> = [];
  /** Weapon bought this match (cleared when the room cycles back to lobby).
   *  Takes priority over the role default in applyRoleWeapon. */
  private purchasedWeaponBySession = new Map<
    string,
    { weapon: SanitizedWeapon; weaponId: string; modelUrl: string }
  >();
  protected minPlayersToStart = MIN_PLAYERS_TO_START;
  private lastShotAt = new Map<string, number>();
  private lastAbilityRefreshAt = new Map<string, number>();
  /** Edge-detects shootPressed for semi/bolt fire modes — see the trapper
   *  fire check below. Without this, holding the trigger fired a
   *  "semi-auto"/"bolt-action" weapon as fast as the cooldown allowed. */
  private wasShootHeld = new Map<string, boolean>();
  private resultsElapsedMs = 0;
  /** Editor MAIN map runner / start spawns (sim space). */
  private customRunnerSpawns: SpawnPoint[] = [];
  /** Editor trapper spawn (sim space). */
  private customTrapperSpawn: SpawnPoint | null = null;
  /** Editor finish trigger volumes. When set, replaces FINISH_X line. */
  private customFinishes: FinishZone[] = [];
  /** Interact buttons that arm linked obstacles. */
  private customButtons: ButtonZone[] = [];
  /** Invisible action zones that can arm linked obstacles. */
  private customActions: ActionZone[] = [];
  /** Teleporter volumes. */
  private customTeleports: TeleportZone[] = [];
  /** Button-armed obstacle remaining active ms (obstacle id → ms left). */
  private buttonArmRemaining = new Map<string, number>();
  private lastButtonPressAt = new Map<string, number>();
  private lastTeleportAt = new Map<string, number>();
  /** Clamp box — expanded from custom map AABB when loaded. */
  private worldBounds: WorldBounds = { ...DEFAULT_WORLD_BOUNDS };
  /** First joiner — may load MAIN map; admins always may. */
  private hostSessionId: string | null = null;
  private adminSessions = new Set<string>();
  /** Admin OR moderator sessions — eligible for the reserved staff join seat. */
  private staffSessions = new Set<string>();
  /** Each player's real equipped weapon (from their profile loadout), stashed
   * at join time. Runners are melee/parkour-only regardless of what's
   * equipped — this is restored only for whoever is picked as trapper each
   * round (see `applyRoleWeapon`). */
  private loadoutWeaponBySession = new Map<string, SanitizedWeapon>();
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
  private matchDurationMs = MATCH_DURATION_MS;
  private lobbyCountdownMs = LOBBY_COUNTDOWN_MS;
  private trapperEnabled = true;
  private maxRunners = 8;
  private livesPerRunner = 3;
  private trapCooldownSec = 5;
  /** Deathrun Hunt rules (inactive unless the map authors modeSettings.deathrun.hunt). Built in onCreate. */
  private hunt!: DeathrunHuntController;
  private checkpointRespawn = true;
  /** Map setting: flying skips the course, so it is off unless the mapper allows it. */
  private allowFly = false;
  private combatPhysOpts: MovementPhysicsOpts = {};
  /** Moving platform homes + last positions. */
  private platformMotion = new Map<
    string,
    import('../sim/moving-platforms.js').PlatformMotionState
  >();
  private matchElapsedMs = 0;

  /** True after a client successfully pushed the Active/MAIN map. */
  private customMapLoaded = false;
  /**
   * Practice rooms set this false so Play Test (Live) never loads the
   * published MAIN map (or swaps back to it on round reset). The client
   * pushes the in-editor draft via loadCustomMap.
   */
  protected usePublishedActiveMap = true;
  private mapPlugins = new RoomPluginRuntime();

  onCreate() {
    this.setState(new RoomState());
    this.hunt = new DeathrunHuntController({
      state: this.state,
      systemMessage: (t) => this.systemMessage(t),
      teleport: (p, pt, i) => {
        p.x = pt.x + ((i % 4) - 1.5) * 0.7;
        p.y = pt.y + (Math.floor(i / 4) % 3) * 0.7;
        p.z = pt.z;
        p.vz = 0;
      },
      giveWeapon: (p, id) => this.giveHuntWeapon(p, id),
      restoreRoleWeapon: (p) => this.applyRoleWeapon(p, p.sessionId),
      damage: (t, a, who) => this.damagePlayer(t, a, who),
      endRound: (w) => this.endRound(w),
    });
    // Stream state at the sim rate (30 Hz) instead of Colyseus' 20 Hz default
    // so clients get a steady position feed and movement doesn't stutter.
    this.setPatchRate(TICK_DT_MS);
    this.state.modeTag = pluginRoomModeTag(this.roomName, 'deathrun');
    // Soft lobby pad only — NEVER seed DEATHRUN_TRACK hazards here.
    // Those used to linger whenever loadCustomMap failed (non-host, late join, etc.)
    // and showed up as "hardcoded" saws/lasers on top of the Active custom map.
    this.state.platforms.push(
      ...createFromBlueprints([
        {
          x: SPAWN_X,
          y: 0,
          z: 0,
          width: 10,
          depth: 10,
          kind: 'solid',
          height: 0.25,
          topOnly: true,
        },
      ])
    );
    this.padIndex.rebuild(this.state.platforms);
    this.obstacleTimers = [];
    this.state.courseStartX = SPAWN_X;
    this.state.courseFinishX = FINISH_X;

    this.onMessage('input', (client, input: unknown) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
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
      this.enterCountdown();
      console.log(
        `[DeathrunRoom] admin forceStart (${this.state.players.size} player(s))`
      );
    });

    this.onMessage('reload', (client) => {
      if (this.state.phase !== 'playing') return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.isAlive) return;
      tryStartReload(player, Date.now());
    });

    this.onMessage('buyWeapon', (client, preset: { itemId?: string } | undefined) => {
      // Hunt: runners switch freely between bare hands and the knife while hunting / in the maze.
      if (this.hunt.active) {
        const ph = this.hunt.machine?.phase;
        const who = this.state.players.get(client.sessionId);
        const want = preset?.itemId === 'pack_bayonet' ? 'pack_bayonet' : preset?.itemId === 'hands' ? 'hands' : null;
        if (who && who.isAlive && want && (ph === 'hunt' || ph === 'maze' || ph === 'return')) {
          if (who.role === 'runner' && !this.hunt.machine?.runners.get(who.sessionId)?.lazy) this.giveHuntWeapon(who, want);
          else if (who.role === 'trapper' && want === 'hands') this.giveHuntWeapon(who, 'hands');
        }
        return;
      }
      if (!this.freeShop && (this.state.phase !== 'countdown' || this.state.buyPhaseMs <= 0)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof preset?.itemId === 'string' ? preset.itemId : '';
      const pool: DeathrunShopItem[] = this.freeShop ? testShopPool(this.shopItems) : this.weaponShopPool();
      const hit = pool.find((it) => it.id === id);
      if (!hit) return;
      const already = this.purchasedWeaponBySession.get(client.sessionId);
      if (already?.weaponId === hit.id) return;
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (price > 0 && player.credits < price) return;
      if (price > 0) player.credits = Math.max(0, player.credits - price);
      const weapon = sanitizeWeaponCombat(hit);
      const purchase = { weapon, weaponId: hit.id, modelUrl: hit.modelUrl || '' };
      this.purchasedWeaponBySession.set(client.sessionId, purchase);
      applySanitizedWeaponToPlayer(player, weapon, {
        weaponId: purchase.weaponId,
        modelUrl: purchase.modelUrl,
      });
    });

    this.onMessage('buyWeaponSkin', (client, data: { skinId?: string } | undefined) => {
      if (!this.freeShop && (this.state.phase !== 'countdown' || this.state.buyPhaseMs <= 0)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.skinId === 'string' ? data.skinId : '';
      const hit = this.shopSkins.find((s) => s.id === id);
      if (!hit || player.weaponSkinId === hit.id) return;
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (price > 0 && player.credits < price) return;
      if (price > 0) player.credits = Math.max(0, player.credits - price);
      player.weaponSkinId = hit.id;
    });

    this.onMessage('buyPowerUp', (client, data: { powerUpId?: string }) => {
      if ((!this.freeShop && this.state.phase !== 'countdown') || this.shopPowerUps.length === 0) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const id = typeof data?.powerUpId === 'string' ? data.powerUpId : '';
      const hit = this.shopPowerUps.find((p) => p.id === id && p.enabled !== false);
      if (!hit) return;
      if (Array.isArray(hit.modes) && hit.modes.length && !hit.modes.includes('deathrun')) return;
      const price = this.freeShop ? 0 : Math.max(0, Number(hit.shopPrice) || 0);
      if (price > 0 && player.credits < price) return;
      const effect = String(hit.effect || hit.id);
      const now = Date.now();
      if (effect === 'checkpoint') {
        player.hasCheckpoint = true;
        player.checkpointX = player.x;
        player.checkpointY = player.y;
        player.checkpointZ = player.z;
      } else if (effect === 'slow_trapper' || effect === 'slow_trap') {
        for (const p of this.state.players.values()) {
          if (p.role === 'trapper') p.ability.slowUntil = now + 5000;
        }
      } else if (!applyPowerUp(player, effect, now)) {
        return;
      }
      if (price > 0) player.credits = Math.max(0, player.credits - price);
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
          // Deathrun "team" = same role (runners together); a solo trapper
          // only reaches themselves — acceptable, there's no one else on
          // their side to hear it anyway.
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
            mode: 'deathrun',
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
          console.error('[DeathrunRoom] adminBan failed:', result.error);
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
      // Radius-damage abilities (thunder/bullet-time burst etc.) could
      // otherwise strike other players during lobby/results, before
      // resetPlayerOnSpawn next overwrites health — stray damage/telemetry
      // noise outside an active round.
      if (this.state.phase !== 'playing') return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const now = Date.now();
      if (
        this.hunt.active &&
        player.role === 'trapper' &&
        (TRAPPER_POWERS as readonly string[]).includes(String(payload?.ability))
      ) {
        // Rocket / thunder / earthquake: once each per round, server-authoritative.
        this.hunt.useTrapperPower(player, payload!.ability as TrapperPower);
        return;
      }
      const course = { allowFly: this.allowFly };
      if (payload?.ability && powerBlockReason(payload.ability, { course })) return;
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
            // Runners are one team here (see the chat "team" scope above) —
            // this AOE used to hit them too instead of only the trapper.
            if (target.role === player.role) continue;
            const dx = target.x - player.x;
            const dy = target.y - player.y;
            if (Math.hypot(dx, dy) <= radius) {
              this.damagePlayer(target, damage);
            }
          }
        }
      }
    });

    this.onMessage(
      'loadCustomMap',
      (
        client,
        data: {
          platforms?: PlatformBlueprint[];
          obstacles?: ObstacleBlueprint[];
          finishes?: FinishZone[];
          buttons?: ButtonZone[];
          actions?: ActionZone[];
          teleports?: TeleportZone[];
          spawn?: SpawnPoint;
          playerSpawns?: SpawnPoint[];
          trapperSpawn?: SpawnPoint;
          worldBounds?: WorldBounds;
          modeSettings?: Record<string, unknown>;
          combatSettings?: Record<string, unknown>;
          customMoves?: Record<string, unknown>[];
          pluginRuntime?: unknown;
          pluginEntities?: unknown;
          triggerZones?: unknown;
        }
      ) => {
        if (this.state.phase !== 'lobby' && this.state.phase !== 'countdown') return;
        // First push: any client may apply the cloud Active map (all clients fetch the same doc).
        // After that: only host/admin can replace (anti-grief).
        const isStaffOrHost =
          this.adminSessions.has(client.sessionId) ||
          client.sessionId === this.hostSessionId;
        if (this.customMapLoaded && !isStaffOrHost) {
          console.warn(
            `[DeathrunRoom] loadCustomMap rejected for ${client.sessionId} (map already loaded; not host/admin)`
          );
          return;
        }
        this.bootstrapCustomMap(data, `client:${client.sessionId}`);
      }
    );

    void ensurePowerDefinitionsLoaded();

    if (this.usePublishedActiveMap) {
      void fetchActiveMapPayload(publishedMapModeKey(this.roomName)).then((active) => {
        if (!active || this.customMapLoaded) return;
        this.bootstrapCustomMap(
          active.payload as Parameters<DeathrunRoom['bootstrapCustomMap']>[0],
          `server:${active.name}`
        );
      });
    }

    // Defense-in-depth alongside sanitizeInput above: no code path in the sim
    // should be able to throw here anymore, but there's no process-level
    // uncaughtException handler either — an uncaught throw in this callback
    // would otherwise crash the whole Node process, killing every room/match
    // on this server instance, not just this one. Skip the tick instead.
    this.setSimulationInterval(fixedStep(TICK_DT_MS, () => {
      try {
        this.update(TICK_DT_MS);
      } catch (err) {
        console.error('[DeathrunRoom] tick error — skipping frame', err);
      }
    }), TICK_DT_MS / 4);
  }

  /** Apply MAIN map payload from server fetch or client push (shared body). */
  private bootstrapCustomMap(
    data: {
      platforms?: PlatformBlueprint[];
      obstacles?: ObstacleBlueprint[];
      finishes?: FinishZone[];
      buttons?: ButtonZone[];
      actions?: ActionZone[];
      teleports?: TeleportZone[];
      spawn?: SpawnPoint;
      playerSpawns?: SpawnPoint[];
      trapperSpawn?: SpawnPoint;
      worldBounds?: WorldBounds;
      modeSettings?: Record<string, unknown>;
      combatSettings?: Record<string, unknown>;
      customMoves?: Record<string, unknown>[];
      shopSettings?: Record<string, unknown>;
      pluginRuntime?: unknown;
      pluginEntities?: unknown;
      triggerZones?: unknown;
    },
    source = 'client',
    force = false
  ) {
    const platforms = data?.platforms;
    if (!Array.isArray(platforms) || platforms.length === 0) return;
    if (this.customMapLoaded && source.startsWith('server:') && !force) return;
    // The two async fetchActiveMapPayload().then(...) call sites (onCreate,
    // and the between-rounds refresh in tickResults with force=true) are not
    // awaited — by the time either resolves, the match can already be mid-
    // round. Applying here clears state.platforms/obstacles and
    // force-teleports every player back to spawn (below), which used to be
    // able to land in the middle of a live 'playing' round. Only ever safe
    // outside an active round.
    if (this.state.phase === 'playing') return;

    while (this.state.platforms.length > 0) this.state.platforms.pop();
    this.state.platforms.push(...createFromBlueprints(platforms));
    this.padIndex.rebuild(this.state.platforms);
    this.solidFx.load(platforms);
    this.reactive.load(platforms, this.state);

    while (this.state.obstacles.length > 0) this.state.obstacles.pop();
    const hazards = Array.isArray(data?.obstacles) ? data.obstacles : [];
    if (hazards.length > 0) {
      this.state.obstacles.push(...createObstaclesFromBlueprints(hazards));
    }
    this.obstacleTimers = this.state.obstacles.map(() => 0);
    this.buttonArmRemaining.clear();
    this.customMapLoaded = true;
    this.platformMotion.clear();
    this.matchElapsedMs = 0;

    const settings = mergeModeRules(
      pluginModeRules(this.roomName),
      'deathrun',
      (data.modeSettings?.deathrun ?? data.modeSettings) as Record<string, unknown> | undefined
    );
    if (settings && typeof settings === 'object') {
      if (typeof settings.warmupSec === 'number') {
        this.lobbyCountdownMs = Math.max(0, settings.warmupSec) * 1000;
      }
      if (typeof settings.roundTimeSec === 'number') {
        this.matchDurationMs = Math.max(30, settings.roundTimeSec) * 1000;
      }
      if (typeof settings.maxRunners === 'number') {
        this.maxRunners = Math.max(1, Math.min(8, Math.floor(settings.maxRunners)));
        // +1 reserved staff-only seat — see the claims.isStaff guard in onJoin.
        this.maxClients = this.maxRunners + 1;
      }
      if (typeof settings.trapperEnabled === 'boolean') {
        this.trapperEnabled = settings.trapperEnabled;
      }
      if (typeof settings.livesPerRunner === 'number' && Number.isFinite(settings.livesPerRunner)) {
        this.livesPerRunner = Math.max(0, Math.floor(settings.livesPerRunner));
      }
      if (typeof settings.trapCooldownSec === 'number' && Number.isFinite(settings.trapCooldownSec)) {
        this.trapCooldownSec = Math.max(1, settings.trapCooldownSec);
      }
      this.allowFly = (settings as { allowFly?: unknown }).allowFly === true;
      this.hunt.load((settings as { hunt?: unknown }).hunt);
      if (typeof settings.checkpointRespawn === 'boolean') {
        this.checkpointRespawn = settings.checkpointRespawn;
      }
    }

    const cs = data?.combatSettings;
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
          : this.combatPhysOpts?.customMoves,
      };
    }

    const shopRaw = data.shopSettings as
      | {
          items?: unknown[];
          skins?: unknown[];
          powerUps?: unknown[];
          startingCredits?: number;
        }
      | undefined;
    if (shopRaw !== undefined) {
      this.shopItems = parseDeathrunShopItems(shopRaw?.items);
      this.shopSkins = parseDeathrunShopSkins(shopRaw?.skins);
    }
    const poolRaw = typeof data.combatSettings?.powerUpPool === 'string' ? data.combatSettings.powerUpPool : '';
    const poolIds = poolRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const poolAlias: Record<string, string> = { speed_boost: 'speed', slow_trap: 'slow_trapper' };
    if (shopRaw === undefined) {
      // Active-map refetch used to omit shopSettings; don't wipe a pool the
      // client already pushed via loadCustomMap.
    } else if (shopRaw?.powerUps && Array.isArray(shopRaw.powerUps) && poolIds.length > 0) {
      const wanted = new Set(poolIds.map((id) => poolAlias[id] ?? id));
      this.shopPowerUps = shopRaw.powerUps.filter((it) => {
        if (!it || typeof it !== 'object') return false;
        const id = (it as { id?: unknown }).id;
        return typeof id === 'string' && wanted.has(id);
      }) as Array<{
        id: string;
        effect?: string;
        shopPrice?: number;
        enabled?: boolean;
        modes?: string[];
      }>;
    } else {
      this.shopPowerUps = [];
    }
    if (typeof shopRaw?.startingCredits === 'number' && Number.isFinite(shopRaw.startingCredits)) {
      this.startingCredits = Math.max(0, shopRaw.startingCredits);
    }

    this.customFinishes = Array.isArray(data?.finishes) ? data.finishes : [];
    this.customButtons = Array.isArray(data?.buttons) ? data.buttons : [];
    this.zones.load(data?.triggerZones);
    this.customActions = Array.isArray(data.actions) ? data.actions : [];
    this.customTeleports = Array.isArray(data?.teleports) ? data.teleports : [];
    if (Array.isArray(data.playerSpawns) && data.playerSpawns.length) {
      this.customRunnerSpawns = data.playerSpawns.map((s) => ({ ...s })).slice(0, this.maxRunners);
    } else if (data.spawn) {
      this.customRunnerSpawns = [{ ...data.spawn }];
    }
    if (data.trapperSpawn) this.customTrapperSpawn = { ...data.trapperSpawn };
    if (data.worldBounds) {
      this.worldBounds = { ...data.worldBounds };
    } else {
      this.worldBounds = { ...DEFAULT_WORLD_BOUNDS };
    }

    this.state.courseStartX = this.customRunnerSpawns[0]?.x ?? SPAWN_X;
    if (this.customFinishes.length > 0) {
      this.state.courseFinishX = this.customFinishes[this.customFinishes.length - 1].x;
    } else {
      let maxX = this.state.courseStartX + 10;
      for (const p of this.state.platforms) maxX = Math.max(maxX, p.x);
      this.state.courseFinishX = maxX;
    }

    Array.from(this.state.players.values()).forEach((player, index) => {
      player.hasCheckpoint = false;
      this.applySpawnPosition(player, index);
      player.vz = 0;
    });

    console.log(
      `[DeathrunRoom] MAIN map loaded (${source}): ${platforms.length} platforms, ${hazards.length} hazards`
    );
    this.mapPlugins.load(data as Record<string, unknown>);
  }

  /**
   * With this defined, Colyseus catches errors thrown by message handlers and
   * timers. Without it one bad message from one player stops the whole server.
   */
  onUncaughtException(error: Error, methodName: string) {
    console.error(`[DeathrunRoom] error in ${methodName}`, error);
  }

  onAuth(_client: Client, options: JoinOptions): GameJoinClaims {
    return authenticateJoin(options);
  }

  private readonly heldSeats = new HeldSeats();

  async onJoin(client: Client, options: JoinOptions) {
    const claims = claimsFromAuth(client.auth, options);

    await this.heldSeats.release(claims.userId);

    // The last seat (maxClients = maxRunners + 1) is reserved for staff —
    // regular players cap out at maxRunners even though maxClients is higher.
    if (!claims.isStaff && this.state.players.size - this.staffSessions.size >= this.maxRunners) {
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
    const trusted = await fetchTrustedLoadout(player.userId, options.loadoutToken);
    applyLoadoutToPlayer(player, trusted ?? options);
    // Stash the real equipped weapon before forcing melee below — restored
    // only for whoever becomes trapper each round (see applyRoleWeapon).
    this.loadoutWeaponBySession.set(client.sessionId, {
      kind: player.weaponKind as SanitizedWeapon['kind'],
      range: player.weaponRange,
      damage: player.weaponDamage,
      cooldownMs: player.weaponCooldownMs,
      coneRadians: player.weaponConeRadians,
      fireMode: (player.weaponFireMode as SanitizedWeapon['fireMode']) || 'semi',
      pellets: player.weaponPellets,
      adsZoomFov: player.weaponAdsZoomFov,
      adsConeScale: player.weaponAdsConeScale,
      hipfireConeScale: player.weaponHipfireConeScale,
      magSize: player.weaponMagSize,
      reserveAmmo: player.reserveAmmo,
      reloadMs: player.weaponReloadMs,
    });
    applyAbilityStatsToPlayer(player, trusted?.abilityStatBonuses);
    applyAbilityLevelsToPlayer(player, trusted?.abilityLevels ?? null);
    await initPlayerPowerups(player, true);
    this.applySpawnPosition(player, this.state.players.size);
    player.health = getMaxHealth(player);
    player.energy = getMaxEnergyFor(player);
    player.role = 'runner';
    // A colour of their own from the moment they arrive.
    player.bodyColorIndex = nextHordeColor(Array.from(this.state.players.values(), (p) => p.bodyColorIndex));
    this.applyRoleWeapon(player, client.sessionId);

    this.state.players.set(client.sessionId, player);
    if (this.state.phase === 'playing') {
      void startRoundPowerups(player, this.state.matchId, this.powerupWorld());
    }
    this.latestInputs.set(client.sessionId, defaultInput());
    this.simScratch.set(client.sessionId, createSimScratch());
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.maxRunners);
  }

  async onLeave(client: Client, consented: boolean) {
    const player = this.state.players.get(client.sessionId);
    // Unexpected drop (crash, network blip, tab kill) mid-round — hold the
    // seat open so the player can rejoin, same grace window CompetitiveRoom
    // already has. Without this, DeathrunRoom permanently ejected on ANY
    // disconnect, and losing the trapper specifically ended the round for
    // everyone else instantly — a brief WiFi blip could end a match nobody
    // actually wanted to end.
    if (!consented && player && this.state.phase === 'playing') {
      try {
        await this.heldSeats.hold(player.userId, this.allowReconnection(client, RECONNECT_WINDOW_SEC));
        console.log(`[DeathrunRoom] ${player.username} reconnected`);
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
    listWhileSeatsFree(this, this.state.players.size - this.staffSessions.size, this.maxRunners);
    this.loadoutWeaponBySession.delete(client.sessionId);
    this.purchasedWeaponBySession.delete(client.sessionId);
    this.lastChatAt.delete(client.sessionId);
    this.mutedUntil.delete(client.sessionId);
    this.steamIdBySession.delete(client.sessionId);
    if (this.hostSessionId === client.sessionId) {
      this.hostSessionId = this.state.players.keys().next().value ?? null;
    }

    if (this.state.phase === 'playing' && client.sessionId === this.state.trapperSessionId) {
      this.endRound('runner');
    } else if (this.state.phase === 'playing' && this.state.players.size === 0) {
      // Solo/no-trapper round (trapperSessionId is '' — see startRound's
      // sessionIds.length===1 branch) never matched the check above, so the
      // sole runner disconnecting left the room simulating an empty match
      // until matchDurationMs quietly ran out. Nobody left to simulate for.
      this.endRound('runner');
    }
  }

  /**
   * Deathrun is a chase/parkour mode — runners never carry a ranged weapon
   * (no buy menu here either; this is "arms" only, i.e. the punch/melee
   * ability), regardless of whatever weapon skin is equipped in their
   * website loadout for Competitive/Horde. Only the trapper (randomly
   * picked each round in startRound) is armed, using their real equipped
   * weapon stashed at join time.
   */
  /** Hunt: equip bare hands or the knife (bayonet) — free, no shop involved. */
  private giveHuntWeapon(player: PlayerState, id: 'hands' | 'pack_bayonet') {
    const item = testShopPool([]).find((it) => it.id === id);
    if (!item) return;
    applySanitizedWeaponToPlayer(player, sanitizeWeaponCombat(item), {
      weaponId: item.id,
      modelUrl: typeof item.modelUrl === 'string' ? item.modelUrl : '',
    });
  }

  protected applyRoleWeapon(player: PlayerState, sessionId: string) {
    if (this.hunt?.active && this.state.phase !== 'lobby') {
      // Hunt: everyone starts bare-handed (the trapper's base weapon too).
      this.giveHuntWeapon(player, 'hands');
      return;
    }
    // A weapon bought in the buy menu overrides the role default for the
    // rest of the match (roles are only rolled after the buy window closes).
    const bought = this.purchasedWeaponBySession.get(sessionId);
    if (bought) {
      applySanitizedWeaponToPlayer(player, bought.weapon, {
        weaponId: bought.weaponId,
        modelUrl: bought.modelUrl,
      });
      return;
    }
    if (player.role === 'trapper') {
      const stashed = this.loadoutWeaponBySession.get(sessionId);
      applySanitizedWeaponToPlayer(player, stashed ?? sanitizeWeaponCombat({}));
    } else {
      applySanitizedWeaponToPlayer(player, sanitizeWeaponCombat({ kind: 'melee' }));
    }
  }

  private applySpawnPosition(player: PlayerState, laneIndex: number) {
    if (player.role === 'trapper' && this.customTrapperSpawn) {
      player.x = this.customTrapperSpawn.x;
      player.y = this.customTrapperSpawn.y;
      player.z = this.customTrapperSpawn.z;
      return;
    }

    if (player.role !== 'trapper' && this.customRunnerSpawns.length > 0) {
      const spawn = this.customRunnerSpawns[laneIndex % this.customRunnerSpawns.length];
      const repeatedLaneOffset = Math.floor(laneIndex / this.customRunnerSpawns.length) * 0.15;
      player.x = spawn.x;
      player.y = spawn.y + repeatedLaneOffset;
      player.z = spawn.z;
      return;
    }
    player.x = SPAWN_X;
    player.y = (((laneIndex % 5) + 1) / 6) * WORLD_HEIGHT;
    player.z = SPAWN_Z;
  }

  private isTouchingFinish(player: PlayerState): boolean {
    if (this.customFinishes.length === 0) {
      return player.x >= FINISH_X && player.isGrounded;
    }
    for (const zone of this.customFinishes) {
      const halfW = zone.width / 2;
      const halfD = zone.depth / 2;
      const closestX = Math.min(Math.max(player.x, zone.x - halfW), zone.x + halfW);
      const closestY = Math.min(Math.max(player.y, zone.y - halfD), zone.y + halfD);
      const dx = player.x - closestX;
      const dy = player.y - closestY;
      if (dx * dx + dy * dy >= PLAYER_RADIUS * PLAYER_RADIUS) continue;
      const playerBottom = player.z;
      const playerTop = player.z + PLAYER_HEIGHT;
      const zoneBottom = zone.z - 0.35;
      const zoneTop = zone.z + Math.max(zone.height, 1.2);
      if (playerTop >= zoneBottom && playerBottom <= zoneTop) return true;
    }
    return false;
  }

  private update(dtMs: number) {
    if (this.state.adminPaused) {
      // Only a player-called @timeout has an auto-resume timestamp — an
      // admin pause from the website Live tab stays paused until the
      // admin explicitly resumes it.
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
        `Surrender vote (${this.surrenderVote.team}) expired without a majority.`
      );
      this.surrenderVote = null;
    }
    switch (this.state.phase) {
      case 'lobby':
        this.tickLobby();
        break;
      case 'countdown':
        this.tickCountdown(dtMs);
        break;
      case 'playing':
        this.tickPlaying(dtMs);
        break;
      case 'results':
        this.tickResults(dtMs);
        break;
    }
  }

  private tickLobby() {
    if (this.state.players.size >= this.minPlayersToStart) {
      this.enterCountdown();
    }
  }

  /** Shop is open during countdown when there's anything to buy. */
  private hasShop(): boolean {
    return (
      this.shopPowerUps.length > 0 || this.weaponShopPool().length > 0 || this.shopSkins.length > 0
    );
  }

  /** Map-authored deathrun items, else the shared FBX weapon pack. */
  private weaponShopPool(): DeathrunShopItem[] {
    return this.shopItems.length > 0 ? this.shopItems : DEFAULT_DEATHRUN_WEAPON_SHOP;
  }

  /** Lobby → countdown. Countdown doubles as the buy window, so stretch it to
   *  a usable length and top every player up to starting credits. */
  private enterCountdown() {
    this.state.phase = 'countdown';
    const shop = this.hasShop();
    this.state.countdownMs = shop
      ? Math.max(this.lobbyCountdownMs, DEATHRUN_MIN_BUY_WINDOW_MS)
      : this.lobbyCountdownMs;
    if (shop) {
      for (const p of this.state.players.values()) {
        p.credits = Math.max(p.credits, this.startingCredits);
        this.fundedPlayers.add(p);
      }
    }
  }

  private tickCountdown(dtMs: number) {
    this.state.countdownMs -= dtMs;
    this.state.buyPhaseMs = this.hasShop() ? Math.max(0, this.state.countdownMs) : 0;
    if (this.state.countdownMs <= 0) {
      this.state.buyPhaseMs = 0;
      this.startRound();
    }
  }

  private resetPlayerOnSpawn(player: PlayerState, laneIndex: number) {
    player.health = getMaxHealth(player);
    player.energy = getMaxEnergyFor(player);
    if (this.shopPowerUps.length > 0 && this.startingCredits > 0 && player.credits <= 0 && !this.fundedPlayers.has(player)) {
      // Late joiner who missed the countdown top-up — don't refill money
      // that was just spent in the buy window.
      player.credits = this.startingCredits;
    }
    player.isAlive = true;
    player.hasFinished = false;
    this.applySpawnPosition(player, laneIndex);
    player.vz = 0;
    player.isGrounded = true;
    player.isSprinting = false;
    player.isCrouching = false;
  }

  private resetMatchTelemetry(player: PlayerState) {
    player.kills = 0; player.deaths = 0;
    resetShowTally(player);
    player.killStreak = 0;
    player.score = 0;
    player.distance = 0;
    player.xpEarned = 0;
    player.vpEarned = 0;
    player.kpDelta = 0;
  }

  private zones = new TriggerZones();

  private startRound() {
    this.zones.reset();
    const sessionIds = Array.from(this.state.players.keys());

    this.state.matchId = `${this.roomId}-${Date.now()}`;
    this.state.rewardsReady = false;

    if (!this.trapperEnabled || sessionIds.length === 1) {
      const colors = assignDeathrunColors(sessionIds, null);
      sessionIds.forEach((sessionId, i) => {
        const player = this.state.players.get(sessionId)!;
        player.role = 'runner';
        player.bodyColorIndex = colors.get(sessionId) ?? BODY_COLOR_NONE;
        this.resetPlayerOnSpawn(player, i);
        this.resetMatchTelemetry(player);
        this.applyRoleWeapon(player, sessionId);
        this.simScratch.set(sessionId, createSimScratch());
      });
      this.state.trapperSessionId = '';
    } else {
      const trapperIndex = Math.floor(Math.random() * sessionIds.length);
      const trapperSessionId = sessionIds[trapperIndex];
      this.state.trapperSessionId = trapperSessionId;
      const colors = assignDeathrunColors(sessionIds, trapperSessionId);

      let runnerLaneIndex = 0;
      sessionIds.forEach((sessionId, i) => {
        const player = this.state.players.get(sessionId)!;
        player.role = sessionId === trapperSessionId ? 'trapper' : 'runner';
        player.bodyColorIndex = colors.get(sessionId) ?? BODY_COLOR_NONE;
        this.resetPlayerOnSpawn(
          player,
          player.role === 'runner' ? runnerLaneIndex++ : i
        );
        this.resetMatchTelemetry(player);
        this.applyRoleWeapon(player, sessionId);
        this.simScratch.set(sessionId, createSimScratch());
      });
    }

    this.obstacleTimers = this.state.obstacles.map(() => 0);
    this.state.obstacles.forEach((o) => {
      o.active = !!o.alwaysActive;
    });

    this.hunt.beginRound(
      Array.from(this.state.players.values()).filter((p) => p.role === 'runner').map((p) => p.sessionId),
      !!this.state.trapperSessionId
    );
    if (this.hunt.active) {
      // Hunt rounds are timed by the HuntMachine (4:00); trapper starts with bare hands.
      for (const pl of this.state.players.values()) this.applyRoleWeapon(pl, pl.sessionId);
    }
    this.state.phase = 'playing';
    this.state.matchTimeRemainingMs = this.hunt.active
      ? (this.hunt.settings?.timing.roundLimitMs ?? this.matchDurationMs)
      : this.matchDurationMs;
    this.state.winnerRole = '';
    for (const p of this.state.players.values()) {
      void startRoundPowerups(p, this.state.matchId, this.powerupWorld());
    }
    this.matchElapsedMs = 0;
    this.platformMotion.clear();
    // Neither was ever cleared between rounds — with a short custom
    // roundTimeSec/warmupSec, a leftover surrenderVote from the PREVIOUS
    // round could be finalized by a single new vote in this one (the 30s
    // auto-expiry in update() doesn't always beat a short round boundary),
    // and teamTimeoutsUsed counted room-lifetime instead of per-match,
    // permanently exhausting a team's 3-timeout budget across matches since
    // this room cycles results -> lobby -> new round without disposing.
    this.surrenderVote = null;
    this.teamTimeoutsUsed.clear();
    this.teamTimeoutResumeAt = null;
  }

  private tickPlaying(dtMs: number) {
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
    this.tickObstacles(dtMs);
    this.tickPlayers(dtMs, platformDeltas);
    this.zones.tick(this.state.players.values(), Date.now(), {
      damage: (p, a) => this.damagePlayer(p, a),
      message: (id, text) => this.clients.find((c) => c.sessionId === id)?.send('zoneMessage', { text }),
    });

    if (this.hunt.active) {
      this.hunt.tick(dtMs);
      if (this.state.phase !== 'playing') return;
      this.state.matchTimeRemainingMs = Math.max(
        0,
        (this.hunt.settings?.timing.roundLimitMs ?? 0) - (this.hunt.machine?.roundMs ?? 0)
      );
      // Reaching the maze exit (the map's Finish) wins for the runners.
      for (const r of this.state.players.values()) {
        if (r.role === 'runner' && r.hasFinished && r.isAlive) {
          this.hunt.onRunnerFinishedMaze(r.sessionId);
          if (this.state.phase !== 'playing') return;
        }
      }
      return;
    }

    if (this.state.matchTimeRemainingMs <= 0) {
      this.endRound('runner');
      return;
    }

    const runners = Array.from(this.state.players.values()).filter((p) => p.role === 'runner');
    if (runners.length > 0) {
      if (runners.some((r) => r.hasFinished)) {
        this.endRound('runner');
        return;
      }
      if (runners.every((r) => !r.isAlive)) {
        this.endRound('trapper');
      }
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

  private tickObstacles(dtMs: number) {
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

    this.state.platforms.forEach((platform) => {
      if (platform.doorControlled) {
        platform.open = this.buttonArmRemaining.has(platform.entityId);
      }
    });

    this.state.obstacles.forEach((obstacle, index) => {
      if (obstacle.alwaysActive) {
        obstacle.active = true;
        return;
      }
      if (obstacle.buttonControlled) {
        if (this.buttonArmRemaining.has(obstacle.id)) {
          obstacle.active = true;
        }
        return;
      }
      this.obstacleTimers[index] += dtMs;
      if (!obstacle.active && this.obstacleTimers[index] >= obstacle.intervalMs) {
        obstacle.active = true;
        this.obstacleTimers[index] = 0;
      } else if (obstacle.active && this.obstacleTimers[index] >= obstacle.activeMs) {
        obstacle.active = false;
        this.obstacleTimers[index] = 0;
      }
    });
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

  private tickPlayers(
    dtMs: number,
    platformDeltas: import('../sim/moving-platforms.js').PlatformDelta[] = []
  ) {
    const dtSeconds = dtMs / 1000;
    tickPowerupAuras(this.powerupWorld(), Date.now());
    const now = Date.now();

    this.state.players.forEach((player, sessionId) => {
      const input = this.latestInputs.get(sessionId) ?? defaultInput();
      let scratch = this.simScratch.get(sessionId);
      if (!scratch) {
        scratch = createSimScratch();
        this.simScratch.set(sessionId, scratch);
      }

      applyPlatformCarry(player, scratch.supportPlatformId, platformDeltas);
      tickActiveAbilityTimers(player, now);

      applyMovement(
        player,
        input,
        dtSeconds,
        this.padIndex.nearby(player.x, player.y),
        scratch,
        this.worldBounds,
        this.combatPhysOpts
      );
      if (scratch.fallDamageThisTick > 0) this.damagePlayer(player, scratch.fallDamageThisTick);
      const slam = takeSlamImpact(player, now);
      if (slam) {
        this.reactive.blast(slam.x, slam.y, player.z, slam.radius, slam.damage, 0, true);
        for (const target of this.state.players.values()) {
          if (target.sessionId === player.sessionId || !target.isAlive || target.hasFinished) continue;
          if (target.role === player.role) continue;
          const dmg = slamDamageTo(slam, target.x, target.y, target.z, player.z);
          if (dmg > 0) this.damagePlayer(target, dmg);
        }
      }

      finishReloadIfDue(player, now);

      if (player.isAlive && !player.hasFinished) {
        if (player.role === 'runner') {
          player.distance = Math.max(
            player.distance,
            Math.floor(Math.max(0, player.x - this.state.courseStartX))
          );
        }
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
          if (this.hunt.active && player.role === 'runner') this.hunt.onTrapHit(sessionId);
        }

        this.mapPlugins.tickPlayer(
          player,
          dtSeconds,
          now,
          (n) => this.damagePlayer(player, n)
        );

        // Checkpoint touch → save respawn
        for (const platform of this.state.platforms) {
          if (platform.kind !== 'checkpoint') continue;
          const halfW = platform.width / 2 + PLAYER_RADIUS;
          const halfD = platform.depth / 2 + PLAYER_RADIUS;
          if (
            Math.abs(player.x - platform.x) <= halfW &&
            Math.abs(player.y - platform.y) <= halfD &&
            player.z >= platform.z - 0.4 &&
            player.z <= platform.z + 0.6
          ) {
            player.hasCheckpoint = true;
            player.checkpointX = platform.x;
            player.checkpointY = platform.y;
            player.checkpointZ = platform.z;
          }
        }

        if (this.isTouchingFinish(player)) {
          player.hasFinished = true;
        }

        if (input.interactPressed) this.tryPressButtons(player, sessionId, now);
        this.tryTriggerActions(player, sessionId, now, input.interactPressed);
        this.tryTeleport(player, sessionId, now);
      }

      if (player.isAlive && player.z < VOID_Z) {
        if (this.checkpointRespawn && player.hasCheckpoint) {
          this.respawnAtCheckpoint(player);
          // Consume a life if finite lives are configured.
          if (this.livesPerRunner > 0) {
            player.score = Math.max(0, player.score - 1);
          }
        } else {
          if (player.isAlive) {
            player.deaths = (player.deaths || 0) + 1;
            player.killStreak = 0;
          }
          player.health = 0;
          player.isAlive = false;
          if (this.hunt.active && player.role === 'runner') this.hunt.onRunnerDeath(player);
        }
      }

      const shootHeldNow = !!input.shootPressed;
      const wasShootHeld = this.wasShootHeld.get(sessionId) ?? false;
      this.wasShootHeld.set(sessionId, shootHeldNow);
      const canFire = shootHeldNow && (player.weaponFireMode === 'auto' || !wasShootHeld);
      if (this.hunt.active && player.role === 'runner' && player.isAlive && canFire) {
        const ph = this.hunt.machine?.phase;
        if ((ph === 'hunt' || ph === 'maze') && player.weaponKind !== 'cosmetic') {
          const lastShot = this.lastShotAt.get(sessionId) ?? 0;
          const cooldown = player.weaponCooldownMs > 0 ? player.weaponCooldownMs : 450;
          if (now - lastShot >= cooldown && tryConsumeShotAmmo(player, now)) {
            this.lastShotAt.set(sessionId, now);
            this.resolveRunnerMelee(player);
          }
        }
      }
      if (player.role === 'trapper' && player.isAlive && canFire) {
        if (player.weaponKind !== 'cosmetic') {
          const lastShot = this.lastShotAt.get(sessionId) ?? 0;
          const cooldown = player.weaponCooldownMs > 0 ? player.weaponCooldownMs : 350;
          if (now - lastShot >= cooldown) {
            if (tryConsumeShotAmmo(player, now)) {
              this.lastShotAt.set(sessionId, now);
              this.resolveTrapperShot(player);
            }
          }
        }
      }
    });
  }

  private resolveTrapperShot(trapper: PlayerState) {
    if (trapper.weaponKind === 'cosmetic') return;
    const range = trapper.weaponRange > 0 ? trapper.weaponRange : 14;
    const damage = trapper.weaponDamage > 0 ? trapper.weaponDamage : 25;
    const berserkDamage = Math.max(damage, 999);
    const cone = trapper.weaponConeRadians > 0 ? trapper.weaponConeRadians : 0.18;
    this.reactive.shoot(trapper, range, cone, 0, 0, damage);
    // Pick the CLOSEST target inside the cone, not just the first one found
    // in Map iteration order — otherwise a farther runner could "steal" a
    // hit that should've landed on someone standing closer to the trapper.
    let closest: PlayerState | null = null;
    let closestDistSq = Infinity;
    for (const target of this.state.players.values()) {
      if (target.role !== 'runner' || !target.isAlive || target.hasFinished) continue;
      if (
        !isHitByShot(trapper.x, trapper.y, trapper.aimAngle, target.x, target.y, range, cone, {
          shooterZ: trapper.z,
          aimPitch: trapper.aimPitch,
          targetZ: target.z,
        }) ||
        !canSee(this.state.platforms, trapper, target)
      ) {
        continue;
      }
      const dx = target.x - trapper.x;
      const dy = target.y - trapper.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < closestDistSq) {
        closestDistSq = distSq;
        closest = target;
      }
    }
    if (closest) {
      const dmg = isBerserkActive(trapper, Date.now()) ? berserkDamage : damage;
      this.damagePlayer(closest, dmg, trapper);
      this.sendHitFx(trapper.sessionId, dmg, closest.x, closest.y, (closest.z ?? 0) + 1.4, 'player');
    }
  }

  /** Hunt: a runner's hands / knife against the (released) trapper. */
  private resolveRunnerMelee(runner: PlayerState) {
    const range = runner.weaponRange > 0 ? runner.weaponRange : 1.8;
    const cone = runner.weaponConeRadians > 0 ? runner.weaponConeRadians : 0.6;
    const dmg = runner.weaponDamage > 0 ? runner.weaponDamage : 10;
    this.reactive.shoot(runner, range, cone, 0, 0, dmg, 'melee');
    for (const target of this.state.players.values()) {
      if (target.role !== 'trapper' || !target.isAlive) continue;
      if (
        !isHitByShot(runner.x, runner.y, runner.aimAngle, target.x, target.y, range, cone, {
          shooterZ: runner.z,
          aimPitch: runner.aimPitch,
          targetZ: target.z,
        }) ||
        !canSee(this.state.platforms, runner, target)
      ) {
        continue;
      }
      this.damagePlayer(target, dmg, runner);
      this.sendHitFx(runner.sessionId, dmg, target.x, target.y, (target.z ?? 0) + 1.4, 'player');
      break;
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

  private respawnAtCheckpoint(player: PlayerState) {
    player.x = player.checkpointX;
    player.y = player.checkpointY;
    player.z = player.checkpointZ + 0.05;
    player.vz = 0;
    player.health = Math.max(player.health, 60);
    player.isAlive = true;
    player.isGrounded = true;
    player.hasFinished = false;
  }

  private tryPressButtons(player: PlayerState, sessionId: string, now: number) {
    for (const btn of this.customButtons) {
      if (!this.isPlayerInActivationRadius(player, btn)) continue;
      if (this.hunt.active && btn.id === this.hunt.buttonId) {
        // The finish button belongs to the hunt flow, never to the trap logic.
        this.hunt.pressButton(player);
        continue;
      }
      // Hunt maps: traps are the trapper's tool, with a 3–10s cooldown per trap type.
      if (this.hunt.active && player.role !== 'trapper') continue;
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
    const cooldown = this.hunt.active ? Math.max(3000, Math.min(10000, zone.cooldownMs)) : zone.cooldownMs;
    if (now - last < cooldown) return;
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

  private damagePlayer(player: PlayerState, amount: number, attacker?: PlayerState) {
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
    const wasAlive = player.isAlive && player.health > 0;
    player.health = Math.max(0, player.health - dmg);
    if (player.health <= 0) {
      if (wasAlive && this.hunt.active) {
        player.deaths = (player.deaths || 0) + 1;
        player.killStreak = 0;
        if (attacker) {
          attacker.kills = (attacker.kills || 0) + 1;
          broadcastKillFeed(this, {
            killer: attacker.username,
            killerId: attacker.sessionId,
            victim: player.username,
            victimId: player.sessionId,
            kind: attacker.role === 'trapper' ? 'trap' : 'player',
          });
        }
        player.isAlive = false;
        if (player.role === 'trapper') this.hunt.onTrapperDeath(attacker);
        else if (player.role === 'runner') this.hunt.onRunnerDeath(player);
        return;
      }
      if (wasAlive) {
        player.deaths = (player.deaths || 0) + 1;
        player.killStreak = 0;
        // Trapper gets a kill credit when eliminating a runner.
                if (player.role === 'runner') {
          for (const p of this.state.players.values()) {
            if (p.role === 'trapper' && p.isAlive) {
              p.kills = (p.kills || 0) + 1;
              p.killStreak += 1;
              broadcastKillFeed(this, {
                killer: p.username,
                killerId: p.sessionId,
                victim: player.username,
                victimId: player.sessionId,
                kind: 'trap',
              });
              break;
            }
          }
        }
      }
      player.isAlive = false;
    }
  }

  /**
   * Admin dashboard control surface — called via matchMaker.getLocalRoomById()
   * from the /admin/live-matches HTTP routes (server/src/index.ts), not a
   * Colyseus onMessage. There's no in-room client for these; the acting
   * admin is on the website, not necessarily connected to this match.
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
    // No reportRewards() call — an admin-cancelled match never completed
    // organically, so no rewards are granted (players keep xpEarned/vpEarned
    // at their default 0).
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
      mode: 'deathrun',
      detail: reason,
    });
    if (result.ok) {
      this.clients.getById(targetSessionId)?.leave(4001, 'banned_by_admin');
    }
    return result;
  }

  /** Server-authored info line, same 'chat' channel, distinct sender so
   * clients can style it differently from a real player's message. */
  private systemMessage(text: string): void {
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
      this.systemMessage(`${team === 'trapper' ? 'Trapper' : 'Runners'} have no timeouts left.`);
      return;
    }
    this.teamTimeoutsUsed.set(team, used + 1);
    this.state.adminPaused = true;
    this.teamTimeoutResumeAt = Date.now() + TIMEOUT_DURATION_MS;
    const remaining = MAX_TIMEOUTS_PER_TEAM - used - 1;
    this.systemMessage(
      `${player.username} called a timeout (${remaining} left for ${team === 'trapper' ? 'Trapper' : 'Runners'}). Match paused for 60s.`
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
      `${player.username} called for a surrender vote (${team === 'trapper' ? 'Trapper' : 'Runners'})! Type @yes or @no — needs a majority of ${members.length}.`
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

  /** Resolves immediately once either side reaches a strict majority of
   * the team's CURRENT roster (not just however many votes were cast, and
   * re-counted against current members each time in case someone left
   * mid-vote). */
  private checkSurrenderVote(): void {
    const vote = this.surrenderVote;
    if (!vote) return;
    const memberIds = new Set(this.teamMembers(vote.team).map((m) => m.sessionId));
    const yesCount = Array.from(vote.yes).filter((id) => memberIds.has(id)).length;
    const noCount = Array.from(vote.no).filter((id) => memberIds.has(id)).length;
    const needed = Math.floor(memberIds.size / 2) + 1;

    if (yesCount >= needed) {
      this.surrenderVote = null;
      const opposing: 'trapper' | 'runner' = vote.team === 'trapper' ? 'runner' : 'trapper';
      this.systemMessage(
        `Surrender vote passed — ${vote.team === 'trapper' ? 'Trapper' : 'Runners'} surrendered.`
      );
      // A surrender is a REAL conclusion (unlike admin cancel) — the
      // opposing side gets their normal win rewards via endRound's
      // existing reportRewards() call.
      this.endRound(opposing);
      return;
    }
    if (noCount >= needed) {
      this.surrenderVote = null;
      this.systemMessage('Surrender vote failed.');
    }
  }

  private endRound(winnerRole: 'trapper' | 'runner') {
    if (this.state.phase === 'results') return;
    this.state.phase = 'results';
    publishSurvival(this.state.players.values());
    this.state.winnerRole = winnerRole;
    this.resultsElapsedMs = 0;

    for (const player of this.state.players.values()) {
      if (player.role === 'runner') {
        player.distance = Math.max(
          player.distance,
          Math.floor(Math.max(0, player.x - this.state.courseStartX))
        );
      }
      const outcome = displayDeathrunOutcome(winnerRole, player.role, player.isAlive);
      player.score =
        outcome === 'win'
          ? 100 + Math.floor(player.distance)
          : Math.max(0, Math.floor(player.distance * 0.35));
    }

    void this.reportRewards(winnerRole);
  }

  /** protected (not private) so DeathrunPracticeRoom can override and skip
   * real reward reporting entirely for solo map-editor Play Test runs. */
  protected async reportRewards(winnerRole: 'trapper' | 'runner') {
    const matchId = this.state.matchId || `${this.roomId}-${Date.now()}`;
    this.state.matchId = matchId;

    const players = Array.from(this.state.players.values()).map((p) => ({
      userId: p.userId,
      role: p.role,
      isAlive: p.isAlive,
      hasFinished: p.hasFinished,
      score: p.score,
      distance: p.distance,
      kills: p.kills,
      deaths: p.deaths,
      ...this.huntStatsFor(p.sessionId),
    }));

    const awards = await reportMatchResults({
      matchId,
      mode: 'deathrun',
      pluginMode: publishedMapModeKey(this.roomName),
      winnerRole,
      players,
    });

    if (awards) {
      applyAwardsByUserId(this.state.players.values(), awards.players);
      this.state.rewardsReady = true;
    } else {
      // Local display-only path — client falls back to record* with matchId.
      for (const player of this.state.players.values()) {
        const outcome = displayDeathrunOutcome(
          winnerRole,
          player.role,
          player.isAlive
        );
        const reward = DISPLAY_DEATHRUN_REWARDS[outcome] ?? DISPLAY_DEATHRUN_REWARDS.loss;
        player.xpEarned = reward.xp;
        player.vpEarned = reward.vp;
        player.kpDelta = 0;
      }
      this.state.rewardsReady = false;
    }
  }

  /** Per-runner Hunt stats for the match report (finish time, lazy, trapper kills, trap hits, progress). */
  private huntStatsFor(sessionId: string): Record<string, number | boolean> {
    if (!this.hunt.machine) return {};
    const row = this.state.hunt.stats.find((r) => r.sessionId === sessionId);
    if (!row) return {};
    return {
      finishTimeMs: row.finishTimeMs,
      lazy: row.lazy,
      trapperKills: row.trapperKills,
      trapHits: row.trapHits,
      courseProgress: row.progress,
    };
  }

  private tickResults(dtMs: number) {
    this.resultsElapsedMs += dtMs;
    if (this.resultsElapsedMs >= RESULTS_DISPLAY_MS) {
      this.state.phase = 'lobby';
      this.state.countdownMs = 0;
      this.state.trapperSessionId = '';
      this.state.winnerRole = '';
      this.state.rewardsReady = false;
      // New match = new buy window; drop last match's purchases.
      this.purchasedWeaponBySession.clear();
      Array.from(this.state.players.values()).forEach((player, index) => {
        player.role = 'runner';
        player.credits = 0;
        player.weaponSkinId = '';
        this.applyRoleWeapon(player, player.sessionId);
        player.health = getMaxHealth(player);
        player.energy = getMaxEnergyFor(player);
        player.isAlive = true;
        player.hasFinished = false;
        this.resetMatchTelemetry(player);
        this.applySpawnPosition(player, index);
        player.vz = 0;
      });
      // Re-sync to whatever is currently published as Active — a room can live
      // across many rounds, so without this a map edit published mid-session
      // (e.g. taller walls) never reaches players until an admin manually
      // restarts Colyseus. Every new round now re-checks the cloud MAIN doc.
      if (this.usePublishedActiveMap) {
        void fetchActiveMapPayload(publishedMapModeKey(this.roomName)).then((active) => {
          if (!active) return;
          this.bootstrapCustomMap(
            active.payload as Parameters<DeathrunRoom['bootstrapCustomMap']>[0],
            `server:${active.name}`,
            true
          );
        });
      }
    }
  }
}
