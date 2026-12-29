'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SPEED_FOV_KICK,
  SPEED_OVERLAY_STYLE,
  createCameraLean,
  landingImpact,
  stepSpeedFx,
} from './effects/speed-feel';
import { placeScopeCamera, scopeLevels } from './effects/scope';
import { SniperScope } from './ui/sniper-scope';
import { sanitizeHudSettings, type HudSettings } from './ui/hud-settings';
import * as THREE from 'three';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRoomState } from './net/use-room-state';
import type { JoinOptions } from './net/connection';
import type { ChatMessage, NetObstacleState, NetPlatformState, NetPlayerState, PlayerInputMessage } from './net/types';
import type { KillFeedEvent } from '@shared/kill-feed';
import { InputManager } from './input/input-manager';
import { isTextField } from './input/keyboard';
import type { DualJoystick } from './input/dual-joystick';
import { type ThreeWorld, createThreeWorld, cameraInsideBody, updateFollowCamera } from './renderer/three-world';
import type { FollowCameraOpts } from './renderer/three-world';
import { SprintParticles } from './effects/sprint-particles';
import { DamageNumberFx } from './effects/damage-numbers';
import {
  playSound,
  preloadSoundboard,
  applyPlayerMatchAudio,
  setMusicDuck,
  playIngameMusic,
  stopIngameMusic,
} from './effects/soundboard';
import { playMoveSfx, playTrapHitSfx, playWeaponFireSfx, playWeaponReloadSfx, supportPadKind } from './effects/weapon-sfx';
import { MovementSounds } from './effects/movement-sfx';
import {
  collectRemoteMonsterCues,
  collectRemotePlayerCues,
  distanceToListener,
  nearestCues,
  playSpatialCues,
  type MonsterSfxPrev,
  type RemoteSfxPrev,
  type SpatialCue,
  volumeAtDistance,
} from './effects/spatial-sfx';
import {
  AFK_TIMEOUT_MS,
  AFK_WARNING_MS,
  inHorizontalRadius,
  isVoidFall,
  overlappingHazard,
  overlappingPadOfKind,
  pendingImpactCue,
} from './effects/impact-sfx';
import { ThreeCharacter } from './entities/three-character';
import { mapStanceFor } from './entities/weapon-grip';
import { findWeaponFinish, heldWeaponLook } from '@/lib/weapon-skin-slots';
import { ThreeMap } from './entities/three-map';
import { HordeMonsterLayer } from './entities/horde-monsters';
import { CustomMapOverlay } from './entities/custom-map-overlay';
import {
  detectTouchDevice,
  CAMERA_YAW_KEY_SPEED,
  CAMERA_YAW_STICK_SENS,
  NETWORK_SEND_INTERVAL_MS,
  SPAWN_X,
  WORLD_HEIGHT,
} from './utils/constants';
import { HUD } from './ui/hud';
import { ComboHud, MatchTally } from './ui/combo-hud';
import { Minimap } from './ui/minimap';
import { ComboTracker } from './effects/combo-tracker';
import { createKillZoom } from './effects/kill-zoom';
import { toThree } from './renderer/coords';
import { comboTier } from './effects/kill-streak-tiers';
import { MatchIntroBanner } from './ui/match-intro-banner';
import { GameMenu, LevelUpPopup, useGameProgression } from './ui/game-menu';
import { Scoreboard } from './ui/scoreboard';
import { PauseMenu, useGameFullscreen } from './ui/pause-menu';
import { LobbyOverlay } from './modes/deathrun/lobby-overlay';
import { CountdownOverlay } from './modes/deathrun/countdown-overlay';
import { ResultsScreen } from './modes/deathrun/results-screen';
import { MobilePlayGate } from './ui/mobile-play-gate';
import { publicSiteUrl } from '@/lib/engine/runtime';
import { speedUpRays } from './renderer/fast-rays';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { WeaponShop, type WeaponPreset, mapShopItemsToPresets, testShopPresets, mapPowerUpsToPresets, mapShopSkinsToPresets } from './ui/weapon-shop';
import { JoystickOverlay } from './ui/joystick-overlay';
import { MobileActionButtons } from './ui/mobile-action-buttons';
import { Crosshair, kickCrosshair } from './ui/crosshair';
import { ShotFx } from './entities/shot-fx';
import { PowerFx } from './effects/power-fx';
import { PowerupFx } from './effects/powerup-fx';
import { InspectCamera, inspectCameraOpts } from './tps/inspect-camera';
import { HitMarker, type HitMarkerKind } from './ui/hit-marker';
import { KillFeed } from './ui/kill-feed';
import { HillHud, type HillMessage } from './ui/hill-hud';
import { BossBar } from './ui/boss-bar';
import { BossIntroCard } from './ui/boss-intro-card';
import { BossIntroDirector, type BossIntroInfo } from './entities/boss-intro';
import { ScreenFx, type SplatKind } from './effects/screen-fx';
import { DamageFlash } from './ui/damage-flash';
import { ImpactLines, type ImpactKind } from './ui/impact-lines';
import { hitPower } from './effects/anime-fx';
import { MvpStage } from './entities/mvp-stage';
import { MvpShow, type MatchBests } from './ui/mvp-show';
import { rankMatch, type MvpRow } from '@shared/mvp';
import { BossZoneLayer } from './entities/boss-zones';
import { CtfHud, type CtfEventMessage, type CtfMessage } from './ui/ctf-hud';
import { CtfFlagLayer } from './entities/ctf-flags';
import { LiveChatOverlay } from './ui/live-chat-overlay';
import { AdminInGamePanel } from './ui/admin-in-game-panel';
import { canActivateAbility, defaultAbilityHostState } from '@shared/active-abilities';
import { powerBlockReason, powersEnabled } from '@shared/power-rules';
import { BARE_HANDS, HANDS_ID, useWeaponSlots, WEAPON_SLOT_HINT } from './ui/weapon-slots';
import { HANDS_CHARGE_MS } from '@shared/weapon-pack';
import { useConfirmLeave } from './ui/use-confirm-leave';
import { useToast } from '@/hooks/use-toast';
import { parseAbilityLevels } from '@shared/ability-progression';
import {
  loadTpsViewSettings,
  mouseSensRadians,
  resolvePlatformTpsView,
  hydrateDefaultTpsViewFromApi,
  TPS_VIEW_STORAGE_KEY,
  type TpsViewSettings,
} from './tps/tps-view-settings';
import {
  hydrateWeaponCatalogFromApi,
  catalogWeaponLabel,
  resolveCatalogCombat,
} from '@/lib/weapon-catalog';
import { getKeyBindings } from '@/lib/key-bindings-config';
import { guardCtrlBinding } from '@/lib/ctrl-bind-guard';
import { canonicalBindKey, DEFAULT_KEY_BINDINGS, eventMatchesBind, formatBindKey, keyBindToCodes, type KeyBindAction } from '@shared/key-bindings';
import { resolveWallJumpEnabled } from '@shared/sim-constants';
import {
  loadPlayerMatchSettings,
  savePlayerMatchSettings,
  type PlayerMatchSettings,
} from './player-match-settings';
import dynamic from 'next/dynamic';
import {
  findWeaponAttachment,
  resolveAimOverlay,
  resolveWeaponCombat,
  type ResolvedAimOverlay,
  type WeaponCombatConfig,
  type WeaponCombatKind,
} from '@/lib/weapons';

type WeaponCombatConfigFireMode = NonNullable<WeaponCombatConfig['fireMode']>;
import type { SkinAttachment } from '@/lib/player-skins';
import { parseEquippedSkinsJson } from '@/lib/match-loadout';
import {
  getActivePlayMapIdForMode,
  mapDocSpawnPoints,
  mapDocPlayerSpawns,
  mapDocMonsterSpawns,
  mapDocTeamSpawns,
  mapDocHealthFloors,
  mapDocRedZones,
  mapDocRevivePads,
  mapDocToSimFinishes,
  mapDocToSimHazards,
  mapDocToSimPlatforms,
  mapDocToSimActions,
  mapDocToSimButtons,
  mapDocToSimTeleports,
  mapDocToWorldBounds,
  mapDocPushPayloads,
  mapDocControlPoints,
  mapDocCtfFlags,
  mapDocTriggerZones,
  mapDocWaveAnchors,
  mapDocPluginEntities,
  prepareDocForPlayTest,
  type SimWorldBounds,
} from './editor/prefab-storage';
import {
  createSimScratch,
  invalidatePadSpatialCache,
  stepPlatformer,
  type SimBody,
  type SimPad,
  type SimPhysicsOpts,
  type SimScratch,
} from '@/lib/platformer-sim';
import { weighted } from '@shared/weighted-physics';
import { applyPowerupPhys } from '@shared/powerups';
import { ensurePowerupDefsLoaded, netPowerupMods } from '@/lib/powerup-client';
import { PowerupTrails } from './effects/powerup-trail';
import { packDefFor, weaponKick } from '@shared/weapon-weight';
import { RecoilTracker } from '@shared/recoil-pattern';
import { ReactiveClientFx, type ReactiveNetEvent } from './effects/reactive-client';
import { ensureReactive } from './editor/map-document';
import { scatterOffset, shotAccuracy } from '@shared/shot-accuracy';
import { advanceMovingPads, applyPadCarry } from '@shared/moving-platform';
import {
  predictCombatHit,
  reconcilePredictedBody,
  type CombatPredictTarget,
} from '@/lib/client-prediction';
import { loadMapPlayable, loadDeathrunReferenceMap } from './editor/map-storage';
import type { MapDocument } from './editor/map-document';
import { applyDeathrunFeel, ensureDeathrunSettings, ensureEnvironment, shopItemsForMode, shopPowerUpsForMode, shopSkinsForMode, ensureShopSettings, ensureCombatSettings, resolveWeaponHoldPose, weaponIsGunOriented } from './editor/map-document';
import { applyAuthoredEnvironment, SUN_HOME } from './editor/map-scene-visuals';
import { registerParity } from './renderer/parity-snapshot';
import type { KilrunMode } from '@/lib/game-modes';
import { isCoreKilrunMode, queueRoomName, registerModesFromPluginRuntime, resolveModeBase } from '@/lib/game-modes';
import { loadMapEmbeddedPlugins } from '@/lib/engine/plugin-loader';
import { getActiveCloudMapDocument } from '@/lib/game-map-actions';
import { facingOnSpawn } from './net/spawn-facing';
import { getMyMetricCounts } from '@/lib/actions';
import { HordeLobbyOverlay } from './modes/horde/lobby-overlay';
import { LevelCleared, type LevelClearedMessage } from './ui/level-cleared';
import { parsePlaceKey } from '@shared/horde-levels';
import { HordeResultsScreen } from './modes/horde/results-screen';
import { CompetitiveLobbyOverlay } from './modes/competitive/lobby-overlay';
import { CompetitiveResultsScreen } from './modes/competitive/results-screen';
import { ModeStatusHud } from './ui/mode-status-hud';
import { HuntHud, HuntResults } from './ui/hunt-hud';
import { BattleRoyaleLayer } from './entities/battle-royale-layer';
import { DEFAULT_CONSOLE_SETTINGS, LiveBotPanel } from './editor/live-bot-panel';
import { InteractPrompt } from './ui/interact-prompt';
import { interactSpots, lootSpots, nearestSpot } from './ui/interact-target';
import { BattleRoyaleHud } from './modes/battleroyale/battle-royale-hud';
import type { GameRoomName } from './net/connection';

const MapEditor = dynamic(() => import('./editor/map-editor'), { ssr: false });

interface KilrunEngineProps {
  joinOptions: JoinOptions;
  onExit: () => void;
  /** Test Play and Live Test: start the same match again. Leaving then goes back to the editor. */
  onRestart?: () => void;
  xpProgress?: number;
  isAdmin?: boolean;
  /** Shop-equipped skin attachments for the local player avatar. */
  equippedSkins?: SkinAttachment[] | null;
  /** Which game mode room to join. */
  mode?: KilrunMode;
  /** Competitive only — casual skips KP; ranked requires Premium. */
  competitiveQueue?: 'casual' | 'ranked';
  /** Fired once after Colyseus connect (party leader publishes room id). */
  onRoomConnected?: (roomId: string) => void;
  /**
   * Map editor "Play Test" only — join this Colyseus room name instead of the
   * one derived from `mode` (e.g. 'deathrun_practice' instead of 'deathrun').
   * The room is private/solo and never grants real rewards; every other
   * gameplay/UI code path (HUD, chat, admin panel, menus) is untouched and
   * keyed off `mode` as normal.
   */
  roomNameOverride?: GameRoomName;
  /**
   * Map editor "Play Test" only — an in-progress, possibly-unsaved map draft
   * to use directly instead of fetching the published Active cloud map. When
   * set, skips the network fetch entirely so editing the map live and hitting
   * Play Test always reflects exactly what's in the editor right now.
   */
  draftDoc?: MapDocument | null;
  /**
   * Map editor "Play Test" only — forces the solo player's role in a
   * 'deathrun_practice' room (no second player to auto-assign trapper to).
   * Ignored by any other room.
   */
  practiceRole?: 'runner' | 'trapper';
}

/** RMB aim screen effect — style + strengths come from the weapon's aimOverlay. */
function AimOverlay({ overlay }: { overlay: ResolvedAimOverlay }) {
  const { style, blurPx, darken, edgeStart } = overlay;
  const stop = (pct: number) => `${Math.min(100, Math.max(0, pct))}%`;
  const mask = `radial-gradient(circle at center, transparent ${stop(edgeStart)}, black ${stop(edgeStart + 55)})`;
  const darkBg = `radial-gradient(circle at center, transparent ${stop(edgeStart)}, rgba(0,0,0,${(darken * 0.6).toFixed(3)}) ${stop(edgeStart + 8)}, rgba(0,0,0,${darken.toFixed(3)}) ${stop(edgeStart + 34)})`;
  return (
    <>
      {blurPx > 0 && (
        <div
          className="pointer-events-none absolute inset-0 z-[120]"
          aria-hidden
          style={{
            backdropFilter: `blur(${blurPx}px)`,
            WebkitBackdropFilter: `blur(${blurPx}px)`,
            WebkitMaskImage: mask,
            maskImage: mask,
          }}
        />
      )}
      {style === 'scope' && darken > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[120]" aria-hidden style={{ background: darkBg }} />
      )}
    </>
  );
}

export default function KilrunEngine({
  joinOptions,
  onExit,
  onRestart,
  xpProgress: _xpProgress = 0,
  isAdmin = false,
  equippedSkins = null,
  mode = 'deathrun',
  competitiveQueue = 'casual',
  onRoomConnected,
  roomNameOverride,
  draftDoc = null,
  practiceRole,
}: KilrunEngineProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  /** Test play rooms let you try any weapon at any time. */
  const isTestPlay = !!roomNameOverride?.endsWith('_practice');
  const [testShopOpen, setTestShopOpen] = useState(false);
  const [botMenuOpen, setBotMenuOpen] = useState(false);
  const consoleSettingsRef = useRef(DEFAULT_CONSOLE_SETTINGS);
  const hostRef = useRef<HTMLDivElement>(null);
  const sprintFxRef = useRef<HTMLDivElement>(null);
  /** Sniper zoom step: 0 = not scoped. */
  const [scope, setScope] = useState(0);
  const joystickRef = useRef<DualJoystick | null>(null);
  const pausedRef = useRef(false);
  const gameMenuOpenRef = useRef(false);
  const inputManagerRef = useRef<InputManager | null>(null);
  const mouseFreeRef = useRef(false);
  const simMode = resolveModeBase(mode);
  const { toast } = useToast();
  const roomName: GameRoomName =
    roomNameOverride ??
    (simMode === 'competitive' && isCoreKilrunMode(mode)
      ? queueRoomName(mode, competitiveQueue === 'ranked')
      : mode);
  const {
    connectionRef,
    playersRef,
    obstaclesRef,
    platformsRef,
    rendererCallbacksRef,
    room,
    localPlayer,
    playerCount,
    connectionError,
    connectionState,
  } = useRoomState(joinOptions, roomName);
  // Scope style follows the weapon the server says is held (weaponId / fire
  // mode), not the loadout skin — a sniper bought in-match is not in equippedSkins.
  const aimOverlayCfg = resolveAimOverlay({
    fireMode:
      (localPlayer?.weaponFireMode as WeaponCombatConfigFireMode | undefined) ||
      resolveWeaponCombat(findWeaponAttachment(equippedSkins)).fireMode,
    aimOverlay:
      (localPlayer?.weaponId ? resolveCatalogCombat(localPlayer.weaponId).aimOverlay : undefined) ??
      resolveWeaponCombat(findWeaponAttachment(equippedSkins)).aimOverlay,
  });

  const sendChatToRoom = useCallback(
    (text: string, scope: 'all' | 'team') => {
      connectionRef.current?.sendChat(text, scope);
    },
    [connectionRef]
  );

  const registerOnChat = useCallback(
    (cb: (msg: ChatMessage) => void) => {
      connectionRef.current?.onChat(cb);
    },
    [connectionRef]
  );

  useEffect(() => {
    if (!onRoomConnected) return;
    let published = false;
    const publish = () => {
      if (published) return;
      const rid = connectionRef.current?.roomId;
      if (!rid) return;
      published = true;
      onRoomConnected(rid);
    };
    publish();
    const t = setInterval(publish, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRoomConnected]);

  const isMobile = detectTouchDevice();
  const [assetsReady, setAssetsReady] = useState(false);
  const [customMapLoadError, setCustomMapLoadError] = useState<string | null>(null);
  const [bossIntro, setBossIntro] = useState<BossIntroInfo | null>(null);
  const [pauseWanted, setPaused] = useState(false);
  // Nothing skips a boss's introduction: Esc opens the menu once it is over.
  const paused = pauseWanted && !bossIntro;
  const [gameMenuOpen, setGameMenuOpen] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [mouseFree, setMouseFree] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [keyBindings, setKeyBindings] = useState<Record<KeyBindAction, string>>(DEFAULT_KEY_BINDINGS);
  const [matchSettings, setMatchSettings] = useState<PlayerMatchSettings>(() => loadPlayerMatchSettings());
  const { masterVolume, sfxVolume, musicVolume } = matchSettings;
  const [slideCooldownMs, setSlideCooldownMs] = useState(800);
  const [customHud, setCustomHud] = useState<HudSettings | null>(null);
  const matchSettingsRef = useRef(matchSettings);
  matchSettingsRef.current = matchSettings;
  const worldApiRef = useRef<Pick<ThreeWorld, 'setBloomEnabled' | 'setGraphics'> | null>(null);
  useEffect(() => {
    gameMenuOpenRef.current = gameMenuOpen;
  }, [gameMenuOpen]);
  const gameProgression = useGameProgression(joinOptions.userId);
  const abilityLevelsRef = useRef<Record<string, number>>({});
  abilityLevelsRef.current = gameProgression.progression?.abilities ?? {};
  useEffect(() => {
    if (room.phase !== 'results') return;
    gameProgression.refresh();
    const timers = [800, 2500, 4200].map((ms) =>
      window.setTimeout(() => gameProgression.refresh(), ms)
    );
    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, room.rewardsReady]);
  useEffect(() => {
    if (gameMenuOpen) gameProgression.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMenuOpen]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [aiming, setAiming] = useState(false);
  const aimingRef = useRef(false);
  const [comboTracker] = useState(() => new ComboTracker());
  const [mvp, setMvp] = useState<{ rows: MvpRow[]; bests: MatchBests; won: boolean } | null>(null);
  const mvpRowsRef = useRef<MvpRow[] | null>(null);
  mvpRowsRef.current = mvp?.rows ?? null;
  const [interactLabel, setInteractLabel] = useState<string | null>(null);
  const [impact, setImpact] = useState<{ token: number; kind: ImpactKind; strength: number }>({ token: 0, kind: 'heavy', strength: 0 });
  const [hitMarker, setHitMarker] = useState<{ token: number; kind: HitMarkerKind }>({
    token: 0,
    kind: 'player',
  });
  const [hill, setHill] = useState<HillMessage | null>(null);
  const [zoneMsg, setZoneMsg] = useState<string | null>(null);
  const [ctf, setCtf] = useState<CtfMessage | null>(null);
  const [ctfEvent, setCtfEvent] = useState<(CtfEventMessage & { token: number }) | null>(null);
  const [killFeedEvent, setKillFeedEvent] = useState<(KillFeedEvent & { token: number }) | null>(
    null
  );
  const [tpsHud, setTpsHud] = useState<TpsViewSettings>(() => loadTpsViewSettings());
  const tpsRef = useRef(tpsHud);
  tpsRef.current = tpsHud;

  // Hydrate admin-tunable global weapon stats + camera default from the DB
  // once per page load. Both are safe no-ops on any network/DB failure — the
  // hardcoded static catalog / DEFAULT_TPS_VIEW keep working either way.
  useEffect(() => {
    hydrateWeaponCatalogFromApi();
    hydrateDefaultTpsViewFromApi().then((changed) => {
      if (
        changed &&
        typeof window !== 'undefined' &&
        !window.localStorage.getItem(TPS_VIEW_STORAGE_KEY)
      ) {
        // Only refresh the HUD default if the player hasn't set their own
        // per-browser camera preference (that always takes priority).
        setTpsHud(loadTpsViewSettings());
      }
    });
  }, []);
  const { toggle: toggleFullscreen } = useGameFullscreen(rootRef, true);
  const customDocRef = useRef<MapDocument | null>(null);
  const customLoadedRef = useRef(false);
  const cloudDocRef = useRef<MapDocument | null>(null);
  const [liveMapLocalId, setLiveMapLocalId] = useState<string | null>(null);
  /** Deathrun MAIN map 3rd View — overrides camera for every game mode. */
  const deathrunTpsRef = useRef<unknown | null>(null);
  const deathrunDocRef = useRef<MapDocument | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [shopMetricCounts, setShopMetricCounts] = useState<Record<string, number>>({});
  const equippedSkinsRef = useRef<SkinAttachment[] | null>(equippedSkins ?? null);
  equippedSkinsRef.current = equippedSkins ?? null;
  const charactersRef = useRef<Map<string, ThreeCharacter>>(new Map());
  const localSessionRef = useRef<string | null>(null);
  const roomPhaseRef = useRef(room.phase);
  roomPhaseRef.current = room.phase;
  const lastMapSessionRef = useRef<string | null>(null);
  /**
   * Server moving-platform clock plus the local time we received it, so the
   * render loop can extrapolate between 30Hz patches and still evaluate the
   * same triangle wave the server does.
   */
  const motionClockRef = useRef({ baseMs: 0, receivedAt: 0 });
  useEffect(() => {
    motionClockRef.current = {
      baseMs: room.motionElapsedMs ?? 0,
      receivedAt: performance.now(),
    };
  }, [room.motionElapsedMs]);

  // Hard reconnect (dropped WS / new room): allow a lobby re-push. Seamless
  // Colyseus reconnect stays `connected` with the same session and map.
  useEffect(() => {
    if (connectionState === 'reconnecting' || connectionState === 'lost') {
      customLoadedRef.current = false;
    }
  }, [connectionState]);

  // Prefer cloud Active map for this mode (works for all clients), fall back to localStorage.
  // Deathrun MAIN 3rd View always wins camera/crosshair for Horde / Comp / Deathrun.
  useEffect(() => {
    let cancelled = false;
    setCloudReady(false);
    if (draftDoc) {
      // Play Test from the map editor — use the in-progress draft exactly as
      // authored, skip the Active-cloud-map network fetch entirely so this
      // always reflects what's currently in the editor, saved or not.
      cloudDocRef.current = draftDoc;
      customLoadedRef.current = false;
      deathrunTpsRef.current = draftDoc.tpsView ?? null;
      const applied = resolvePlatformTpsView({
        modeMapOverride: draftDoc.tpsView ?? null,
        deathrunMapOverride: deathrunTpsRef.current,
      });
      tpsRef.current = applied;
      setTpsHud(applied);
      setCloudReady(true);
      return () => {
        cancelled = true;
      };
    }
    void Promise.all([
      getActiveCloudMapDocument(mode),
      simMode === 'deathrun'
        ? Promise.resolve(null)
        : getActiveCloudMapDocument('deathrun').catch(() => null),
    ])
      .then(([cloud, deathrunCloud]) => {
        if (cancelled) return;
        const localDeathrunId = getActivePlayMapIdForMode('deathrun');
        const localDeathrun = localDeathrunId ? loadMapPlayable(localDeathrunId) : null;
        deathrunDocRef.current = deathrunCloud?.document ?? null;
        deathrunTpsRef.current =
          deathrunCloud?.document?.tpsView ??
          (simMode === 'deathrun' ? cloud?.document?.tpsView : null) ??
          localDeathrun?.tpsView ??
          null;

        if (cloud?.document) {
          cloudDocRef.current = cloud.document;
          setLiveMapLocalId(cloud.localId || cloud.id);
          // Allow lobby effect to re-push if we already short-circuited on local-only miss.
          customLoadedRef.current = false;
        }

        const applied = resolvePlatformTpsView({
          // Another mode's own camera only counts when there is no Deathrun one to use.
          modeMapOverride: deathrunTpsRef.current ? null : cloud?.document?.tpsView ?? null,
          deathrunMapOverride: deathrunTpsRef.current,
        });
        tpsRef.current = applied;
        setTpsHud(applied);
      })
      .catch(() => {
        /* local fallback only */
        const localDeathrunId = getActivePlayMapIdForMode('deathrun');
        const localDeathrun = localDeathrunId ? loadMapPlayable(localDeathrunId) : null;
        deathrunTpsRef.current = localDeathrun?.tpsView ?? null;
        const applied = resolvePlatformTpsView({
          deathrunMapOverride: deathrunTpsRef.current,
        });
        tpsRef.current = applied;
        setTpsHud(applied);
      })
      .finally(() => {
        if (!cancelled) setCloudReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, simMode, draftDoc]);

  // Load progression metrics for weapon unlock gates in the buy shop.
  useEffect(() => {
    if (mode !== 'horde' && mode !== 'competitive') return;
    let cancelled = false;
    const items = shopItemsForMode(
      customDocRef.current ?? cloudDocRef.current,
      simMode === 'competitive' ? 'competitive' : 'horde'
    );
    const metrics = items
      .map((it) => it.unlockMetric)
      .filter((m): m is string => typeof m === 'string' && m.length > 0);
    if (metrics.length === 0) {
      setShopMetricCounts({});
      return;
    }
    void getMyMetricCounts(metrics)
      .then((counts) => {
        if (!cancelled) setShopMetricCounts(counts);
      })
      .catch(() => {
        if (!cancelled) setShopMetricCounts({});
      });
    return () => {
      cancelled = true;
    };
  }, [mode, simMode, cloudReady, room.buyPhaseMs]);

  const [levelCleared, setLevelCleared] = useState<LevelClearedMessage | null>(null);
  const closeLevelCleared = useCallback(() => setLevelCleared(null), []);
  /** Draws another Horde place without reconnecting; set by the scene. */
  const swapPlaceRef = useRef<((key: string) => void) | null>(null);

  // The server zeroes the streak on every death, respawning or not.
  useEffect(() => {
    if (!localPlayer?.killStreak) comboTracker.died();
  }, [localPlayer?.killStreak, comboTracker]);
  useEffect(() => {
    if (room.phase === 'results' && !room.wasCancelled) {
      // The match as it ended: the room clears everybody's numbers for the next one.
      const rows = rankMatch(
        Array.from(playersRef.current, ([id, p]) => ({
          id,
          name: p.username || 'Player',
          role: p.role,
          kills: p.kills ?? 0,
          deaths: p.deaths ?? 0,
          score: p.score ?? 0,
          damage: p.customMoves?.damageDealt ?? 0,
          distance: p.distance ?? 0,
          survivedMs: p.customMoves?.survivedMs ?? 0,
          alive: p.isAlive !== false,
          finished: !!p.hasFinished,
        })),
        simMode,
        room.winnerRole
      );
      if (rows.length) {
        const me = playersRef.current.get(connectionRef.current?.sessionId ?? '');
        setMvp({ rows, bests: { ...comboTracker.getBests() }, won: me?.role === room.winnerRole });
        // After the last hit of the match has rung out.
        window.setTimeout(() => playSound('mvp_show'), 900);
        setPaused(false);
        setGameMenuOpen(false);
        if (document.pointerLockElement) document.exitPointerLock?.();
      }
    } else if (room.phase !== 'results') {
      setMvp(null);
    }
    if (room.phase === 'results' || room.phase === 'lobby') comboTracker.reset();
    // Taken once, at the moment the match ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.phase, comboTracker]);

  // Push Active editor map for this mode to the server when lobby is ready
  useEffect(() => {
    const sessionId = connectionRef.current?.sessionId ?? null;
    if (sessionId !== lastMapSessionRef.current) {
      customLoadedRef.current = false;
      lastMapSessionRef.current = sessionId;
    }
    if (!cloudReady) return;
    if (connectionState !== 'connected') return;
    if (room.phase === 'results') {
      customLoadedRef.current = false;
      return;
    }
    if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
    // Horde places are chosen by the server.
    if (room.placeKey) return;
    if (customLoadedRef.current) return;
    if (!sessionId) return;

    let cancelled = false;

    const resolveDoc = async (): Promise<MapDocument | null> => {
      // Play Test (draftDoc) always reflects the live editor state already —
      // no network round trip needed. Otherwise, refetch the cloud Active map
      // fresh instead of trusting the mount-time cache: an admin who publishes
      // a map edit in another tab and returns to an already-open game tab
      // must not have their host push re-send the stale doc it loaded at
      // mount (which would clobber the server's own fresh fetch and bring
      // back the old wall heights / geometry).
      if (draftDoc) return prepareDocForPlayTest(draftDoc).doc;
      const fresh = await getActiveCloudMapDocument(mode).catch(() => null);
      if (fresh?.document) {
        cloudDocRef.current = fresh.document;
        setLiveMapLocalId(fresh.localId || fresh.id);
        return prepareDocForPlayTest(fresh.document).doc;
      }
      const raw =
        cloudDocRef.current ??
        (() => {
          const mapId = getActivePlayMapIdForMode(mode);
          if (!mapId) return null;
          return loadMapPlayable(mapId);
        })();
      if (!raw) return null;
      return prepareDocForPlayTest(raw).doc;
    };

    const pushCustomMap = (doc: MapDocument) => {
      // Re-check: the network refetch above may have outlived a disconnect,
      // a phase change, or a race with another push that already landed.
      if (cancelled || customLoadedRef.current || !connectionRef.current?.sessionId) return;
      const platforms = mapDocToSimPlatforms(doc);
      if (!platforms.length) return;
      // Same settings prediction uses (see the inherit step in the scene setup).
      const feelDoc =
        simMode !== 'deathrun'
          ? applyDeathrunFeel(doc, deathrunDocRef.current ?? loadDeathrunReferenceMap())
          : doc;

      const obstacles = mapDocToSimHazards(doc);
      const finishes = mapDocToSimFinishes(doc);
      const buttons = mapDocToSimButtons(doc);
      const actions = mapDocToSimActions(doc);
      const teleports = mapDocToSimTeleports(doc);
      const spawns = mapDocSpawnPoints(doc);
      const playerSpawns = mapDocPlayerSpawns(doc);
      const monsterSpawns = mapDocMonsterSpawns(doc);
      const waveAnchors = mapDocWaveAnchors(doc);
      const teams = mapDocTeamSpawns(doc);
      const healthFloors = mapDocHealthFloors(doc);
      const redZones = mapDocRedZones(doc);
      const revivePads = mapDocRevivePads(doc);
      const pushPayloads = mapDocPushPayloads(doc);
      const controlPoints = mapDocControlPoints(doc);
      const ctfFlags = mapDocCtfFlags(doc);
      const triggerZones = mapDocTriggerZones(doc);
      const worldBounds = mapDocToWorldBounds(doc, platforms, finishes);
      customDocRef.current = doc;
      customLoadedRef.current = true;
      connectionRef.current.sendLoadCustomMap({
        platforms,
        obstacles,
        finishes,
        buttons,
        actions,
        teleports,
        spawn: spawns.runner ?? playerSpawns[0] ?? undefined,
        trapperSpawn: spawns.trapper ?? undefined,
        playerSpawns,
        monsterSpawns,
        waveAnchors,
        teamASpawns: teams.teamA,
        teamBSpawns: teams.teamB,
        teamCSpawns: teams.teamC,
        healthFloors,
        redZones,
        revivePads,
        pushPayloads,
        controlPoints,
        ctfFlags,
        triggerZones,
        worldBounds,
        modeSettings: doc.modeSettings as Record<string, unknown> | undefined,
        combatSettings: ensureCombatSettings(feelDoc) as unknown as Record<string, unknown>,
        customMoves: doc.customMoves as unknown as Record<string, unknown>[] | undefined,
        shopSettings: ensureShopSettings(doc) as unknown as Record<string, unknown>,
        pluginRuntime: doc.pluginRuntime,
        pluginEntities: mapDocPluginEntities(doc),
      });
      if (practiceRole) {
        connectionRef.current.sendPracticeSetRole(practiceRole);
      }
    };

    void resolveDoc().then((doc) => {
      if (cancelled || !doc) return;
      registerModesFromPluginRuntime(doc.pluginRuntime);
      void loadMapEmbeddedPlugins(doc.pluginRuntime);
      pushCustomMap(doc);
    });

    return () => {
      cancelled = true;
    };
  }, [cloudReady, room.phase, connectionRef, playerCount, connectionError, connectionState, mode, practiceRole, draftDoc]);

  useEffect(() => {
    applyPlayerMatchAudio({ masterVolume, sfxVolume, musicVolume });
  }, [masterVolume, sfxVolume, musicVolume]);

  useEffect(() => {
    setMusicDuck(paused || editorOpen ? 0.22 : 1);
    return () => setMusicDuck(1);
  }, [paused, editorOpen]);

  useEffect(() => {
    pausedRef.current = paused || editorOpen;
    if (paused || editorOpen || gameMenuOpen) {
      if (document.pointerLockElement) document.exitPointerLock?.();
      // Don't let a freed cursor stay suspended once we leave gameplay —
      // menus already own the cursor, and resuming should re-lock normally.
      mouseFreeRef.current = false;
      setMouseFree(false);
      inputManagerRef.current?.mouse.setLockSuspended(false);
    }
  }, [paused, editorOpen, gameMenuOpen]);

  useEffect(() => {
    const onTps = (ev: Event) => {
      const detail = (ev as CustomEvent<TpsViewSettings>).detail;
      if (!detail) return;
      // Live editor saves still apply, but Deathrun MAIN map override stays on top.
      const clean = resolvePlatformTpsView({
        modeMapOverride: detail,
        deathrunMapOverride: deathrunTpsRef.current,
      });
      tpsRef.current = clean;
      setTpsHud(clean);
    };
    window.addEventListener('kilrun:tps-view', onTps as EventListener);
    return () => window.removeEventListener('kilrun:tps-view', onTps as EventListener);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!eventMatchesBind(e, keyBindings.pause)) return;
      e.preventDefault();
      if (editorOpen) return; // editor handles its own Esc
      setPaused((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen, keyBindings.pause]);

  const chargeRef = useRef<HTMLDivElement>(null);
  const equipRef = useRef<(preset: WeaponPreset) => void>(() => {});
  const currentWeaponIdRef = useRef<string | undefined>(undefined);
  useWeaponSlots({
    enabled: isTestPlay,
    items: () =>
      pausedRef.current || gameMenuOpenRef.current || editorOpen || testShopOpen
        ? []
        : [
            ...testShopPresets(
              customDocRef.current,
              simMode === 'competitive' ? 'competitive' : simMode === 'horde' ? 'horde' : 'deathrun'
            ),
            BARE_HANDS,
          ],
    currentId: () => currentWeaponIdRef.current,
    equip: (preset) => equipRef.current(preset),
    taken: () => Object.values(keyBindings).flatMap(keyBindToCodes),
  });
  useConfirmLeave(true);

  // Test play armory — I opens it and frees the cursor. Battle Royale: B opens the buy menu any time.
  const isBrLive = mode === 'battleroyale' && !isTestPlay;
  useEffect(() => {
    if (!isTestPlay && !isBrLive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== (isBrLive ? 'KeyB' : 'KeyI') || e.repeat) return;
      if (editorOpen || paused || gameMenuOpen) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      setTestShopOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTestPlay, isBrLive, editorOpen, paused, gameMenuOpen]);

  // Test play: N toggles the test console (bots in PvP, tester switches in Horde).
  const botsAvailable = isTestPlay && (simMode === 'competitive' || simMode === 'horde');
  useEffect(() => {
    if (!botsAvailable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || e.repeat) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      setBotMenuOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [botsAvailable]);

  useEffect(() => {
    if (!testShopOpen && !botMenuOpen) return;
    const input = inputManagerRef.current;
    const host = hostRef.current;
    input?.mouse.setLockSuspended(true);
    if (document.pointerLockElement) document.exitPointerLock?.();
    return () => {
      input?.mouse.setLockSuspended(false);
      if (!pausedRef.current) host?.requestPointerLock?.()?.catch?.(() => {});
    };
  }, [testShopOpen, botMenuOpen]);

  // In-game leveling / power upgrade menu (separate from Esc pause menu).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'm' || isTextField(e.target)) return;
      if (editorOpen || paused) return;
      e.preventDefault();
      setGameMenuOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen, paused]);

  // Admin panel — F2 (admin-only). X is Fly by default and must stay a power bind.
  useEffect(() => {
    if (!isAdmin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F2') return;
      if (editorOpen || paused) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || active?.isContentEditable) return;
      e.preventDefault();
      setAdminPanelOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen, paused, isAdmin]);

  // Scoreboard: hold (default Tab). Pointer lock stays on — classic FPS.
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (!eventMatchesBind(e, keyBindings.scoreboard)) return;
      if (editorOpen || paused || gameMenuOpen) return;
      e.preventDefault();
      setScoreboardOpen(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (!eventMatchesBind(e, keyBindings.scoreboard)) return;
      e.preventDefault();
      setScoreboardOpen(false);
    };
    window.addEventListener('keydown', onDown, { capture: true });
    window.addEventListener('keyup', onUp, { capture: true });
    return () => {
      window.removeEventListener('keydown', onDown, { capture: true });
      window.removeEventListener('keyup', onUp, { capture: true });
    };
  }, [editorOpen, paused, gameMenuOpen, keyBindings.scoreboard]);

  // Free mouse (default Alt): toggle pointer lock without opening pause.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!eventMatchesBind(e, keyBindings.freeMouse) || e.repeat) return;
      if (editorOpen || paused || gameMenuOpen) return;
      e.preventDefault();
      const freed = !mouseFreeRef.current;
      mouseFreeRef.current = freed;
      setMouseFree(freed);
      inputManagerRef.current?.mouse.setLockSuspended(freed);
      if (freed) {
        if (document.pointerLockElement) document.exitPointerLock?.();
      } else {
        hostRef.current?.requestPointerLock?.().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [editorOpen, paused, gameMenuOpen, keyBindings.freeMouse]);

  useEffect(() => {
    if (!cloudReady) return;
    const hostElement = hostRef.current;
    if (!hostElement) return;

    let disposed = false;
    let raf = 0;
    setCustomMapLoadError(null);
    const world = createThreeWorld(hostElement);
    world.setBloomEnabled(matchSettingsRef.current.bloom);
    world.setGraphics(matchSettingsRef.current.graphics);
    applyPlayerMatchAudio(matchSettingsRef.current);
    worldApiRef.current = world;
    const unregisterParity = registerParity({ label: 'live', renderer: world.renderer, scene: world.scene, camera: world.camera, ambient: world.ambient, sun: world.sun, hemi: world.hemi, tps: () => tpsRef.current });
    const activeId = getActivePlayMapIdForMode(mode);
    const localDoc = activeId ? loadMapPlayable(activeId) : null;
    const rawDocBase = cloudDocRef.current ?? localDoc;
    // Every other mode plays with the Deathrun map's camera, avatar, weapons and movement settings.
    const rawDoc =
      rawDocBase && simMode !== 'deathrun'
        ? applyDeathrunFeel(rawDocBase, deathrunDocRef.current ?? loadDeathrunReferenceMap())
        : rawDocBase;
    // Same spawn / play prep as Deathrun editor Play Test so live movement matches.
    const playDoc = rawDoc ? prepareDocForPlayTest(rawDoc).doc : null;
    const hasCustomMap = Boolean(playDoc);
    const map = new ThreeMap(world.scene, {
      hardcodedDecor: !hasCustomMap,
      hidePlatformMeshes: hasCustomMap,
      // Custom maps own sky/fog/mood — skip default cyan glow void.
      atmosphere: !hasCustomMap,
    });
    const overlay = new CustomMapOverlay(world.scene);
    connectionRef.current?.onLevelCleared((msg) => setLevelCleared(msg));
    const monsterLayer = new HordeMonsterLayer(world.scene);
    const bossZones = new BossZoneLayer(world.scene);
    const bossIntroDirector = new BossIntroDirector(world.scene, setBossIntro);
    // TPS camera wall-avoidance raycast target list (see updateFollowCamera's
    // `collidables` option) — map.root always covers the built-in/hardcoded
    // map case (its meshes are simply hidden, and hidden objects are skipped
    // by THREE.Raycaster, when a custom map is active); overlay's solid
    // entities are appended once loading finishes below.
    let cameraCollidables: THREE.Object3D[] = [map.root];
    const characters = new Map<string, ThreeCharacter>();
    // Shop power-ups: admin-tuned numbers for prediction + HUD, and cosmetic trails.
    void ensurePowerupDefsLoaded();
    const powerupTrails = new PowerupTrails(world.scene);
    const brLayer = mode === 'battleroyale' ? new BattleRoyaleLayer(world.scene) : null;
    const trailAnchor = new THREE.Vector3();
    // From the start: its light arriving with the first shot would rebuild every material.
    const shotFx = new ShotFx(world.scene);
    let shotFxAt = performance.now();
    const shotAim = new THREE.Raycaster();
    charactersRef.current = characters;
    const inputManager = new InputManager(hostElement, isMobile);
    inputManagerRef.current = inputManager;
    joystickRef.current = inputManager.joystick;
    // Shared by the per-frame predicted stepPlatformer call and the
    // throttled network-send input message so both always agree on which
    // custom move keys are held right now.
    const computeCustomMoveKeysHeld = (): string[] => {
      const defs = customDocRef.current?.customMoves;
      if (!defs || defs.length === 0) return [];
      const held: string[] = [];
      for (const m of defs) {
        if (inputManager.keyboard.isPressed(m.key)) held.push(m.id);
      }
      return held;
    };
    // Admin-configured global scheme (Map Editor → Controls) — fetched async
    // so match start never blocks on it; defaults apply until it resolves.
    let ctrlBound = false;
    const stopCtrlGuard = guardCtrlBinding(() => ctrlBound);
    getKeyBindings()
      .then((bindings) => {
        if (!disposed) {
          inputManager.setBindings(bindings);
          setKeyBindings(bindings);
          ctrlBound = Object.values(bindings).some((v) => canonicalBindKey(v) === 'control');
        }
      })
      .catch(() => {});
    const damageNumbers = new DamageNumberFx(hostElement);
    const screenFx = new ScreenFx(hostElement);
    const pendingImpactRef: {
      current: {
        at: number;
        kind: 'melee' | 'hitscan';
        range: number;
        hitConfirmed: boolean;
        bareHands?: boolean;
      } | null;
    } = { current: null };
    let predictedHitUntil = 0;
    const hitFxConnection = connectionRef.current;
    const killZoom = createKillZoom();
    let mvpStage: MvpStage | null = null;
    hitFxConnection?.onEmote((msg) => {
      if (!mvpStage) return;
      mvpStage.emote(msg.sessionId, msg.emote);
      playSound('emote_pop', { volume: 0.7 });
    });
    // The kill and its last hit arrive in either order; the burst goes where that hit landed.
    let lastHit = { at: -Infinity, x: 0, y: 0, z: 0 };
    let killWaiting = { at: -Infinity, combo: 0 };
    const killBurst = (combo: number) => {
      const [x, y, z] = toThree(lastHit.x, lastHit.y, lastHit.z);
      shotFx.killBurst(new THREE.Vector3(x, y, z), comboTier(combo)?.color ?? '#ffd23f', combo);
    };
    // Anime impacts. Your own hits come from the server's word on them; everyone else's from health dropping.
    const lines = (kind: ImpactKind, strength: number) => {
      if (matchSettingsRef.current.killEffects) setImpact((i) => ({ token: i.token + 1, kind, strength }));
    };
    const impacts = () => shotFx.anime;
    const healthSeen = new Map<string, number>();
    const mine = (at: THREE.Vector3) => {
      if (performance.now() - lastHit.at > 180) return false;
      const [x, y, z] = toThree(lastHit.x, lastHit.y, lastHit.z);
      return Math.hypot(at.x - x, at.z - z) < 1.6 && Math.abs(at.y - y) < 3;
    };
    /** Something wet bursts at a spot: the nearer to the camera, the more of it lands there. */
    const splashFrom = (kind: SplatKind, at: THREE.Vector3, amount: number, reach: number) => {
      const near = 1 - at.distanceTo(world.camera.position) / reach;
      if (near <= 0) return;
      const seen = at.clone().project(world.camera);
      if (seen.z > 1) return;
      screenFx.splat(kind, amount * near, THREE.MathUtils.clamp(seen.x, -1, 1));
    };
    monsterLayer.onRoar = (at) => splashFrom('acid', at, 1, 22);
    monsterLayer.onHurt = (at, lost, who) => {
      splashFrom('goo', at, Math.min(1, 0.15 + lost / 80), 7.5);
      who.freeze(lost >= 40 ? 80 : 35);
      if (!mine(at)) impacts().hurt(at, lost);
    };
    hitFxConnection?.onHitFx((msg) => {
      const me0 = hitFxConnection.sessionId;
      const me = me0 ? characters.get(me0) : undefined;
      const melee = (me0 ? playersRef.current.get(me0)?.weaponKind : undefined) === 'melee';
      const power = hitPower(msg.amount);
      const [hx, hy, hz] = toThree(msg.x, msg.y, msg.z);
      impacts().hit(new THREE.Vector3(hx, hy, hz), { damage: msg.amount, melee });
      if (melee) me?.freeze(50 + power * 50);
      shakeAmp = Math.max(shakeAmp, (melee ? 0.02 : 0.006) + power * 0.03);
      if (power >= 0.55 || (melee && power >= 0.35)) lines('heavy', 0.35 + power * 0.35);
      pendingImpactRef.current = null;
      const { hits } = comboTracker.hit(msg.amount);
      if (matchSettingsRef.current.killEffects) killZoom.hit(hits);
      if (hits >= 3) playSound('combo_hit', { voice: 'combo', volume: 0.55, pitch: 1 + Math.min(12, hits - 3) * 0.06 });
      damageNumbers.spawn(msg.x, msg.y, msg.z, msg.amount, msg.kind, hits);
      lastHit = { at: performance.now(), x: msg.x, y: msg.y, z: msg.z };
      const killJustNow = performance.now() - killWaiting.at < 250;
      if (killJustNow) {
        killWaiting.at = -Infinity;
        killBurst(killWaiting.combo);
      } else if (performance.now() > predictedHitUntil) {
        setHitMarker((h) => ({ token: h.token + 1, kind: msg.kind }));
      }
    });
    const ctfLayer = new CtfFlagLayer(world.scene);
    hitFxConnection?.onCtf(
      (msg) => {
        setCtf(msg);
        ctfLayer.update(msg);
      },
      (msg) => setCtfEvent((prev) => ({ ...msg, token: (prev?.token ?? 0) + 1 }))
    );
    let zoneMsgTimer = 0;
    hitFxConnection?.onZoneMessage((text) => {
      setZoneMsg(text);
      window.clearTimeout(zoneMsgTimer);
      zoneMsgTimer = window.setTimeout(() => setZoneMsg(null), 3500);
    });
    hitFxConnection?.onBossFx(
      (msg) => bossZones.add(msg),
      () => screenFx.splat('acid', 1)
    );
    hitFxConnection?.onHill((msg) => {
      setHill(msg);
      for (const p of msg.points) {
        overlay.tintZone(p.id, p.owner === 'team_a' ? 0x38bdf8 : p.owner === 'team_b' ? 0xfb7185 : 0xfacc15);
      }
    });
    hitFxConnection?.onKillFeed((msg) => {
      const me = hitFxConnection.sessionId;
      if (msg.killerId && msg.killerId === me && msg.victimId !== me) {
        const { snap, sounds } = comboTracker.kill(msg.victim);
        sounds.forEach((s) => playSound(s));
        setHitMarker((h) => ({ token: h.token + 1, kind: 'kill' }));
        if (matchSettingsRef.current.killEffects) killZoom.kick(snap.combo);
        lines('kill', Math.min(1, 0.6 + snap.combo * 0.1));
        if (performance.now() - lastHit.at < 250) killBurst(snap.combo);
        else killWaiting = { at: performance.now(), combo: snap.combo };
      } else {
        if (msg.killerId) comboTracker.otherKill();
        if (msg.victimId === me) comboTracker.died();
      }
      setKillFeedEvent((prev) => ({ ...msg, token: (prev?.token ?? 0) + 1 }));
    });
    preloadSoundboard();
    playIngameMusic();
    let envHandle: ReturnType<typeof applyAuthoredEnvironment> | null = null;
    let envFloor: THREE.Mesh | null = null;

    if (playDoc) {
      customDocRef.current = playDoc;
      setSlideCooldownMs(ensureCombatSettings(playDoc).slideCooldownMs);
      const mapHud = sanitizeHudSettings(playDoc.hudSettings);
      setCustomHud(mapHud.enabled ? mapHud : null);
      map.clearHardcodedDecor();
      const env = ensureEnvironment(playDoc);
      envFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(200, 200),
        new THREE.MeshStandardMaterial({ color: env.floorColor || '#1a2740', roughness: 1 })
      );
      envFloor.rotation.x = -Math.PI / 2;
      envFloor.position.y = -0.02;
      world.scene.add(envFloor);
      envHandle = applyAuthoredEnvironment(world.scene, env, {
        lights: { ambient: world.ambient, sun: world.sun, hemi: world.hemi },
        floorMesh: envFloor,
        sound: true,
        sunHome: SUN_HOME,
        // Same cap as editor Play Test (map-play-preview.tsx) so the live
        // level reads identically instead of drowning in thicker fog.
        maxFogDensity: env.floor === 'void' ? undefined : 0.014,
      });
      // Match editor cavern default lights a bit warmer when map uses authored env.
      world.ambient.color.set(0xffffff);
      // Same light rig as Play Test (map-play-preview.tsx): sun angle, shadow bias and hemisphere
      // ground colour, so a map looks identical live and in the editor test.
      world.sun.shadow.bias = -0.0009;
      world.sun.shadow.normalBias = 0.045;
      world.hemi.color.set(0x88aacc);
      if (!env.horizonColor) world.hemi.groundColor.set(0x1a2740);
      void overlay
        .load(playDoc)
        .then(() => {
          if (disposed) return;
          cameraCollidables = speedUpRays([map.root, ...overlay.getCollidableRoots()]);
        })
        .catch((err: unknown) => {
          if (disposed) return;
          cameraCollidables = speedUpRays([map.root, ...overlay.getCollidableRoots()]);
          console.error('[KilrunEngine] custom map overlay failed to load', err);
          setCustomMapLoadError(
            err instanceof Error
              ? err.message
              : 'An unexpected error occurred while loading custom map visuals.'
          );
        });
      {
        const localDeathrunId = getActivePlayMapIdForMode('deathrun');
        const localDeathrun = localDeathrunId ? loadMapPlayable(localDeathrunId) : null;
        deathrunTpsRef.current =
          deathrunTpsRef.current ??
          (simMode === 'deathrun' ? playDoc.tpsView : null) ??
          localDeathrun?.tpsView ??
          null;
        // Prefer freshest Deathrun / mode map values when available
        if (simMode === 'deathrun' && playDoc.tpsView) {
          deathrunTpsRef.current = playDoc.tpsView;
        } else if (!deathrunTpsRef.current && localDeathrun?.tpsView) {
          deathrunTpsRef.current = localDeathrun.tpsView;
        }
        const applied = resolvePlatformTpsView({
          modeMapOverride: playDoc.tpsView ?? null,
          deathrunMapOverride: deathrunTpsRef.current,
        });
        tpsRef.current = applied;
        setTpsHud(applied);
      }
    }

    let cameraYaw = 0;
    const teamSpawns = simMode === 'competitive' && playDoc ? Object.values(mapDocTeamSpawns(playDoc)).flat() : [];
    let lastServerSpot: { x: number; y: number } | null = null;
    let cameraPitch = tpsRef.current.camera.defaultPitch;
    let sendAccumulatorMs = 0;
    let shootHeld = false;
    let wasShootEdge = false;
    let lastLocalShotAt = 0;
    let handsChargeStart = 0;
    const inspectCam = new InspectCamera();
    let inspectingLocal = false;
    /** First F of a possible double tap; the look-over starts if no second one follows. */
    let inspectPendingAt = 0;
    /** Flourish (F F) end time: runs on its own and never touches the camera or movement. */
    let flourishLocalUntil = 0;
    const FLOURISH_TAP_MS = 280;
    let heavyPunchNext = false;
    let meleeUntil = 0;
    let interactPulse = false;
    /** Visual-only recoil (does not corrupt aimPitch sent to server). */
    let recoilPitch = 0;
    let accWasGrounded = true;
    let accLandedAt = 0;
    const recoilTracker = new RecoilTracker();
    let shakeAmp = 0;
    let survivorsHidden = false;
    let airFallSpeed = 0;
    /** The camera sinks briefly on a hard landing. */
    let landDip = 0;
    let scopeLevel = 0;
    let scopeFor = '';
    let aimWasDown = false;
    const cameraLean = createCameraLean();
    let wasGroundedForShake = false;
    let lastHealthForShake: number | null = null;
    let wasAliveForDeathSound = true;
    const movementSounds = new MovementSounds();
    const remoteSfxPrev = new Map<string, RemoteSfxPrev>();
    const monsterSfxPrev = new Map<string, MonsterSfxPrev>();
    let liveButtons = playDoc ? mapDocToSimButtons(playDoc) : [];
    let liveActions = playDoc ? mapDocToSimActions(playDoc) : [];
    let spots = playDoc ? interactSpots(playDoc) : [];
    let nextSpotCheck = 0;
    let insideButtonIds = new Set<string>();
    let lastCheckpointId = '';
    let wasFinishedForSound = false;
    let lastTeleportAt: { x: number; y: number; z: number } | null = null;
    let lastInputAt = Date.now();
    let afkStage = 0;
    const impactRay = new THREE.Raycaster();
    const impactNdc = new THREE.Vector2(0, 0);
    /** Sprint/slide screen FX intensity, eased toward 0/1 each frame. */
    let sprintFx = 0;
    const sprintParticles = new SprintParticles(world.camera);
    const comicCast = (at: THREE.Vector3, color: string, word: string) => impacts().power(at, color, word);
    const powerFx = new PowerFx(world.scene, { onCast: comicCast });
    const powerupFx = new PowerupFx(world.scene, comicCast);
    let chillIn = 0;
    const reactiveFx = new ReactiveClientFx(
      world.scene,
      (id) => overlay.getRoot(id),
      (id) => {
        const ent = customDocRef.current?.entities.find((e) => e.id === id);
        return ent?.reactive?.enabled ? ensureReactive(ent) : null;
      },
      (key) => playSound(key, { volume: 0.8 })
    );
    hitFxConnection?.onReactive((msg) => reactiveFx.handle(msg as ReactiveNetEvent));
    const powerFxListener = new THREE.Vector3();
    const dipTarget = new THREE.Vector3();
    const targetPos = new THREE.Vector3(WORLD_HEIGHT / 2, 1, SPAWN_X);
    const overlayPlayerPos = new THREE.Vector3();
    // Smoothed local player position for the camera — follows the interpolated
    // mesh, NOT the raw (20 Hz) server snapshot, so the world doesn't stutter.
    const smoothCamTarget = new THREE.Vector3(WORLD_HEIGHT / 2, 1, SPAWN_X);
    let hasSmoothCamTarget = false;
    // Reused every frame instead of allocating a fresh object each time —
    // both are read synchronously by their consumers and never retained.
    const renderPlayerScratch = {} as NetPlayerState;
    const aimCamScratch = {} as FollowCameraOpts;

    // --- Local-player client-side prediction (movement only) ---
    // Mirrors the map editor's fully-local `stepPlatformer` sim so the local
    // player's own movement feels instant instead of waiting on the 30Hz
    // server round-trip. Remote players are entirely unaffected — they keep
    // using ThreeCharacter's existing server-snapshot smoothing path.
    let predictedPads: SimPad[] = [];
    let predictedBounds: SimWorldBounds = { minX: -200, maxX: 200, minY: -200, maxY: 200 };
    let predictedPhysOpts: SimPhysicsOpts = {};
    const buildPrediction = (doc: MapDocument | null) => {
      try {
        if (doc) {
          // Match map-play-preview.tsx's pad shape: stamp id/home* so moving
          // platforms have a stable identity for stepPlatformer's carry logic
          // (`supportPadId`) and a fixed origin for the motion wave.
          predictedPads = mapDocToSimPlatforms(doc).map((p, i) => ({
            ...p,
            id: p.entityId || `pad_${i}`,
            homeX: p.x,
            homeY: p.y,
            homeZ: p.z,
            fxHidden: !!(p.fx?.enabled && p.fx.mode === 'appear'),
          }));
          const finishes = mapDocToSimFinishes(doc);
          predictedBounds = mapDocToWorldBounds(doc, predictedPads, finishes);
          const cs = ensureCombatSettings(doc);
          predictedPhysOpts = {
            gravity: cs.gravity,
            jumpVelocity: cs.jumpVelocity,
            doubleJumpVelocity: cs.doubleJumpVelocity,
            doubleJumpEnabled: cs.doubleJumpEnabled,
            jumpCutMult: cs.jumpCutMult,
            coyoteMs: cs.coyoteMs,
            jumpBufferMs: cs.jumpBufferMs,
            walkSpeed: cs.walkSpeed,
            sprintMult: cs.sprintMult,
            crouchMult: cs.crouchMult,
            maxFallSpeed: cs.maxFallSpeed,
            apexGravMult: cs.apexGravMult,
            slideEnabled: cs.slideEnabled,
            slideMult: cs.slideMult,
            slideDurationMs: cs.slideDurationMs,
            slideCooldownMs: cs.slideCooldownMs,
            wallJumpEnabled: resolveWallJumpEnabled(cs),
            wallJumpHorizVel: cs.wallJumpHorizVel,
            wallJumpVertVel: cs.wallJumpVertVel,
            wallSlideGravMult: cs.wallSlideGravMult,
            // Without this, stepPlatformer's whole custom-move block is a no-op
            // client-side (it's gated on physOpts.customMoves.length) — Play
            // Test previews Custom Moves smoothly since it always passes this,
            // but live only applied them after server reconciliation, so any
            // map using Custom Moves stuttered/rubber-banded for the local
            // player despite looking fine in the exact tool meant to preview it.
            customMoves: doc.customMoves,
          };
        }
      } catch (err) {
        console.warn('[kilrun-engine] prediction pad/bounds setup failed — falling back to server-only movement', err);
        predictedPads = [];
      }
    };
    buildPrediction(playDoc);
    let predictedBody: SimBody | null = null;
    const predictedScratch: SimScratch = createSimScratch();
    let predictionFailed = false;

    let shownPlace = '';
    let shownKey = '';
    swapPlaceRef.current = (key: string) => {
      if (key === shownKey) return;
      shownKey = key;
      const { id, dark } = parsePlaceKey(key);
      const asked: Promise<{ ok?: boolean; document?: MapDocument }> = joinOptions.local
        ? import('./net/offline-site').then((site) => site.offlineHordePlace(id))
        : fetch(publicSiteUrl(`/api/game/horde-place?place=${encodeURIComponent(id)}`)).then((res) => res.json());
      void asked
        .then((data: { ok?: boolean; document?: MapDocument }) => {
          if (disposed || shownKey !== key || !data.ok || !data.document) return;
          const doc = data.document;
          const env = ensureEnvironment(doc);
          // A place's last level is fought by its own lamps.
          const lit = dark
            ? { ...env, ambientIntensity: (env.ambientIntensity ?? 0.8) * 0.4, sunIntensity: (env.sunIntensity ?? 1) * 0.25, fogDensity: (env.fogDensity ?? 0.01) * 1.8 }
            : env;
          customDocRef.current = doc;
          envHandle?.dispose();
          envHandle = applyAuthoredEnvironment(world.scene, lit, {
            lights: { ambient: world.ambient, sun: world.sun, hemi: world.hemi },
            floorMesh: envFloor ?? undefined,
            sound: true,
            sunHome: SUN_HOME,
            maxFogDensity: lit.floor === 'void' ? undefined : 0.014,
          });
          if (shownPlace === id) return;
          shownPlace = id;
          map.clearHardcodedDecor();
          liveButtons = mapDocToSimButtons(doc);
          liveActions = mapDocToSimActions(doc);
          spots = interactSpots(doc);
          buildPrediction(doc);
          predictedBody = null;
          return overlay.load(doc).then(() => {
            if (!disposed) cameraCollidables = speedUpRays([map.root, ...overlay.getCollidableRoots()]);
          });
        })
        .catch((err: unknown) => {
          shownKey = '';
          console.error('[KilrunEngine] could not load the Horde place', err);
        });
    };

    const spawnCharacter = (sessionId: string, username: string) => {
      if (characters.has(sessionId)) return;
      const avatarEntity = customDocRef.current?.entities.find((e) => e.kind === 'player');
      // Keep map avatar model/anims, but never apply unpaid editor skins in live matches.
      const avatarForPlay = avatarEntity
        ? { ...avatarEntity, playerSkins: undefined }
        : undefined;
      const isLocal = sessionId === connectionRef.current?.sessionId;
      const netPlayer = playersRef.current.get(sessionId);
      const remoteSkins = !isLocal
        ? parseEquippedSkinsJson(netPlayer?.equippedSkinsJson)
        : null;
      const view = new ThreeCharacter(username, isLocal, {
        avatarEntity: avatarForPlay,
        // Local: purchased/equipped. Remotes: synced loadout from join.
        equippedSkins: isLocal ? equippedSkinsRef.current : remoteSkins,
        customMoves: customDocRef.current?.customMoves,
        weaponGrips: customDocRef.current?.weaponGrips,
      });
      if (typeof netPlayer?.bodyColorIndex === 'number') {
        view.setBodyColor(netPlayer.bodyColorIndex);
      }
      characters.set(sessionId, view);
      world.scene.add(view.root);
    };

    rendererCallbacksRef.current = {
      onPlayerAdd: (player, sessionId) => spawnCharacter(sessionId, player.username),
      onPlayerRemove: (sessionId) => {
        characters.get(sessionId)?.destroy();
        characters.delete(sessionId);
        powerupTrails.remove(sessionId);
      },
      onObstacleAdd: (obstacle) => {
        // Custom map overlay owns visuals; net obstacles are sim-only (avoids
        // prototype saws/lasers drawing on top of the Active map). Horde
        // enemies are drawn by their own layer on every map.
        if (hasCustomMap) return;
        void map.upsertObstacle(obstacle);
      },
      onObstacleChange: (obstacle) => {
        if (hasCustomMap) return;
        void map.upsertObstacle(obstacle);
      },
      onObstacleRemove: (id) => {
        if (hasCustomMap) return;
        map.removeObstacle(id);
      },
      onPlatformAdd: (platform, index) => {
        if (hasCustomMap) return;
        void map.upsertPlatform(index, platform);
      },
      onPlatformChange: (platform, index) => {
        if (hasCustomMap) return;
        void map.upsertPlatform(index, platform);
      },
      onPlatformRemove: (index) => {
        if (hasCustomMap) return;
        map.removePlatform(index);
      },
    };

    playersRef.current.forEach((p, id) => spawnCharacter(id, p.username));
    if (!hasCustomMap) {
      platformsRef.current.forEach((p, i) => void map.upsertPlatform(i, p as NetPlatformState));
      obstaclesRef.current.forEach((o) => void map.upsertObstacle(o as NetObstacleState));
    }

    const syncTimer = window.setInterval(() => {
      if (!hasCustomMap) {
        map.prunePlatforms(platformsRef.current.keys());
        map.pruneObstacles(obstaclesRef.current.keys());
        platformsRef.current.forEach((p, i) => void map.upsertPlatform(i, p));
        obstaclesRef.current.forEach((o) => void map.upsertObstacle(o));
      }
      // playersRef.current is already a Map — no need to copy its keys into
      // a throwaway Set just to check membership.
      characters.forEach((view, id) => {
        if (!playersRef.current.has(id)) {
          view.destroy();
          characters.delete(id);
        }
      });
      playersRef.current.forEach((p, id) => spawnCharacter(id, p.username));
      setAssetsReady(true);
    }, 400);

    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(world.clock.getDelta(), 0.05);
      const dtMs = dt * 1000;
      const frozen = pausedRef.current;
      // The match is over: the show has the screen to itself.
      if (mvpRowsRef.current && !mvpStage) {
        screenFx.clear();
        mvpStage = new MvpStage(world.renderer, mvpRowsRef.current, characters, playersRef.current, world.scene);
      } else if (!mvpRowsRef.current && mvpStage) {
        mvpStage.dispose();
        mvpStage = null;
      }
      if (mvpStage) {
        inputManager.consumeMouseLookDeltaX();
        inputManager.consumeMouseLookDeltaY();
        mvpStage.update(dt);
        mvpStage.render(hostElement.clientWidth / Math.max(1, hostElement.clientHeight));
        return;
      }

      if (!frozen) {
        const tps = tpsRef.current;
        const scoped = playersRef.current.get(connectionRef.current?.sessionId ?? '');
        const zoomed = scopeLevels(scoped?.weaponFireMode, scoped?.weaponAdsZoomFov)[scopeLevel - 1];
        const lookSens =
          mouseSensRadians(tps) * matchSettingsRef.current.mouseSensMult * (zoomed ? zoomed / 75 : 1);
        // Mouse / stick always orbit camera (GTA free look + aim look)
        cameraYaw += inputManager.getCameraTurnIntent() * CAMERA_YAW_KEY_SPEED * dt;
        cameraYaw -= inputManager.consumeMouseLookDeltaX() * lookSens;
        cameraPitch -= inputManager.consumeMouseLookDeltaY() * lookSens;
        if (isMobile) {
          const aim = inputManager.joystick.getAimVector();
          if (aim.x || aim.y) {
            cameraYaw -= aim.x * CAMERA_YAW_STICK_SENS * dt;
            cameraPitch -= aim.y * 0.95 * dt;
          }
        }
        // RMB (or mobile look-stick) = aim focus — drives crosshair + body lock
        const aimDown = inputManager.isAimHeld();
        const aimPressed = aimDown && !aimWasDown;
        aimWasDown = aimDown;
        // Snipers step through their zooms on each right click.
        const sid = connectionRef.current?.sessionId;
        const held = sid ? playersRef.current.get(sid) : undefined;
        const fovs = scopeLevels(held?.weaponFireMode, held?.weaponAdsZoomFov);
        if (scopeFor !== (held?.weaponId ?? '')) {
          scopeFor = held?.weaponId ?? '';
          scopeLevel = 0;
        }
        const levelBefore = scopeLevel;
        if (!fovs.length || !held?.isAlive || Date.now() < (held.reloadEndsAt ?? 0)) scopeLevel = 0;
        else if (aimPressed) scopeLevel = (scopeLevel + 1) % (fovs.length + 1);
        if (scopeLevel !== levelBefore) {
          if (scopeLevel) playSound('weapon_zoom');
          setScope(scopeLevel);
        }
        const nowAim = fovs.length ? scopeLevel > 0 : aimDown;
        if (nowAim !== aimingRef.current) {
          if (nowAim && !fovs.length) playSound('weapon_zoom');
          aimingRef.current = nowAim;
          setAiming(nowAim);
        }
      } else {
        // Drain deltas so resume doesn't snap
        inputManager.consumeMouseLookDeltaX();
        inputManager.consumeMouseLookDeltaY();
      }
      {
        const tps = tpsRef.current;
        cameraPitch = THREE.MathUtils.clamp(
          cameraPitch,
          tps.camera.pitchMin,
          tps.camera.pitchMax
        );
      }

      const localSessionId = connectionRef.current?.sessionId;
      localSessionRef.current = localSessionId ?? null;
      const localState = localSessionId ? playersRef.current.get(localSessionId) : undefined;

      const stick = inputManager.getMoveVector();
      const wishFwd = -stick.y;
      const wishStrafe = stick.x;
      const scopes = scopeLevels(localState?.weaponFireMode, localState?.weaponAdsZoomFov);
      // Bare hands: aim winds up a heavy punch instead of zooming.
      const handsOnly = localState?.weaponId === HANDS_ID && localState.weaponKind === 'melee';
      const aimHeld = !frozen && !handsOnly && (scopes.length ? scopeLevel > 0 : inputManager.isAimHeld());
      {
        // Weapon inspect (F): the camera comes in close while the take plays;
        // any input, or the take ending, brings it back.
        const nowI = performance.now();
        const viewI = localSessionId ? characters.get(localSessionId) : undefined;
        const inspectPulse = inputManager.consumeInspectPulse();
        const acting =
          Math.abs(wishFwd) + Math.abs(wishStrafe) > 0.05 ||
          inputManager.isJumpPressed() ||
          inputManager.isShootPressed() ||
          inputManager.isCrouchPressed() ||
          inputManager.isReloadPressed() ||
          aimHeld;
        if (inspectingLocal && (frozen || acting || !viewI || !viewI.isInspecting() || !inspectCam.isActive(nowI))) {
          inspectingLocal = false;
          inspectCam.cancel();
          viewI?.cancelInspect();
        }
        viewI?.setFlourishHeld(!frozen && inputManager.isInspectHeld());
        // A held knife spin has no set length.
        if (flourishLocalUntil && viewI?.isFlourishing()) flourishLocalUntil = Math.max(flourishLocalUntil, nowI + 100);
        if (flourishLocalUntil && (frozen || !viewI || nowI >= flourishLocalUntil || !viewI.isFlourishing())) {
          flourishLocalUntil = 0;
        }
        if (inspectPulse && !frozen && viewI) {
          if (inspectingLocal) {
            // F again while looking the weapon over puts it away.
            inspectingLocal = false;
            inspectCam.cancel();
            viewI.cancelInspect();
            inspectPendingAt = 0;
          } else if (inspectPendingAt && nowI - inspectPendingAt <= FLOURISH_TAP_MS) {
            // F F: spin it now. No camera move, and running, jumping and crouching carry on.
            inspectPendingAt = 0;
            const ms = viewI.triggerFlourish();
            if (ms > 0) flourishLocalUntil = nowI + ms;
          } else {
            inspectPendingAt = nowI;
          }
        }
        if (inspectPendingAt && nowI - inspectPendingAt > FLOURISH_TAP_MS) {
          // One F: the full look-over (standing still, on the ground).
          inspectPendingAt = 0;
          if (!frozen && !acting && viewI && (predictedBody?.isGrounded ?? true) && !flourishLocalUntil) {
            const ms = viewI.triggerInspect();
            if (ms > 0) {
              inspectCam.start(ms, nowI);
              inspectingLocal = true;
            }
          }
        }
      }
      {
        const nowMs = performance.now();
        const localView = localSessionId ? characters.get(localSessionId) : undefined;
        let charge = 0;
        if (handsOnly && !frozen && inputManager.isAimHeld()) {
          handsChargeStart ||= nowMs;
          charge = Math.min(1, (nowMs - handsChargeStart) / 450);
        } else if (handsChargeStart) {
          if (handsOnly && !frozen && nowMs - handsChargeStart >= HANDS_CHARGE_MS) {
            heavyPunchNext = true;
            lastLocalShotAt = nowMs;
            meleeUntil = nowMs + 500;
            localView?.triggerAttack('heavy');
            playWeaponFireSfx(HANDS_ID, 'melee', { heavy: true });
          }
          handsChargeStart = 0;
        }
        localView?.setCharge(charge);
        if (chargeRef.current) {
          chargeRef.current.style.opacity = charge > 0 ? '1' : '0';
          (chargeRef.current.firstChild as HTMLElement).style.width = `${charge * 100}%`;
        }
      }
      if (
        !frozen &&
        (Math.abs(wishFwd) + Math.abs(wishStrafe) > 0.05 ||
          inputManager.isJumpPressed() ||
          inputManager.isShootPressed() ||
          inputManager.isAttackPressed() ||
          !inputManager.getGait().walk ||
          inputManager.isCrouchPressed() ||
          aimHeld)
      ) {
        lastInputAt = Date.now();
        afkStage = 0;
      }
      if (!frozen && roomPhaseRef.current === 'playing') {
        const idleMs = Date.now() - lastInputAt;
        if (idleMs >= AFK_TIMEOUT_MS && afkStage < 2) {
          playSound('afk_timeout');
          afkStage = 2;
        } else if (idleMs >= AFK_WARNING_MS && afkStage < 1) {
          playSound('afk_warning');
          afkStage = 1;
        }
      }

      // --- Advance local-player prediction this frame (render-rate, not 30Hz) ---
      if (localState) {
        if (!predictedBody) {
          // First snapshot for the local player — seed prediction from server
          // state rather than starting at the origin.
          predictedBody = {
            x: localState.x,
            y: localState.y,
            z: localState.z ?? 0,
            vz: localState.vz ?? 0,
            isGrounded: localState.isGrounded,
            energy: localState.energy ?? 100,
          };
          predictionFailed = false;
        } else {
          try {
            if (predictedPads.length > 0 && !frozen) {
              // Animate predicted pads on the server's clock before stepping,
              // then carry the body like the server's applyPlatformCarry does.
              // Without this the local player predicts against a frozen pad and
              // rubber-bands every time the server moves them underneath.
              const motionClock = motionClockRef.current;
              const motionElapsedMs =
                motionClock.baseMs + (performance.now() - motionClock.receivedAt);
              const padDeltas = advanceMovingPads(predictedPads, motionElapsedMs);
              if (padDeltas.length) {
                invalidatePadSpatialCache();
                applyPadCarry(predictedBody, predictedScratch.supportPadId, padDeltas);
              }
              const hiddenByEntity = new Map<string, boolean>();
              for (const p of platformsRef.current.values()) {
                if (p.entityId && p.fxControlled) hiddenByEntity.set(p.entityId, !!p.fxHidden);
              }
              if (hiddenByEntity.size) {
                for (const pad of predictedPads) {
                  if (pad.entityId && hiddenByEntity.has(pad.entityId)) {
                    pad.fxHidden = hiddenByEntity.get(pad.entityId);
                  }
                }
              }
              // Shoved reaction-material props: follow the server so we stand on / bump into the same thing.
              const shoved = connectionRef.current?.getReactiveProps();
              if (shoved?.length) {
                let moved = false;
                for (const prop of shoved) {
                  for (const pad of predictedPads) {
                    if (pad.entityId !== prop.id) continue;
                    const nx = (pad.homeX ?? pad.x) + prop.offX;
                    const ny = (pad.homeY ?? pad.y) + prop.offY;
                    if (pad.x !== nx || pad.y !== ny) {
                      pad.x = nx;
                      pad.y = ny;
                      moved = true;
                    }
                  }
                }
                if (moved) invalidatePadSpatialCache();
              }
              const cos = Math.cos(cameraYaw);
              const sin = Math.sin(cameraYaw);
              const moveX = wishFwd * cos + wishStrafe * sin;
              const moveY = wishFwd * sin - wishStrafe * cos;
              const prevJumpCount = predictedScratch.jumpCount;
              const prevWallLock = predictedScratch.wallJumpLockoutMs;
              const prevExhausted = predictedScratch.exhausted;
              stepPlatformer(
                predictedBody,
                {
                  moveX,
                  moveY,
                  jumpPressed: inputManager.isJumpPressed(),
                  ...inputManager.getGait(),
                  crouch: inputManager.isCrouchPressed(),
                  meleeActive: performance.now() < meleeUntil,
                  flipPressed: inputManager.isFlipPressed(),
                  slidePressed: inputManager.isSlidePressed(),
                  cameraYaw,
                  facingYaw: characters.get(localSessionId ?? '')?.facingYaw,
                  customMoveKeysHeld: computeCustomMoveKeysHeld(),
                },
                dt,
                predictedPads,
                predictedScratch,
                predictedBounds,
                // Shop power-up buffs (speed, jump, gravity...) from the server's synced
                // timers, through the same shared maths the server runs.
                applyPowerupPhys(
                  weighted(
                    // The server moves the trapper at 92% of the map's walk speed.
                    localState?.role === 'trapper' && predictedPhysOpts.walkSpeed
                      ? { ...predictedPhysOpts, walkSpeed: predictedPhysOpts.walkSpeed * 0.92 }
                      : predictedPhysOpts,
                    ensureCombatSettings(customDocRef.current ?? ({} as MapDocument)).weaponWeight,
                    localState?.weaponId,
                    localState?.weaponKind,
                    aimHeld
                  ),
                  netPowerupMods(localState?.customMoves, Date.now())
                )
              );
              if (predictedScratch.wallJumpLockoutMs > 0 && prevWallLock <= 0) {
                playMoveSfx('wall_jump');
              } else if (predictedScratch.jumpCount === 2 && prevJumpCount < 2) {
                playSound('double_jump');
              }
              if (predictedScratch.exhausted && !prevExhausted) playSound('energy_exhausted');
            }
            // Reconcile toward the latest authoritative snapshot — soft pull
            // for small errors, hard snap only for large desyncs (teleport/
            // respawn). Never fight the server; never diverge permanently.
            reconcilePredictedBody(predictedBody, {
              x: localState.x,
              y: localState.y,
              z: localState.z ?? 0,
              vz: localState.vz,
              isGrounded: localState.isGrounded,
            });
            predictionFailed = false;
          } catch (err) {
            if (!predictionFailed) {
              console.warn('[kilrun-engine] local prediction step failed — falling back to server snapshot', err);
            }
            predictionFailed = true;
            // Fall back to the server snapshot outright so a bad pad/physics
            // state can't strand or teleport the player.
            predictedBody.x = localState.x;
            predictedBody.y = localState.y;
            predictedBody.z = localState.z ?? 0;
            predictedBody.vz = localState.vz ?? 0;
            predictedBody.isGrounded = localState.isGrounded;
          }
        }
      } else {
        predictedBody = null;
      }

      // Sprint/slide screen FX — eases in while actually moving fast with
      // sprint held (or sliding), eases back out otherwise.
      {
        const horizSpeed = Math.hypot(predictedScratch.velX, predictedScratch.velY);
        const sprinting =
          !frozen &&
          inputManager.getGait().sprint &&
          (predictedBody?.isGrounded ?? true) &&
          horizSpeed > 4.5;
        const sliding = predictedScratch.slideMs > 0;
        movementSounds.tick({
          moving: !frozen && (wishFwd !== 0 || wishStrafe !== 0) && localState?.isAlive !== false,
          grounded: predictedBody?.isGrounded ?? localState?.isGrounded ?? true,
          sprinting,
          walking: inputManager.getGait().walk || predictedScratch.exhausted,
          sliding,
          flipping: predictedScratch.flipMs > 0,
          crouching: !frozen && inputManager.isCrouchPressed(),
          vz: predictedBody?.vz ?? localState?.vz ?? 0,
          surface: supportPadKind(predictedPads, predictedScratch.supportPadId),
        });
        sprintFx = stepSpeedFx(sprintFx, sprinting, sliding, horizSpeed, dt);
        sprintParticles.update(dt, sprintFx);
        if (sprintFxRef.current) {
          sprintFxRef.current.style.opacity = String(sprintFx);
        }
      }

      powerFx.update(dt);
      powerupFx.update(dt);
      chillIn -= dt;
      if (chillIn <= 0) {
        chillIn = 0.12;
        for (const at of monsterLayer.slowedAt()) powerupFx.chill(at);
        characters.forEach((view, id) => {
          if ((playersRef.current.get(id)?.ability?.slowUntil ?? 0) > Date.now()) powerupFx.chill(view.root.position);
        });
      }
      const reactiveProps = connectionRef.current?.getReactiveProps();
      if (reactiveProps) reactiveFx.sync(reactiveProps);
      reactiveFx.update(dt, world.camera);
      shakeAmp = Math.max(shakeAmp, powerFx.consumeShake(), powerupFx.consumeShake(), reactiveFx.consumeShake(), bossZones.consumeShake());
      damageNumbers.update(dt, world.camera, hostElement.clientWidth, hostElement.clientHeight);
      screenFx.strength = matchSettingsRef.current.screenSplatter;
      screenFx.update(dt, mvpStage ? undefined : envHandle?.lens(world.camera, cameraCollidables, dt));
      if (pendingImpactRef.current && performance.now() >= pendingImpactRef.current.at) {
        const pending = pendingImpactRef.current;
        pendingImpactRef.current = null;
        const exclude: THREE.Object3D[] = [];
        characters.forEach((c) => exclude.push(c.root));
        let metalHit = false;
        if (pending.kind === 'hitscan') {
          impactRay.setFromCamera(impactNdc, world.camera);
          impactRay.far = Math.max(1.2, pending.range);
          const hits = impactRay.intersectObjects(cameraCollidables, true);
          for (const h of hits) {
            if (h.distance < 0.4) continue;
            let skip = false;
            let obj: THREE.Object3D | null = h.object;
            while (obj) {
              if (exclude.includes(obj)) {
                skip = true;
                break;
              }
              obj = obj.parent;
            }
            if (!skip) {
              metalHit = true;
              break;
            }
          }
        }
        const cue = pendingImpactCue({
          fireKind: pending.kind,
          hitConfirmed: pending.hitConfirmed,
          metalHit,
          bareHands: pending.bareHands,
        });
        if (cue) playSound(cue);
      }

      const swayCombat = ensureCombatSettings(
        customDocRef.current ?? ({ combatSettings: {} } as MapDocument)
      );
      const weaponSway = {
        enabled: swayCombat.swayEnabled,
        amplitudeDeg: swayCombat.swayAmplitudeDeg,
        speedHz: swayCombat.swaySpeedHz,
        moveMult: swayCombat.swayMoveMult,
      };
      // Camera shake on landing / taking damage (shakeOnFire already fires
      // from the shoot-handling block below) — local player only.
      if (localSessionId && localState) {
        const groundedNow = predictedBody?.isGrounded ?? localState.isGrounded;
        const vzNow = predictedBody?.vz ?? 0;
        if (!groundedNow) airFallSpeed = Math.max(0, -vzNow);
        else if (!wasGroundedForShake) {
          const hit = landingImpact(airFallSpeed);
          if (hit > 0) {
            shakeAmp = Math.max(shakeAmp, (swayCombat.shakeOnLand ?? 0) * hit);
            landDip = Math.min(0.45, 0.14 * hit);
            const body = characters.get(localSessionId);
            if (body) {
              const feet = body.root.position.clone();
              // The model is still drawn mid-air; the ring belongs on the floor.
              const lift = tpsRef.current.player.offsetY;
              if (predictedBody) feet.y = predictedBody.z + (Number.isFinite(lift) ? lift : 0);
              shotFx.dust(feet, hit);
            }
          }
          airFallSpeed = 0;
        }
        wasGroundedForShake = groundedNow;

        if (lastHealthForShake !== null && localState.health < lastHealthForShake) {
          shakeAmp = Math.max(shakeAmp, swayCombat.shakeOnHit ?? 0);
          const hurtAt = predictedBody
            ? { x: predictedBody.x, y: predictedBody.y, z: predictedBody.z }
            : { x: localState.x, y: localState.y, z: localState.z ?? 0 };
          if (isVoidFall(hurtAt.z)) {
            playSound('void_fall');
          } else {
            const trap = overlappingHazard(hurtAt, obstaclesRef.current.values());
            if (trap) playTrapHitSfx(trap);
            else playSound('hit_taken');
          }
        } else if (
          lastHealthForShake !== null &&
          localState.health > lastHealthForShake &&
          lastHealthForShake > 0 &&
          localState.isAlive
        ) {
          playSound('pickup_health');
        }
        lastHealthForShake = localState.health;

        if (teamSpawns.length) {
          const turn = facingOnSpawn(lastServerSpot, localState, teamSpawns);
          if (turn !== null) {
            cameraYaw = turn;
            cameraPitch = tpsRef.current.camera.defaultPitch;
          }
          lastServerSpot = { x: localState.x, y: localState.y };
        }

        const justRespawned = !wasAliveForDeathSound && localState.isAlive;
        if (wasAliveForDeathSound && !localState.isAlive) {
          const zNow = predictedBody?.z ?? localState.z ?? 0;
          if (!isVoidFall(zNow)) playSound('player_death');
        } else if (justRespawned) {
          playSound('respawn');
        }
        wasAliveForDeathSound = localState.isAlive;

        const here = predictedBody
          ? { x: predictedBody.x, y: predictedBody.y, z: predictedBody.z }
          : { x: localState.x, y: localState.y, z: localState.z ?? 0 };
        const cpId = overlappingPadOfKind(here, predictedPads, 'checkpoint');
        if (cpId && cpId !== lastCheckpointId) playSound('checkpoint');
        lastCheckpointId = cpId ?? '';
        if (localState.hasFinished && !wasFinishedForSound) playSound('finish_line');
        wasFinishedForSound = Boolean(localState.hasFinished);
        if (
          lastTeleportAt &&
          localState.isAlive &&
          !justRespawned &&
          !isVoidFall(here.z)
        ) {
          const jumped = Math.hypot(
            here.x - lastTeleportAt.x,
            here.y - lastTeleportAt.y,
            here.z - lastTeleportAt.z
          );
          if (jumped > 6) playSound('teleport');
        }
        lastTeleportAt = here;

        if (!frozen) {
          const nextInside = new Set<string>();
          for (const btn of liveButtons) {
            const inside = inHorizontalRadius(here, btn);
            if (inside && !insideButtonIds.has(btn.id)) playSound('button_press');
            if (inside) nextInside.add(btn.id);
          }
          for (const action of liveActions) {
            if (action.trigger === 'interact') continue;
            const inside = inHorizontalRadius(here, action);
            if (inside && !insideButtonIds.has(action.id)) playSound('button_press');
            if (inside) nextInside.add(action.id);
          }
          insideButtonIds = nextInside;
        }
      }
      const localViewForFx = localSessionId ? characters.get(localSessionId) : undefined;
      if (localViewForFx) powerFxListener.copy(localViewForFx.root.position);
      powerFx.pruneActors(characters.keys());
      powerupFx.pruneActors(characters.keys());
      characters.forEach((view, sessionId) => {
        const player = playersRef.current.get(sessionId);
        if (!player) return;
        powerFx.trackActor(sessionId, player.ability, view.root.position, localViewForFx ? powerFxListener : null);
        powerupFx.trackActor(sessionId, player.customMoves, view.root.position, {
          shieldHp: player.shieldHp,
          alive: player.isAlive !== false,
          listener: sessionId === localSessionId ? null : powerFxListener,
        });
        powerupTrails.update(
          sessionId,
          player.customMoves?.trail,
          view.backAnchor(trailAnchor),
          view.facingYaw,
          dt,
          player.isAlive === false
        );
        if (typeof player.bodyColorIndex === 'number') {
          view.setBodyColor(player.bodyColorIndex);
        }
        const isLocal = sessionId === localSessionId;
        // Remote (and late local) weapon mesh/skin sync from authoritative state.
        {
          const modelUrl = player.weaponModelUrl || '';
          const skinId = player.weaponSkinId || '';
          const weaponId = player.weaponId || '';
          const weaponChanged =
            modelUrl !== view.syncedWeaponModelUrl ||
            skinId !== view.syncedWeaponSkinId ||
            weaponId !== view.syncedWeaponId;
          if (weaponChanged && !modelUrl && !skinId && weaponId === HANDS_ID) {
            view.syncedWeaponModelUrl = modelUrl;
            view.syncedWeaponSkinId = skinId;
            view.syncedWeaponId = weaponId;
            void view.unequipWeapon();
          } else if (weaponChanged && (modelUrl || skinId)) {
            view.syncedWeaponModelUrl = modelUrl;
            view.syncedWeaponSkinId = skinId;
            view.syncedWeaponId = weaponId;
            const shopMode =
              simMode === 'competitive' ? 'competitive' : simMode === 'deathrun' ? 'deathrun' : 'horde';
            const shopSkin = skinId
              ? shopSkinsForMode(customDocRef.current, shopMode).find((s) => s.id === skinId)
              : undefined;
            // A bought buy-menu skin wins; otherwise the player's own finish
            // for this weapon type.
            const owned = shopSkin
              ? undefined
              : findWeaponFinish(
                  isLocal && equippedSkinsRef.current?.length
                    ? equippedSkinsRef.current
                    : parseEquippedSkinsJson(player.equippedSkinsJson),
                  modelUrl
                );
            const skinDesign = shopSkin?.design ?? owned?.weaponSkinDesign;
            // Design skins carry a thumbnail in textureUrl — never paint that on.
            const skinTex = skinDesign ? undefined : shopSkin?.textureUrl;
            if (modelUrl && !modelUrl.startsWith('data:')) {
              const vpTex =
                skinDesign
                  ? undefined
                  : !skinTex && isLocal
                  ? findWeaponAttachment(equippedSkinsRef.current)?.textureUrl
                  : !skinTex
                    ? findWeaponAttachment(
                        parseEquippedSkinsJson(player.equippedSkinsJson)
                      )?.textureUrl
                    : undefined;
              const mapWep = customDocRef.current?.weaponDef;
              // An equipped skin brings its own gun model.
              const lookUrl = heldWeaponLook(owned, modelUrl);
              const pose = resolveWeaponHoldPose(
                mapWep,
                weaponIsGunOriented(player.weaponKind, lookUrl)
              );
              void view.equipWeaponMesh(lookUrl, {
                kind: player.weaponKind,
                damage: player.weaponDamage,
                range: player.weaponRange,
                cooldownMs: player.weaponCooldownMs,
                coneRadians: player.weaponConeRadians,
                textureUrl: skinTex || vpTex,
                skinDesign: skinDesign ?? null,
                procAnim: mapWep?.procAnim,
                fireClip: mapWep?.fireClip,
                reloadClip: mapWep?.reloadClip,
                idleClip: mapWep?.idleClip,
                equipClip: mapWep?.equipClip,
                stance: mapStanceFor(mapWep, modelUrl),
                holdPosition: pose?.holdPosition,
                holdRotation: pose?.holdRotation,
                holdScale: pose?.holdScale,
                backPosition: pose?.backPosition,
                backRotation: pose?.backRotation,
                backScale: pose?.backScale,
              });
            } else if (skinTex || skinDesign) {
              void view.applyWeaponSkinTexture(skinTex ?? '', skinDesign);
            }
          }
        }
        // Remote players: drive procedural fire / reload from synced state
        // (ammo drop or attackSeq bump = shot, new reloadEndsAt = reload) so
        // everyone's weapon moves, not just your own.
        if (!isLocal) {
          const ammo = player.ammoInMag ?? -1;
          const seq = player.attackSeq ?? -1;
          const relEnds = player.reloadEndsAt ?? 0;
          // Seen whatever the distance: animation never depends on the audio.
          if (
            (view.lastSeenAmmo >= 0 && ammo >= 0 && ammo < view.lastSeenAmmo) ||
            (view.lastSeenAttackSeq >= 0 && seq > view.lastSeenAttackSeq)
          ) {
            view.triggerAttack(
              player.weaponKind === 'melee' ? (player.customMoves?.heavyAttack ? 'heavy' : 'punch') : 'attack'
            );
            view.fireShot({ fireClip: customDocRef.current?.weaponDef?.fireClip });
            const muzzle = new THREE.Vector3();
            if (player.weaponKind !== 'melee' && view.muzzleWorld(muzzle)) {
              // Three space: yaw 0 = +Z, positive pitch aims up.
              const yaw = player.aimAngle ?? player.cameraYaw;
              const pitch = player.aimPitch ?? 0;
              const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
              shotFx.shoot(
                muzzle,
                new THREE.Ray(muzzle, dir),
                player.weaponRange || 14,
                cameraCollidables,
                ensureCombatSettings(customDocRef.current ?? ({} as never)),
                view.root
              );
            }
          }
          if (relEnds > view.lastSeenReloadEndsAt && relEnds > Date.now()) {
            view.playWeaponReloadClip(player.weaponReloadMs || relEnds - Date.now());
          }
          view.lastSeenAmmo = ammo;
          view.lastSeenAttackSeq = seq;
          view.lastSeenReloadEndsAt = relEnds;
        }
        // Local player: feed the PREDICTED body (instant, render-rate movement)
        // into the character instead of the raw (30Hz) server snapshot. Remote
        // players are untouched — they keep using `player` as-is, which drives
        // ThreeCharacter's existing server-snapshot smoothing path unchanged.
        const renderPlayer: NetPlayerState =
          isLocal && predictedBody
            ? Object.assign(renderPlayerScratch, player, {
                x: predictedBody.x,
                y: predictedBody.y,
                z: predictedBody.z,
                vz: predictedBody.vz,
                isGrounded: predictedBody.isGrounded,
                isSliding: predictedScratch.slideMs > 0,
                isFlipping: predictedScratch.flipMs > 0,
                wallRunSide: predictedScratch.wallRunSide,
                customMoves: {
                  activeMoveId: player.customMoves?.activeMoveId ?? '',
                  activeUntil: player.customMoves?.activeUntil ?? 0,
                  cooldownEndsAt: player.customMoves?.cooldownEndsAt ?? { get: () => undefined },
                  isAiming: player.customMoves?.isAiming,
                  heavyAttack: player.customMoves?.heavyAttack,
                  wallAction: predictedScratch.wallAction,
                  powerupFx: player.customMoves?.powerupFx,
                },
                // Your own gait follows your keys at once, as in Play Test.
                isCrouching: inputManager.isCrouchPressed(),
                isSprinting:
                  !frozen &&
                  inputManager.getGait().sprint &&
                  Math.abs(wishFwd) + Math.abs(wishStrafe) > 0.2 &&
                  !inputManager.isCrouchPressed() &&
                  !predictedScratch.exhausted &&
                  predictedBody.energy > 0,
              })
            : player;
        view.aimPitch = isLocal ? cameraPitch + recoilPitch : (player.aimPitch ?? 0);
        {
          const before = healthSeen.get(sessionId);
          healthSeen.set(sessionId, player.health);
          const lost = before === undefined ? 0 : before - player.health;
          if (lost > 0.5) {
            const at = view.root.position.clone();
            at.y += 1.25;
            if (isLocal) {
              lines('hurt', Math.min(0.95, 0.4 + lost / 60));
              shakeAmp = Math.max(shakeAmp, 0.03 + Math.min(0.09, lost / 500));
              if (lost >= 4) screenFx.splat('blood', Math.min(0.8, lost / 70));
            } else if (lost >= 3) view.freeze(lost >= 40 ? 80 : 40);
            if (lost >= 3 && !mine(at)) impacts().hurt(at, lost);
          }
        }
        view.update(
          renderPlayer,
          dt,
          isLocal ? cameraYaw : player.cameraYaw,
          isLocal && !frozen ? { fwd: wishFwd, strafe: wishStrafe } : undefined,
          isLocal ? aimHeld : !!player.customMoves?.isAiming,
          weaponSway
        );
        if (isLocal) {
          const pl = tpsRef.current.player;
          const cam = tpsRef.current.camera;
          view.root.scale.setScalar(
            (Number.isFinite(pl.scale) && pl.scale > 0 ? pl.scale : 1) * view.growth
          );
          view.applySquash();
          // Capture the smoothed ground position for the camera BEFORE the
          // visual Y offset so camera height matches the old behavior.
          smoothCamTarget.copy(view.root.position);
          hasSmoothCamTarget = true;
          view.root.position.y += Number.isFinite(pl.offsetY) ? pl.offsetY : 0;
          if (Number.isFinite(pl.yawOffsetDeg) && pl.yawOffsetDeg !== 0) {
            view.root.rotation.y += (pl.yawOffsetDeg * Math.PI) / 180;
          }
          const armsOnly =
            !!customDocRef.current && ensureCombatSettings(customDocRef.current).armsOnlyMode;
          if (pl.hideWhenClose && cam.boomDistance < pl.hideDistance && !armsOnly) {
            view.root.visible = false;
          }
          view.setArmsOnly(armsOnly);
        }
      });

      if (!frozen) {
        const listener = predictedBody
          ? { x: predictedBody.x, y: predictedBody.y, z: predictedBody.z }
          : localState
            ? { x: localState.x, y: localState.y, z: localState.z ?? 0 }
            : null;
        if (listener) {
          const nowSfx = Date.now();
          const seenRemote = new Set<string>();
          playersRef.current.forEach((player, sessionId) => {
            if (sessionId === localSessionId) return;
            seenRemote.add(sessionId);
            const { cues, next } = collectRemotePlayerCues(
              remoteSfxPrev.get(sessionId),
              player,
              listener,
              nowSfx
            );
            remoteSfxPrev.set(sessionId, next);
            playSpatialCues(cues, sessionId);
          });
          for (const id of remoteSfxPrev.keys()) {
            if (!seenRemote.has(id)) remoteSfxPrev.delete(id);
          }
          const seenMon = new Set<string>();
          const steps: { cue: SpatialCue; id: string }[] = [];
          obstaclesRef.current.forEach((o) => {
            if (!o.id?.startsWith('mon_')) return;
            seenMon.add(o.id);
            const { cues, next } = collectRemoteMonsterCues(
              monsterSfxPrev.get(o.id),
              o,
              listener,
              nowSfx
            );
            monsterSfxPrev.set(o.id, next);
            for (const cue of cues) steps.push({ cue, id: o.id });
          });
          for (const { cue, id } of nearestCues(steps)) playSpatialCues([cue], id);
          // An enemy that left the list was killed. One cry per frame, as loud as it is near:
          // a wave reset clears them all at once and is not twenty kills.
          let cry = 0;
          for (const [id, was] of monsterSfxPrev) {
            if (seenMon.has(id)) continue;
            monsterSfxPrev.delete(id);
            cry = Math.max(cry, 0.15 + 0.85 * volumeAtDistance(distanceToListener(listener, was.x, was.y, was.z)));
          }
          if (cry && roomPhaseRef.current === 'playing') playSound('monster_death', { volume: cry });
        }
      }

      map.update(dt);
      monsterLayer.sync(obstaclesRef.current.values());
      monsterLayer.update(dt, world.camera.position);
      bossZones.watch(obstaclesRef.current.values());
      bossZones.update(dt, world.camera.position);
      brLayer?.sync(connectionRef.current?.getBattleRoyaleSnapshot() ?? null, dt);

      if (roomPhaseRef.current === 'playing') {
        const motionClock = motionClockRef.current;
        const motionElapsedMs =
          motionClock.baseMs + (performance.now() - motionClock.receivedAt);
        overlay.tickMotion(motionElapsedMs);
      } else {
        overlay.tickMotion(0);
      }

      if (performance.now() >= nextSpotCheck) {
        nextSpotCheck = performance.now() + 100;
        const me = localState?.isAlive && !frozen ? localState : null;
        const loot = me && mode === 'battleroyale' ? connectionRef.current?.getBattleRoyaleSnapshot()?.loot : undefined;
        const at = me ? { x: me.x, y: me.y, z: me.z ?? 0 } : null;
        setInteractLabel(at ? (nearestSpot(at, loot ? [...spots, ...lootSpots(loot)] : spots)?.label ?? null) : null);
      }
      const interactEdge = !frozen && inputManager.consumeInteractPulse();
      if (!frozen && (inputManager.isInteractPressed() || interactEdge)) {
        interactPulse = true;
        if (interactEdge) {
          const here = predictedBody
            ? { x: predictedBody.x, y: predictedBody.y, z: predictedBody.z }
            : localState
              ? { x: localState.x, y: localState.y, z: localState.z ?? 0 }
              : null;
          const used = here && nearestSpot(here, spots);
          if (used) playSound(used.label === 'Open door' ? 'door_open' : 'button_press');
        }
      }

      if (localState) {
        // Inlined toThree() swizzle to avoid a throwaway array every frame.
        targetPos.set(localState.y, localState.z ?? 0, localState.x);
        overlayPlayerPos.copy(targetPos);
        const doc = customDocRef.current;
        if (doc) {
          overlay.update(dt, overlayPlayerPos, interactPulse, doc.entities);
          overlay.syncSolidFx(platformsRef.current.values());
        } else {
          overlay.update(dt, null, false, []);
        }
        interactPulse = false;
      } else {
        overlay.update(dt, null, false, []);
      }
      // GTA: free orbit always; RMB aim pulls camera tighter + optional weapon FOV zoom
      {
        const cam = tpsRef.current.camera;
        const localWep = localSessionId ? playersRef.current.get(localSessionId) : undefined;
        const zoomFov = localWep?.weaponAdsZoomFov ?? 0;
        const combat = ensureCombatSettings(
          customDocRef.current ?? ({ combatSettings: {} } as MapDocument)
        );
        // Decay visual recoil / shake
        const recover = (combat.recoilRecoverySpeed * Math.PI) / 180;
        if (recoilPitch > 0) {
          recoilPitch = Math.max(0, recoilPitch - Math.min(recover * dt, recoilPitch * dt * 6 + 0.001));
        }
        shakeAmp *= Math.max(0, 1 - dt * 8);
        landDip *= Math.max(0, 1 - dt * 9);
        const fxNow = performance.now();
        shotFx.update(Math.min(0.1, (fxNow - shotFxAt) / 1000));
        shotFxAt = fxNow;
        const shakeX = (Math.random() - 0.5) * 2 * shakeAmp;
        const shakeY = (Math.random() - 0.5) * 2 * shakeAmp;
        const aimCam = aimHeld
          ? Object.assign(aimCamScratch, cam, {
              boomDistance: Math.max(
                zoomFov > 0 ? 1.6 : 2.2,
                cam.boomDistance * (zoomFov > 0 ? 0.45 : 0.72)
              ),
              shoulder:
                cam.shoulder === 0
                  ? 0.42
                  : cam.shoulder + Math.sign(cam.shoulder) * 0.35,
              followSharpness: cam.followSharpness + 8,
              fov:
                zoomFov > 0
                  ? THREE.MathUtils.lerp(cam.fov, zoomFov, 0.92)
                  : cam.fov,
              collidables: cameraCollidables,
            })
          : Object.assign(aimCamScratch, cam, { collidables: cameraCollidables });
        aimCam.fov = (aimHeld && zoomFov > 0 ? aimCam.fov : cam.fov + sprintFx * SPEED_FOV_KICK) ?? cam.fov;
        const punch = killZoom.update(dt);
        // Aimed in, the sight already sets the view; only half the punch fits on top.
        const punchScale = aimHeld ? 0.5 : 1;
        aimCam.fov = Math.max(12, aimCam.fov - punch.fov * punchScale);
        aimCam.boomDistance *= 1 - (1 - punch.boom) * punchScale;
        const camFollow = dipTarget.copy(hasSmoothCamTarget ? smoothCamTarget : targetPos);
        const lean = cameraLean({
          dt,
          strafe: inputManager.getMoveVector().x,
          sliding: predictedScratch.slideMs > 0,
          grounded: predictedBody?.isGrounded ?? true,
          speed: Math.hypot(predictedScratch.velX, predictedScratch.velY),
          yaw: cameraYaw,
          aiming: aimHeld,
          amount: ensureCombatSettings(customDocRef.current ?? ({} as MapDocument)).cameraSway,
        });
        camFollow.y += lean.bob - landDip;
        const inspectState = inspectCam.update(dt);
        updateFollowCamera(
          world.camera,
          camFollow,
          cameraYaw + shakeX * 0.35 + inspectState.yawOffset,
          cameraPitch + recoilPitch + shakeY * 0.5 + inspectState.pitchOffset,
          dt,
          inspectCameraOpts(aimCam, inspectState.blend)
        );
        world.camera.rotateZ(lean.roll + punch.roll);
        const body = localSessionId ? characters.get(localSessionId) : undefined;
        const zoom = scopes[scopeLevel - 1];
        if (aimHeld && zoom && body) {
          placeScopeCamera(world.camera, body.root.position, cameraYaw, cameraPitch + recoilPitch, zoom);
          body.root.visible = false;
        } else if (body?.root.visible && cameraInsideBody(world.camera.position, camFollow)) {
          body.root.visible = false;
        }
      }

      if (!frozen) {
        const mapWeaponDef = customDocRef.current?.weaponDef;
        // Only a reload the server will accept makes noise and moves the arms.
        const canReload =
          (localState?.weaponMagSize ?? 0) > 0 &&
          (localState?.ammoInMag ?? 0) < (localState?.weaponMagSize ?? 0) &&
          (localState?.reserveAmmo ?? 0) > 0 &&
          Date.now() >= (localState?.reloadEndsAt ?? 0);
        const reloadPressed = inputManager.consumeReloadPulse();
        if (reloadPressed) connectionRef.current?.sendReload();
        if (reloadPressed && canReload) {
          playWeaponReloadSfx(localState?.weaponId, { durationMs: localState?.weaponReloadMs });
          const localView = localSessionId ? characters.get(localSessionId) : undefined;
          // The weapon plays its reload clip, or the procedural tilt/mag-jiggle
          // when it has none. The body's reload pose follows the synced
          // reloadEndsAt, the same way for local and remote players.
          const reloadMs = localState?.weaponReloadMs;
          if (
            !mapWeaponDef?.reloadClip ||
            !localView?.playWeaponClip(mapWeaponDef.reloadClip, false)
          ) {
            localView?.playWeaponReloadClip(reloadMs);
          }
        }
        const abilityPulse =
          inputManager.consumeAbilityPulse('hook') ??
          inputManager.consumeAbilityPulse('berserk') ??
          inputManager.consumeAbilityPulse('bullet') ??
          inputManager.consumeAbilityPulse('thunder') ??
          inputManager.consumeAbilityPulse('visibility') ??
          inputManager.consumeAbilityPulse('fly') ??
          inputManager.consumeAbilityPulse('backflip') ??
          inputManager.consumeAbilityPulse('slam');
        if (abilityPulse && !gameMenuOpenRef.current && localSessionId && localState) {
          // Always send: the server is authoritative and our cooldown/energy
          // view can be a tick stale, so a local check only picks the cue.
          connectionRef.current?.sendActivateAbility(abilityPulse);
          let fromServer: Record<string, number> | null = null;
          if (typeof localState.ability?.levelsJson === 'string') {
            try {
              fromServer = parseAbilityLevels(JSON.parse(localState.ability.levelsJson));
            } catch {
              fromServer = null;
            }
          }
          const fromTree = abilityLevelsRef.current;
          const levels =
            fromServer ??
            (Object.values(fromTree).some((n) => n > 0) ? fromTree : null);
          const activeLevels = levels && Object.keys(levels).length ? levels : null;
          const gate = canActivateAbility(
            {
              isAlive: localState.isAlive !== false,
              hasFinished: Boolean(localState.hasFinished),
              energy: localState.energy ?? 0,
              x: localState.x,
              y: localState.y,
              z: localState.z ?? 0,
              vz: localState.vz ?? 0,
              aimAngle: cameraYaw,
              isInvisible: false,
              ability: {
                ...defaultAbilityHostState(),
                visibilityCooldownEndsAt: localState.ability?.visibilityCooldownEndsAt ?? 0,
                flyCooldownEndsAt: localState.ability?.flyCooldownEndsAt ?? 0,
                hookCooldownEndsAt: localState.ability?.hookCooldownEndsAt ?? 0,
                berserkCooldownEndsAt: localState.ability?.berserkCooldownEndsAt ?? 0,
                bulletCooldownEndsAt: localState.ability?.bulletCooldownEndsAt ?? 0,
                thunderCooldownEndsAt: localState.ability?.thunderCooldownEndsAt ?? 0,
                backflipCooldownEndsAt: localState.ability?.backflipCooldownEndsAt ?? 0,
                slamCooldownEndsAt: localState.ability?.slamCooldownEndsAt ?? 0,
              },
            },
            abilityPulse,
            Date.now(),
            activeLevels
          );
          const blocked = powerBlockReason(abilityPulse, {
            ranked: !powersEnabled(roomName),
            course:
              simMode === 'deathrun'
                ? {
                    allowFly: Boolean(
                      customDocRef.current &&
                        ensureDeathrunSettings(customDocRef.current).allowFly
                    ),
                  }
                : undefined,
          });
          if (blocked) toast({ title: blocked });
          playSound(gate.ok && !blocked ? `power_${abilityPulse}` : 'power_denied');
        }
        const powerupSlot = inputManager.consumePowerupPulse();
        if (powerupSlot != null && !gameMenuOpenRef.current && localSessionId && powersEnabled(roomName)) {
          connectionRef.current?.sendUsePowerup(powerupSlot);
        }
        const shootNow = inputManager.isShootPressed() || inputManager.isAttackPressed();
        const accGrounded = predictedBody?.isGrounded ?? true;
        if (!accWasGrounded && accGrounded) accLandedAt = performance.now();
        accWasGrounded = accGrounded;
        const localWep = localSessionId ? playersRef.current.get(localSessionId) : undefined;
        const fireMode = (localWep?.weaponFireMode || 'semi') as string;
        const isAuto = fireMode === 'auto';
        const edge = shootNow && !wasShootEdge;
        const combatFeel = ensureCombatSettings(
          customDocRef.current ?? ({ combatSettings: {} } as MapDocument)
        );
        const canLocalFireVisual =
          (localWep?.weaponMagSize ?? 0) <= 0 ||
          (localWep?.ammoInMag ?? 1) > 0 ||
          (localWep?.ability?.bulletEndsAt ?? 0) > Date.now();
        const reloading =
          (localWep?.reloadEndsAt ?? 0) > 0 &&
          Date.now() < (localWep?.reloadEndsAt ?? 0);
        if (edge && localSessionId && !canLocalFireVisual && !reloading) {
          // Dry fire — trigger pulled with an empty magazine. Rising-edge only,
          // so holding an automatic weapon clicks once, not every frame.
          playSound('weapon_empty');
        }
        // Automatic weapons keep firing while held, at the weapon's own rate —
        // the same shots the server takes and everyone else sees.
        const shotGapMs = localWep?.weaponCooldownMs || 350;
        const sinceShot = performance.now() - lastLocalShotAt;
        const fireTick = isAuto
          ? shootNow && sinceShot >= shotGapMs
          : edge && sinceShot >= shotGapMs * 0.9;
        if (fireTick && localSessionId && canLocalFireVisual && !reloading) {
          lastLocalShotAt = performance.now();
          const weaponAtt = findWeaponAttachment(equippedSkinsRef.current);
          const combat = resolveWeaponCombat(weaponAtt);
          const localView = characters.get(localSessionId);
          localView?.triggerAttack(localWep?.weaponId === HANDS_ID ? 'punch' : (combat.attackStyle ?? 'attack'));
          playWeaponFireSfx(
            localWep?.weaponId,
            combat.kind === 'melee' || localWep?.weaponKind === 'melee' ? 'melee' : combat.kind,
            { autoCooldownMs: isAuto ? shotGapMs : undefined }
          );
          const isMelee = combat.kind === 'melee' || localWep?.weaponKind === 'melee';
          if (combat.kind !== 'cosmetic') {
            const range = localWep?.weaponRange || combat.range || 14;
            const origin = predictedBody
              ? { x: predictedBody.x, y: predictedBody.y, z: predictedBody.z }
              : localState
                ? { x: localState.x, y: localState.y, z: localState.z ?? 0 }
                : null;
            const targets: CombatPredictTarget[] = [];
            playersRef.current.forEach((p, id) => {
              if (id === localSessionId || !p.isAlive) return;
              targets.push({
                id,
                kind: 'player',
                x: p.x,
                y: p.y,
                z: p.z,
                role: p.role,
              });
            });
            obstaclesRef.current.forEach((o) => {
              if (!o.id?.startsWith('mon_') || o.active === false) return;
              targets.push({
                id: o.id,
                kind: 'monster',
                x: o.x,
                y: o.y,
                z: o.z,
                height: o.height,
                radius: Math.max(0.2, (o.width || 0.8) / 2),
              });
            });
            const predicted =
              origin &&
              predictCombatHit({
                shooterX: origin.x,
                shooterY: origin.y,
                shooterZ: origin.z,
                aimAngle: cameraYaw,
                aimPitch: cameraPitch + recoilPitch,
                range,
                cone: localWep?.weaponConeRadians || 0.18,
                aimHeld,
                adsConeScale: localWep?.weaponAdsConeScale,
                hipfireConeScale: localWep?.weaponHipfireConeScale,
                excludeId: localSessionId ?? undefined,
                shooterRole: localState?.role,
                mode: simMode,
                targets,
              });
            if (predicted) {
              predictedHitUntil = performance.now() + 280;
              setHitMarker((h) => ({ token: h.token + 1, kind: predicted.kind }));
            }
            pendingImpactRef.current = {
              at: performance.now() + (isMelee ? 220 : 90),
              kind: isMelee ? 'melee' : 'hitscan',
              range,
              hitConfirmed: Boolean(predicted),
              bareHands: localWep?.weaponId === HANDS_ID,
            };
          }
          // Weapon Editor's Recoil tab documents "0 = use Combat Editor
          // global setting" for these two fields, but nothing ever actually
          // read the per-weapon override — every weapon always used the
          // map-wide combatFeel value regardless of what was set here.
          const accStick = inputManager.getMoveVector();
          const acc = shotAccuracy({
            grounded: accGrounded,
            crouching: inputManager.isCrouchPressed(),
            sliding: localState?.isSliding,
            sprinting: inputManager.getGait().sprint,
            moveMag: Math.min(1, Math.hypot(accStick.x, accStick.y)),
            sinceLandMs: accLandedAt ? performance.now() - accLandedAt : Infinity,
          });
          const kickDeg =
            (mapWeaponDef?.recoilKickDeg || combatFeel.recoilKickDeg || 2) *
            weaponKick(localWep?.weaponId, combat.kind) *
            acc.recoilScale;
          // Each gun sprays in its own fixed pattern: up, and a little to one side.
          const spray = recoilTracker.next(
            localWep?.weaponId,
            combat.kind,
            performance.now(),
            localWep?.weaponCooldownMs ?? 120
          );
          recoilPitch += (kickDeg * spray.pitch * Math.PI) / 180;
          cameraYaw -= (kickDeg * spray.yaw * Math.PI) / 180;
          shakeAmp = Math.max(shakeAmp, combatFeel.shakeOnFire ?? 0.015);
          // Prefer authored map weaponDef clip names, then attachment combat.
          localView?.fireShot({ fireClip: mapWeaponDef?.fireClip });
          localView?.kickWeapon(mapWeaponDef?.weaponKickZ ?? combatFeel.weaponKickZ ?? 0);
          const muzzle = new THREE.Vector3();
          if (!isMelee && combat.kind === 'hitscan' && localView?.muzzleWorld(muzzle)) {
            kickCrosshair(combatFeel.crosshairBloomPx * acc.coneScale);
            const accErr = scatterOffset(acc.scatter);
            shotAim.setFromCamera(new THREE.Vector2(0, 0), world.camera);
            shotAim.ray.direction
              .applyAxisAngle(world.camera.up, -accErr.yaw)
              .applyAxisAngle(new THREE.Vector3().crossVectors(shotAim.ray.direction, world.camera.up).normalize(), accErr.pitch);
            // Down a scope the flash would fill the glass.
            if (scopeLevel === 0) shotFx.muzzleBlast(muzzle, shotAim.ray.direction, combatFeel.muzzleFlash);
            shotFx.shoot(
              muzzle,
              shotAim.ray,
              localWep?.weaponRange || combat.range || 14,
              cameraCollidables,
              combatFeel,
              localView.root,
              { pellets: packDefFor(localWep?.weaponId ?? '')?.pellets, spread: 0.35 }
            );
          }
          if (combat.kind === 'melee' || localWep?.weaponKind === 'melee') {
            meleeUntil = performance.now() + 500;
          }
        }
        wasShootEdge = shootNow;
        // auto = hold-to-fire · semi/bolt = one shot per click edge. Only
        // latch while localState exists — the reset below is gated on
        // localState too, so without this guard, holding/clicking fire
        // during any gap where localState is briefly undefined (pre-first
        // snapshot at spawn, mid-match dropout) would accumulate a shot that
        // fires as soon as localState reappears, regardless of input by then.
        if (localState) {
          if (isAuto) {
            shootHeld = shootHeld || shootNow;
          } else {
            shootHeld = shootHeld || edge;
          }
        } else {
          shootHeld = false;
        }
        sendAccumulatorMs += dtMs;
        if (sendAccumulatorMs >= NETWORK_SEND_INTERVAL_MS && localState) {
          sendAccumulatorMs = 0;
          // Camera-relative: W into look, A = left, D = right (screen space).
          // Look flat (sin,cos) in Three XZ → sim; screen-right = (−cos, sin).
          const stick = inputManager.getMoveVector();
          const wishFwd = -stick.y;
          const wishStrafe = stick.x;
          const cos = Math.cos(cameraYaw);
          const sin = Math.sin(cameraYaw);
          const moveX = wishFwd * cos + wishStrafe * sin;
          const moveY = wishFwd * sin - wishStrafe * cos;

          const flourishSignal = flourishLocalUntil > 0 && !!characters.get(localSessionId ?? '')?.flourishSignal();
          const message: PlayerInputMessage = {
            moveX,
            moveY,
            aimAngle: cameraYaw,
            aimPitch: cameraPitch + recoilPitch,
            cameraYaw,
            facingYaw: characters.get(localSessionId ?? '')?.facingYaw,
            crouch: inputManager.isCrouchPressed(),
            ...inputManager.getGait(),
            jumpPressed: inputManager.isJumpPressed(),
            shootPressed: shootHeld,
            heavyPunch: heavyPunchNext,
            aimHeld,
            inspecting: inspectingLocal || flourishSignal,
            flourish: flourishSignal,
            interactPressed: inputManager.isInteractPressed(),
            meleeActive: performance.now() < meleeUntil,
            flipPressed: inputManager.isFlipPressed(),
            slidePressed: inputManager.isSlidePressed(),
            customMoveKeysHeld: computeCustomMoveKeysHeld(),
          };
          connectionRef.current?.sendInput(message);
          shootHeld = false;
          heavyPunchNext = false;
        }
      }

      // Overrides the follow camera; survivors are kept out of the shot.
      const introducing = bossIntroDirector.update(obstaclesRef.current.values(), world.camera);
      if (introducing || survivorsHidden) {
        characters.forEach((view) => (view.root.visible = !introducing));
        survivorsHidden = introducing;
      }
      envHandle?.tick(world.renderer, world.scene, world.camera, dt);
      world.render();
    };

    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      unregisterParity();
      window.clearInterval(syncTimer);
      stopCtrlGuard();
      hitFxConnection?.offHitFx();
      hitFxConnection?.offReactive();
      hitFxConnection?.offKillFeed();
      movementSounds.stop();
      stopIngameMusic();
      if (document.pointerLockElement) document.exitPointerLock?.();
      mvpStage?.dispose();
      characters.forEach((c) => c.destroy());
      powerupTrails.dispose();
      powerFx.dispose();
      powerupFx.dispose();
      reactiveFx.dispose();
      brLayer?.dispose();
      sprintParticles.dispose();
      damageNumbers.dispose();
      screenFx.dispose();
      overlay.destroy();
      ctfLayer.dispose();
      shotFx.dispose();
      map.destroy();
      monsterLayer.destroy();
      swapPlaceRef.current = null;
      hitFxConnection?.offBossFx();
      bossZones.destroy();
      bossIntroDirector.dispose();
      setBossIntro(null);
      envHandle?.dispose();
      if (envFloor) {
        envFloor.removeFromParent();
        envFloor.geometry.dispose();
        (envFloor.material as THREE.Material).dispose();
      }
      world.destroy();
      worldApiRef.current = null;
      joystickRef.current = null;
      inputManagerRef.current = null;
      inputManager.destroy();
    };
    // Wait for Active cloud map so live play uses the same document as editor Play Test.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudReady, mode, isMobile]);

  useEffect(() => {
    if (room.placeKey) swapPlaceRef.current?.(room.placeKey);
  }, [room.placeKey, cloudReady]);

  const runnersLeft = useMemo(() => {
    let n = 0;
    playersRef.current.forEach((p) => {
      if (simMode === 'competitive') {
        if (p.isAlive) n += 1;
      } else if (simMode === 'horde') {
        if ((p.role === 'survivor' || p.role === 'runner') && p.isAlive) n += 1;
      } else if (p.role === 'runner' && p.isAlive) {
        n += 1;
      }
    });
    if (n === 0 && localPlayer?.isAlive) return 1;
    return n;
    // playerCount and room.phase are not used directly in this callback but are
    // included as deps to force recomputation when Colyseus state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localPlayer, playerCount, room.phase, playersRef, mode]);

  const resume = () => {
    setPaused(false);
    hostRef.current?.requestPointerLock?.().catch(() => {});
  };

  const equipShopWeapon = (preset: WeaponPreset) => {
    connectionRef.current?.sendBuyWeapon({
      itemId: preset.id,
      kind: preset.kind,
      damage: preset.damage,
      range: preset.range,
      cooldownMs: preset.cooldownMs,
      coneRadians: preset.coneRadians,
      fireMode: preset.fireMode,
      pellets: preset.pellets,
      adsZoomFov: preset.adsZoomFov,
      adsConeScale: preset.adsConeScale,
      hipfireConeScale: preset.hipfireConeScale,
      magSize: preset.magSize,
      reserveAmmo: preset.reserveAmmo,
      reloadMs: preset.reloadMs,
      modelUrl: preset.modelUrl?.startsWith('data:') ? undefined : preset.modelUrl,
    });
    const sid = localSessionRef.current;
    if (preset.id === HANDS_ID && sid) {
      const view = charactersRef.current.get(sid);
      if (view) {
        void view.unequipWeapon();
        view.syncedWeaponModelUrl = '';
        view.syncedWeaponSkinId = '';
        view.syncedWeaponId = HANDS_ID;
      }
    }
    if (preset.modelUrl && sid) {
      const view = charactersRef.current.get(sid);
      const shopMode =
        simMode === 'competitive' ? 'competitive' : simMode === 'deathrun' ? 'deathrun' : 'horde';
      const skinId = localPlayer?.weaponSkinId;
      const equippedSkin = skinId
        ? shopSkinsForMode(customDocRef.current, shopMode).find((s) => s.id === skinId)
        : undefined;
      const finish = equippedSkin
        ? undefined
        : findWeaponFinish(equippedSkinsRef.current, preset.modelUrl);
      const lookUrl = heldWeaponLook(finish, preset.modelUrl);
      void view?.equipWeaponMesh(lookUrl, {
        kind: preset.kind,
        damage: preset.damage,
        range: preset.range,
        cooldownMs: preset.cooldownMs,
        coneRadians: preset.coneRadians,
        textureUrl: equippedSkin?.design
          ? preset.textureUrl
          : equippedSkin?.textureUrl || preset.textureUrl,
        skinDesign: equippedSkin?.design ?? finish?.weaponSkinDesign ?? null,
        procAnim: customDocRef.current?.weaponDef?.procAnim,
        stance: mapStanceFor(customDocRef.current?.weaponDef, lookUrl),
        ...(resolveWeaponHoldPose(
          customDocRef.current?.weaponDef,
          weaponIsGunOriented(preset.kind, lookUrl)
        ) ?? {}),
      });
      if (view) {
        view.syncedWeaponModelUrl = preset.modelUrl;
        view.syncedWeaponSkinId = skinId || '';
        view.syncedWeaponId = preset.id;
      }
    }
  };
  equipRef.current = equipShopWeapon;
  currentWeaponIdRef.current = localPlayer?.weaponId;

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 z-[200] bg-[#0a1220] overflow-hidden touch-none select-none ${
        paused || editorOpen || mouseFree ? 'cursor-default' : 'cursor-none'
      }`}
    >
      <MobilePlayGate containerRef={rootRef}>
        <div ref={hostRef} className="absolute inset-0 w-full h-full" />

        <div
          ref={sprintFxRef}
          className="pointer-events-none absolute inset-0 z-[119]"
          aria-hidden
          style={{
            ...SPEED_OVERLAY_STYLE,
          }}
        />

        {!assetsReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 z-[105] pointer-events-none">
            <HubLoadingState label="Loading map and character" className="w-full max-w-sm p-6" />
          </div>
        )}

        {!editorOpen && (
          <MatchIntroBanner
            phase={room.phase}
            mode={mode}
            localRole={localPlayer?.role}
            competitiveQueue={competitiveQueue}
          />
        )}

        {room.phase === 'playing' && localPlayer && !editorOpen && (
          <>
            <HUD
              customHud={customHud}
              player={localPlayer}
              room={room}
              gameProgress={gameProgression.progression}
              runnersLeft={runnersLeft}
              // Server-authoritative — matches actual combat capability (e.g.
              // a Deathrun runner is always melee-only regardless of what
              // weapon skin is equipped in their profile loadout).
              weaponKind={
                (localPlayer.weaponKind as WeaponCombatKind | undefined) ??
                resolveWeaponCombat(findWeaponAttachment(equippedSkins)).kind
              }
              weaponName={catalogWeaponLabel(localPlayer.weaponId)}
              customMoveDefs={customDocRef.current?.customMoves}
              keyBindings={keyBindings}
              slideCooldownMs={slideCooldownMs}
            />
            <ModeStatusHud mode={mode} room={room} />
            <HuntHud
              room={room}
              localSessionId={connectionRef.current?.sessionId ?? ''}
              localRole={localPlayer.role}
              localAlive={localPlayer.isAlive}
              localName={localPlayer.username}
              localAvatarUrl={localPlayer.avatarUrl || undefined}
              connectionRef={connectionRef}
            />
            {mode === 'battleroyale' && (
              <BattleRoyaleHud
                connectionRef={connectionRef}
                playersRef={playersRef}
                localSessionIdRef={localSessionRef}
              />
            )}
            {matchSettings.killEffects && <ComboHud tracker={comboTracker} />}
            <InteractPrompt label={interactLabel} bind={keyBindings.interact} />
          </>
        )}
        {room.phase === 'playing' && levelCleared && <LevelCleared msg={levelCleared} onDone={closeLevelCleared} />}
        {room.phase === 'lobby' &&
          (simMode === 'horde' ? (
            <HordeLobbyOverlay
              playerCount={playerCount}
              squadSize={room.squadSize}
              searchMs={room.countdownMs}
              testPlay={isTestPlay}
              onStartNow={() => connectionRef.current?.sendStartNow()}
            />
          ) : simMode === 'competitive' ? (
            <CompetitiveLobbyOverlay
              playerCount={playerCount}
              queue={competitiveQueue}
              battleRoyale={mode === 'battleroyale'}
              rounds={room.roundCount}
              isAdmin={isAdmin}
              searching={room.phase === 'lobby'}
              onForceStart={
                isAdmin
                  ? () => connectionRef.current?.sendForceStart()
                  : undefined
              }
            />
          ) : (
            <LobbyOverlay
              playerCount={playerCount}
              isAdmin={isAdmin}
              onForceStart={
                isAdmin
                  ? () => connectionRef.current?.sendForceStart()
                  : undefined
              }
            />
          ))}
        {room.phase === 'countdown' && (
          <>
            <CountdownOverlay
              countdownMs={room.countdownMs}
              mode={mode}
            />
          </>
        )}
        {isTestPlay && !testShopOpen && !paused && !editorOpen && room.phase !== 'results' && (
          <button
            type="button"
            onClick={() => setTestShopOpen(true)}
            className="absolute bottom-40 right-4 z-[135] pointer-events-auto rounded-xl border border-amber-400/60 bg-slate-950/80 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
          >
            All weapons (I)
            <span className="mt-0.5 block text-[10px] font-medium text-amber-100/70">{WEAPON_SLOT_HINT}</span>
          </button>
        )}
        {botsAvailable && !botMenuOpen && !paused && !editorOpen && (
          <button
            type="button"
            onClick={() => setBotMenuOpen(true)}
            className="absolute bottom-56 right-4 z-[135] pointer-events-auto rounded-xl border border-rose-400/60 bg-slate-950/80 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
          >
            {simMode === 'horde' ? 'Test console (N)' : 'Test bots (N)'}
          </button>
        )}
        {botsAvailable && botMenuOpen && !paused && (
          <LiveBotPanel
            horde={simMode === 'horde'}
            settingsRef={consoleSettingsRef}
            connectionRef={connectionRef}
            playersRef={playersRef}
            localSessionIdRef={localSessionRef}
            onClose={() => setBotMenuOpen(false)}
          />
        )}
        {isBrLive && !testShopOpen && !paused && !editorOpen && room.phase === 'playing' && localPlayer?.isAlive && (
          <button
            type="button"
            onClick={() => setTestShopOpen(true)}
            className="absolute bottom-40 right-4 z-[135] pointer-events-auto rounded-xl border border-amber-400/60 bg-slate-950/80 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20"
          >
            Armory (B)
            <span className="mt-0.5 block text-[10px] font-medium text-amber-100/70">{Math.floor(localPlayer?.credits ?? 0)} credits</span>
          </button>
        )}
        {(simMode === 'competitive' || simMode === 'horde' || simMode === 'deathrun') &&
          (isTestPlay
            ? testShopOpen
            : isBrLive
              ? (testShopOpen && !!localPlayer?.isAlive && room.phase !== 'results') || (room.buyPhaseMs ?? 0) > 0
              : (room.buyPhaseMs ?? 0) > 0) &&
          !paused &&
          !editorOpen && (
            <WeaponShop
              free={isTestPlay}
              onClose={() => setTestShopOpen(false)}
              buySecondsLeft={
                isBrLive && (room.buyPhaseMs ?? 0) <= 0
                  ? 999_999
                  : Math.max(0, Math.ceil((room.buyPhaseMs ?? 0) / 1000))
              }
              currentWeaponId={localPlayer?.weaponId}
              currentWeaponKind={localPlayer?.weaponKind}
              currentSkinId={localPlayer?.weaponSkinId}
              credits={localPlayer?.credits ?? 0}
              items={
                isTestPlay
                  ? [
                      ...testShopPresets(
                        customDocRef.current,
                        simMode === 'competitive' ? 'competitive' : simMode === 'horde' ? 'horde' : 'deathrun'
                      ),
                      BARE_HANDS,
                    ]
                  : mapShopItemsToPresets(
                      shopItemsForMode(
                        customDocRef.current,
                        simMode === 'competitive' ? 'competitive' : simMode === 'horde' ? 'horde' : 'deathrun'
                      ),
                      shopMetricCounts
                    )
              }
              skins={mapShopSkinsToPresets(
                shopSkinsForMode(
                  customDocRef.current,
                  simMode === 'competitive' ? 'competitive' : simMode === 'horde' ? 'horde' : 'deathrun'
                )
              ).map((s) => (isTestPlay ? { ...s, shopPrice: 0 } : s))}
              powerUps={mapPowerUpsToPresets(
                shopPowerUpsForMode(
                  customDocRef.current,
                  simMode === 'competitive' ? 'competitive' : simMode === 'horde' ? 'horde' : 'deathrun'
                )
              ).map((p) => (isTestPlay ? { ...p, shopPrice: 0 } : p))}
              onBuy={equipShopWeapon}
              onBuySkin={(skin) => {
                connectionRef.current?.sendBuyWeaponSkin(skin.id);
                const sid = localSessionRef.current;
                if (sid && (skin.textureUrl || skin.design)) {
                  const view = charactersRef.current.get(sid);
                  void view?.applyWeaponSkinTexture(
                    skin.design ? '' : skin.textureUrl,
                    skin.design ?? null
                  );
                }
              }}
              onBuyPowerUp={(pu) => {
                connectionRef.current?.sendBuyPowerUp(pu.id);
              }}
            />
          )}
        {room.phase === 'results' && room.hunt && room.hunt.phase !== 'off' && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[520] w-[min(640px,92vw)] rounded-xl border border-rose-500/40 bg-black/80 p-4 backdrop-blur pointer-events-none">
            <p className="text-[10px] uppercase tracking-widest text-rose-300 font-bold">
              Hunt results{room.hunt.winnerReason ? ` · ${room.hunt.winnerReason.replace(/_/g, ' ')}` : ''}
            </p>
            <HuntResults hunt={room.hunt} />
          </div>
        )}

        {room.phase === 'results' && mvp && (
          <MvpShow
            rows={mvp.rows}
            bests={mvp.bests}
            headline={mvp.won ? 'Victory!' : simMode === 'horde' ? 'The horde got you this time' : 'Good game!'}
            localId={localSessionRef.current}
            onEmote={(emote) => connectionRef.current?.sendEmote(emote)}
            onDone={() => setMvp(null)}
          />
        )}

        {room.phase === 'results' && localPlayer && !mvp && (
          simMode === 'horde' ? (
            <HordeResultsScreen room={room} player={localPlayer} onContinue={onExit} onRetry={onRestart} />
          ) : simMode === 'competitive' ? (
            <CompetitiveResultsScreen
              room={room}
              player={localPlayer}
              players={playersRef.current}
              queue={competitiveQueue}
              onContinue={onExit}
              onRetry={onRestart}
            />
          ) : (
            <ResultsScreen room={room} player={localPlayer} onContinue={onExit} onRetry={onRestart} />
          )
        )}

        {room.phase === 'playing' && room.adminPaused && (
          <div className="absolute inset-0 z-[400] flex items-center justify-center bg-black/60 pointer-events-none">
            <div className="text-center">
              <p className="text-3xl font-black text-white tracking-wide drop-shadow-lg">
                MATCH PAUSED
              </p>
              <p className="text-sm text-white/70 mt-1">An admin has paused this match.</p>
            </div>
          </div>
        )}

        <JoystickOverlay joystickRef={joystickRef} enabled={isMobile && !paused} />
        <MobileActionButtons
          joystickRef={joystickRef}
          enabled={isMobile && room.phase === 'playing' && !paused}
        />
        {room.phase === 'playing' && !paused && !editorOpen && (
          <>
            <Crosshair visible={aiming && !scope && !paused && !editorOpen} style={tpsHud.crosshair} />
            <div
              ref={chargeRef}
              className="pointer-events-none absolute left-1/2 top-[56%] z-[60] h-1 w-24 -translate-x-1/2 overflow-hidden rounded bg-white/20 opacity-0"
            >
              <div className="h-full w-0 bg-amber-300" />
            </div>
            {scope > 0 && <SniperScope level={scope} />}
            <HitMarker token={hitMarker.token} kind={hitMarker.kind} />
            <KillFeed event={killFeedEvent} />
            {simMode === 'horde' && <BossBar obstaclesRef={obstaclesRef} playersRef={playersRef} localSessionIdRef={localSessionRef} />}
            <BossIntroCard intro={bossIntro} wave={room.wave ?? 0} />
            <DamageFlash health={localPlayer?.health ?? 100} />
            <ImpactLines token={impact.token} kind={impact.kind} strength={impact.strength} />
            {/* Side column: the top centre belongs to the clock and round score. */}
            <div className="pointer-events-none absolute left-3 top-14 z-[60] flex flex-col gap-2">
              <Minimap
                playersRef={playersRef}
                platformsRef={platformsRef}
                obstaclesRef={obstaclesRef}
                connectionRef={connectionRef}
                docRef={customDocRef}
                localSessionIdRef={localSessionRef}
                ctf={ctf}
                hill={hill}
                royale={mode === 'battleroyale'}
                mapKey={keyBindings.fullMap}
              />
              <MatchTally tracker={comboTracker} alive={localPlayer?.isAlive !== false} />
              <CtfHud ctf={ctf} event={ctfEvent} />
              <HillHud hill={hill} />
            </div>
            {zoneMsg && (
              <div className="pointer-events-none absolute left-1/2 top-28 z-[60] -translate-x-1/2 border border-white/15 bg-black/70 px-4 py-1.5 text-sm font-semibold text-white">{zoneMsg}</div>
            )}
            {aiming && !scope && (localPlayer?.weaponAdsZoomFov ?? 0) > 0 && aimOverlayCfg.style !== 'none' && (
              <AimOverlay overlay={aimOverlayCfg} />
            )}
          </>
        )}

        {/* From the lobby to the results: a menu or the end of a round must not lose the conversation. */}
        <LiveChatOverlay
          registerOnChat={registerOnChat}
          sendChat={sendChatToRoom}
          disabled={gameMenuOpen || adminPanelOpen || paused || editorOpen || !!bossIntro}
          raised={room.phase === 'results'}
          adminMessage={room.adminMessage}
          adminMessageSeq={room.adminMessageSeq}
        />

        <GameMenu
          open={gameMenuOpen && !paused && !editorOpen}
          onClose={() => setGameMenuOpen(false)}
          userId={joinOptions.userId}
          username={joinOptions.username}
          avatarUrl={joinOptions.avatarUrl}
          progression={gameProgression.progression}
          loading={gameProgression.loading}
          upgrading={gameProgression.upgrading}
          error={gameProgression.error}
          onUpgrade={(ability) => {
            void gameProgression.upgrade(ability).then(() => {
              connectionRef.current?.sendRefreshAbilities();
            });
          }}
          powers={gameProgression.powers}
        />

        {!paused && !editorOpen && (
          <LevelUpPopup
            event={gameProgression.levelUpEvent}
            onDismiss={gameProgression.dismissLevelUp}
          />
        )}

        <Scoreboard
          open={scoreboardOpen && !paused && !editorOpen}
          playersRef={playersRef}
          localSessionIdRef={localSessionRef}
          holdHint={formatBindKey(keyBindings.scoreboard)}
        />

        {isAdmin && (
          <AdminInGamePanel
            open={adminPanelOpen && !paused && !editorOpen}
            onClose={() => setAdminPanelOpen(false)}
            playersRef={playersRef}
            localSessionIdRef={localSessionRef}
            onKick={(sid) => connectionRef.current?.sendAdminKick(sid)}
            onMute={(sid, minutes) => connectionRef.current?.sendAdminMute(sid, minutes)}
            onBan={(sid) => connectionRef.current?.sendAdminBan(sid)}
          />
        )}

        {!paused && !editorOpen && !gameMenuOpen && gameProgression.hasUnspentPoints && (
          <div className="absolute top-3 right-16 pointer-events-auto z-[200]">
            <button
              onClick={() => setGameMenuOpen(true)}
              aria-label="Upgrade powers"
              title="Skill Points available — press M"
              className="w-11 h-11 rounded-xl shadow-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-2xl flex items-center justify-center animate-pulse"
            >
              +
            </button>
          </div>
        )}

        <PauseMenu
          open={paused && !editorOpen}
          isAdmin={isAdmin}
          onResume={resume}
          onOpenEditor={() => {
            setPaused(false);
            setEditorOpen(true);
          }}
          onToggleFullscreen={toggleFullscreen}
          onExit={onExit}
          onRestart={onRestart}
          showAbandon={
            !isTestPlay && simMode === 'competitive' && (room.phase === 'countdown' || room.phase === 'playing')
          }
          onAbandon={() => {
            connectionRef.current?.sendAbandonMatch();
            onExit();
          }}
          reportTargets={
            simMode === 'competitive' && !isTestPlay
              ? Array.from(playersRef.current.entries())
                  .filter(([id]) => id !== connectionRef.current?.sessionId)
                  .map(([sessionId, p]) => ({ sessionId, username: p.username }))
              : undefined
          }
          onReport={(payload) =>
            connectionRef.current?.sendReport(payload) ?? Promise.resolve({ ok: false, error: 'Not connected' })
          }
          matchSettings={matchSettings}
          onMatchSettingsChange={(next) => {
            const saved = savePlayerMatchSettings(next);
            setMatchSettings(saved);
            applyPlayerMatchAudio(saved);
            worldApiRef.current?.setBloomEnabled(saved.bloom);
            worldApiRef.current?.setGraphics(saved.graphics);
          }}
          pauseHint={formatBindKey(keyBindings.pause)}
        />

        {editorOpen && isAdmin && (
          <MapEditor
            isAdmin={isAdmin}
            initialMapId={liveMapLocalId ?? getActivePlayMapIdForMode(mode) ?? undefined}
            onClose={() => {
              setEditorOpen(false);
              setPaused(true);
            }}
          />
        )}

        {connectionError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 z-[300]">
            <div className="bg-slate-900 border border-red-500/30 rounded-2xl p-8 text-center max-w-md mx-4">
              <h3 className="text-2xl font-black text-red-400 mb-2">Connection Failed</h3>
              <p className="text-slate-400 mb-6">{connectionError}</p>
              <Button variant="destructive" onClick={onExit}>
                {onRestart ? 'Back to editor' : 'Back to Menu'}
              </Button>
            </div>
          </div>
        )}

        {!paused && !editorOpen && (
          <div className="absolute top-3 right-3 pointer-events-auto z-[200]">
            <Button
              variant="destructive"
              size="icon"
              className="w-11 h-11 rounded-xl shadow-lg cursor-pointer"
              onClick={() => setPaused(true)}
              aria-label="Pause"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        )}

        {!connectionError && connectionState === 'reconnecting' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[250] pointer-events-none">
            <div className="bg-amber-500/90 text-slate-950 text-sm font-bold px-4 py-1.5 rounded-full shadow-lg">
              Reconnecting to game server…
            </div>
          </div>
        )}

        {customMapLoadError && (
          <div
            role="alert"
            className="absolute top-14 left-1/2 -translate-x-1/2 z-[250] max-w-lg rounded-lg border border-amber-400/40 bg-slate-950/90 px-4 py-2 text-sm text-amber-100"
          >
            Custom map visuals failed to load: {customMapLoadError}
          </div>
        )}
      </MobilePlayGate>
    </div>
  );
}
