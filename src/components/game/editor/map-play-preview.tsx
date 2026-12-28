'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { weaponMuzzle } from '../entities/muzzle';
import { TestBots, type BotView } from './test-bots';
import { RecoilTracker } from '@shared/recoil-pattern';
import { scatterOffset, shotAccuracy } from '@shared/shot-accuracy';
import { pushBlocked } from '@shared/reactive-material';
import { getBurstEffectStatsByKey } from '@shared/power-definitions';
import { TestBotPanel } from './test-bot-panel';
import { TestPowerPanel } from './test-power-panel';
import { packWeaponUrl } from '@shared/weapon-pack';
import { placeScopeCamera, scopeLevels } from '../effects/scope';
import { SniperScope } from '../ui/sniper-scope';
import { CustomHud, defaultHudHints } from '../ui/custom-hud';
import { HUD_PRESETS, sanitizeHudSettings } from '../ui/hud-settings';
import { SprintParticles } from '../effects/sprint-particles';
import { PowerFx } from '../effects/power-fx';
import { PowerupFx } from '../effects/powerup-fx';
import { InspectCamera, inspectCameraOpts } from '../tps/inspect-camera';
import {
  SPEED_FOV_KICK,
  SPEED_OVERLAY_STYLE,
  createCameraLean,
  landingImpact,
  stepSpeedFx,
} from '../effects/speed-feel';
import { weaponIconModel } from '../ui/weapon-icon';
import { catalogWeaponLabel } from '@/lib/weapon-catalog';
import * as THREE from 'three';
import { setObjectInk } from '@/components/game/renderer/cel-shading';
import { renderLive } from '@/components/game/renderer/render-live';
import { Button } from '@/components/ui/button';
import { HubLoadingState } from '@/components/ui/hub-loading-state';
import { X } from 'lucide-react';
import type { MapDocument } from './map-document';
import {
  mapShopSkinsToPresets,
  testShopPresets,
  WeaponShop,
  type WeaponPreset,
  type WeaponSkinPreset,
} from '../ui/weapon-shop';
import { weaponAttachment, weaponFor } from './model-studio/weapon-list';
import { getMapGameMode, shopSkinsForMode } from './map-document';
import { defaultCombatForKind } from '@/lib/weapons';
import { BARE_HANDS, HANDS_ID, useWeaponSlots, WEAPON_SLOT_HINT } from '../ui/weapon-slots';
import { useConfirmLeave } from '../ui/use-confirm-leave';
import { GaitKeys, STICK_RUN_THRESHOLD } from '../input/gait';
import {
  ensureCombatSettings,
  ensurePlatformMotion,
  ensureSolidFx,
  DEFAULT_WEAPON_DEF,
  resolveWeaponHoldPose,
  type MapWeaponGrip,
  weaponDefAttachment,
  weaponIsGunOriented,
} from './map-document';
import type { SkinAttachment } from '@/lib/player-skins';
import {
  computeWeaponProcOffsets,
  createWeaponProcAnimState,
  resolveWeaponProcAnim,
  shotKickStrength,
} from '../entities/weapon-procedural-anim';
import { weaponSfxFamily } from '@shared/sound-events';
import { PLAYER_HEIGHT, PLAYER_RADIUS, resolveWallJumpEnabled } from '@shared/sim-constants';
import { isPlayerOverlappingObstacle } from '@shared/obstacle-hit';
import { emitPlaytest, runEntityPluginScripts } from '@/lib/engine/plugin-sdk';
import {
  HAMMER_SOLID_MODEL,
  ensureEnvironment,
  entityExportsAsPlatform,
  isHammerSolidEntity,
  isInvisibleMarkerKind,
  resolvePlayerBindings,
} from './map-document';
import { loadAnimatedPrefab, resolveModelSrc } from './model-scan';
import { AnimationDirector } from './animation-director';
import { SolidFxDirector } from './solid-fx-director';
import { ReactiveDirector } from './reactive-director';
import { ReactiveFx } from '../effects/reactive-fx';
import { ensureReactive } from './map-document';
import {
  configsFromFxPads,
  createSolidFxRuntime,
  distanceToFxPad,
  evaluateSolidFx,
} from '@shared/solid-fx';
import {
  applyTextureToObject,
  disposeClonedMaterials,
  disposeOwnedGeometry,
  markOwnsGpuResources,
  plantLocalFeet,
  resolveEntityTextureRepeat,
  retileEntityTexture,
  shouldHideEntityInPlay,
} from './editor-mesh';
import {
  applyAuthoredEnvironment,
  SUN_HOME,
  applyEntityOpacity,
  applyEntityColor,
  applyEntityGlow,
  applyEntitySurfaceStyle,
  tickEntityGlow,
  tickSpinHazardVisual,
  makeAuthoredLight,
  makeGameplayFallback,
  shouldUseGameplayFallback,
} from './map-scene-visuals';
import { tickAmbientMotion } from './ambient-fx';
import { batchStaticScenery, isStaticScenery, mentionedStrings, type StaticBatch } from '../renderer/static-batch';
import { makeHammerSolidObject, defaultSizeForHammer, type HammerPrimitive } from './hammer-shapes';
import { DualJoystick } from '../input/dual-joystick';
import { JoystickOverlay } from '../ui/joystick-overlay';
import { detectTouchDevice } from '../utils/constants';
import {
  playSound,
  preloadSoundboard,
  applyPlayerMatchAudio,
  setMusicDuck,
  playIngameMusic,
  stopIngameMusic,
} from '../effects/soundboard';
import { pendingImpactCue } from '../effects/impact-sfx';
import { DamageNumberFx } from '../effects/damage-numbers';
import { playMoveSfx, playTrapHitSfx, playWeaponFireSfx, playWeaponReloadSfx, supportPadKind } from '../effects/weapon-sfx';
import { MovementSounds } from '../effects/movement-sfx';
import { PauseMenu, useGameFullscreen } from '../ui/pause-menu';
import { effectivePixelRatio, loadEditorPreferences } from './editor-preferences';
import {
  loadPlayerMatchSettings,
  savePlayerMatchSettings,
  type PlayerMatchSettings,
} from '../player-match-settings';
import {
  createSimScratch,
  invalidatePadSpatialCache,
  simToThree,
  stepPlatformer,
  type SimBody,
  type SimPad,
  type SimPhysicsOpts,
} from '@/lib/platformer-sim';
import { weighted } from '@shared/weighted-physics';
import { packDefFor, weaponKick as recoilScale } from '@shared/weapon-weight';
import { advanceMovingPads, applyPadCarry, movingPlatformU } from '@shared/moving-platform';
import {
  applyGhostPose,
  createGhostMesh,
  sampleGhostAt,
} from './ghost-replay';
import type { GhostSample } from '@/lib/ghost-core';
import {
  mapDocSpawnPoints,
  mapDocToSimActions,
  mapDocToSimButtons,
  mapDocToSimFinishes,
  mapDocToSimHazards,
  mapDocToSimPlatforms,
  mapDocToSimTeleports,
  mapDocToWorldBounds,
  prepareDocForPlayTest,
  getActivePlayMapIdForMode,
  mapDocTriggerZones,
} from './prefab-storage';
import { sanitizeTriggerZone, TriggerZoneState, type TriggerZoneDef } from '@shared/trigger-zone';
import { loadMapPlayable } from './map-storage';
import { loadPlayerAvatar, getMapPlayerAvatar, fitAvatarLikeEditor, avatarAuthoredScale } from './player-avatar';
import { applyTeamTint } from '@/lib/premium-skin-config';
import { assignCompetitiveColor, BODY_COLOR_RED, BODY_COLOR_BLUE } from '@/lib/body-colors';
import { updateFollowCamera } from '../renderer/three-world';
import { ScreenFx } from '../effects/screen-fx';
import { createBloomComposer } from '../renderer/bloom-composer';
import { registerParity } from '../renderer/parity-snapshot';
import { applySkinAttachments, tickSkinAttachments, weaponSwayAngles } from './skin-attachments';
import { PlayerAnimController } from '../entities/player-anim-controller';
import { ThreeCharacter } from '../entities/three-character';
import { GroundMotion } from '../entities/player-anim-select';
import {
  DRAWN_LINGER_MS,
  gripFor,
  mapStanceFor,
  prepareHeldWeapon,
  type WeaponGrip,
} from '../entities/weapon-grip';
import type { WeaponStance } from '@shared/weapon-stance';
import { applyArmsOnlyMeshVisibility } from '../entities/arms-only';
import {
  findWeaponAttachment,
  resolveWeaponCombat,
} from '@/lib/weapons';
import { Crosshair, kickCrosshair } from '../ui/crosshair';
import { HitMarker } from '../ui/hit-marker';
import { DamageFlash } from '../ui/damage-flash';
import { ImpactLines, type ImpactKind } from '../ui/impact-lines';
import { hitPower } from '../effects/anime-fx';
import { ShotFx } from '../entities/shot-fx';
import {
  activateAbility,
  tickActiveAbilityTimers,
  consumeSlamImpact,
  isFlyActive,
  isBerserkActive,
  isUnlimitedAmmoActive,
  isInvisibleActive,
  defaultAbilityHostState,
  type AbilityHost,
} from '@shared/active-abilities';
import {
  getActivePowerDefinitions,
  applyDynamicPowerDefinitions,
  getAbilitySlotKind,
  getEnergyCostForAbility,
  getCooldownForAbility,
  type AbilitySlotKind,
} from '@shared/power-definitions';
import { AbilityRingIcon } from '../ui/ability-hud';
import { getKeyBindings } from '@/lib/key-bindings-config';
import {
  applyPowerupPhys,
  getAllPowerupDefs,
  powerupKind,
  setPowerupDefs,
  type PowerupDef,
  type PowerupHost,
} from '@shared/powerups';
import { LocalPowerups } from '@/lib/powerup-local';
import { PowerupHud } from '@/components/game/ui/powerup-hud';
import { PowerupTrails } from '@/components/game/effects/powerup-trail';
import { getMyPowerups } from '@/lib/powerup-actions';
import { guardCtrlBinding } from '@/lib/ctrl-bind-guard';
import { canonicalBindKey, DEFAULT_KEY_BINDINGS, eventMatchesBind, formatBindKey, keyBindToCodes, mouseButtonFromBind, type KeyBindAction } from '@shared/key-bindings';
import { customMoveSoundKey } from '@shared/custom-moves';

const ABILITY_UI_FIELDS: Record<AbilitySlotKind, { endsAt: string; cooldownEndsAt: string }> = {
  visibility: { endsAt: 'visibilityEndsAt', cooldownEndsAt: 'visibilityCooldownEndsAt' },
  fly: { endsAt: 'flyEndsAt', cooldownEndsAt: 'flyCooldownEndsAt' },
  berserk: { endsAt: 'berserkEndsAt', cooldownEndsAt: 'berserkCooldownEndsAt' },
  bullet: { endsAt: 'bulletEndsAt', cooldownEndsAt: 'bulletCooldownEndsAt' },
  hook: { endsAt: 'hookEndsAt', cooldownEndsAt: 'hookCooldownEndsAt' },
  backflip: { endsAt: 'backflipEndsAt', cooldownEndsAt: 'backflipCooldownEndsAt' },
  thunder: { endsAt: 'thunderEndsAt', cooldownEndsAt: 'thunderCooldownEndsAt' },
  slam: { endsAt: 'slamEndsAt', cooldownEndsAt: 'slamCooldownEndsAt' },
};
import {
  mouseSensRadians,
  resolvePlatformTpsView,
  sanitizeTpsView,
  type TpsViewSettings,
} from '../tps/tps-view-settings';
import {
  AIM_TURN_SPEED,
  MOVE_TURN_SPEED,
  computeLocomotionFacingYaw,
  stepBodyYaw,
} from '../tps/locomotion-facing';

const SHOW_COLLISION_DEBUG = false;

function findWeaponHolder(root: THREE.Object3D): THREE.Object3D | null {
  const hits: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData?.isWeaponSkin) hits.push(o);
  });
  return hits[0] ?? null;
}

function applyWeaponSlotPose(
  root: THREE.Object3D,
  position: [number, number, number],
  rotation: [number, number, number],
  scale: [number, number, number]
) {
  const holder = findWeaponHolder(root);
  if (!holder) return;
  holder.position.set(...position);
  const mesh =
    holder.children[0] && !holder.children[0].userData?.isWeaponSkin
      ? holder.children[0]
      : holder;
  mesh.rotation.set(
    THREE.MathUtils.degToRad(rotation[0]),
    THREE.MathUtils.degToRad(rotation[1]),
    THREE.MathUtils.degToRad(rotation[2])
  );
  mesh.scale.set(...scale);
}

function addCollisionPadMeshes(scene: THREE.Scene, pads: SimPad[]) {
  const group = new THREE.Group();
  group.name = '__play_pads__';
  for (const pad of pads) {
    const h = Math.max(0.18, pad.height ?? 0.25);
    const [tx, ty, tz] = simToThree(pad.x, pad.y, pad.z);
    // sim width → Three Z, sim depth → Three X; pad.z is the standable top
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(pad.depth, h, pad.width),
      new THREE.MeshStandardMaterial({
        color:
          pad.kind === 'jumpPad'
            ? 0xf59e0b
            : pad.kind === 'checkpoint'
              ? 0x34d399
              : pad.kind === 'finish'
                ? 0xfbbf24
                : 0x4b6b8a,
        roughness: 0.85,
        metalness: 0.05,
        transparent: true,
        opacity: 0.92,
      })
    );
    mesh.position.set(tx, ty - h * 0.5, tz);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  scene.add(group);
  return group;
}

/**
 * Wireframe of every collision pad the physics actually uses (not the mesh).
 * Red = blocking volume, green = stand-on surface (topOnly), amber = jump pad.
 * This is the tool for diagnosing "invisible wall" / "hovering": if a red box
 * floats where there is no mesh, or the green plane sits above the floor, the
 * collision does not match the visual. Sloped pads are drawn flat at their
 * centre height.
 */
function addCollisionWireframes(scene: THREE.Scene, pads: SimPad[], visible: boolean) {
  const group = new THREE.Group();
  group.name = '__play_collision_wire__';
  group.visible = visible;
  for (const pad of pads) {
    const topOnly = Boolean((pad as { topOnly?: boolean }).topOnly);
    const h = Math.max(0.02, pad.height ?? 0.25);
    const [tx, ty, tz] = simToThree(pad.x, pad.y, pad.z);
    const geo = new THREE.BoxGeometry(Math.max(0.02, pad.depth), h, Math.max(0.02, pad.width));
    const color =
      pad.kind === 'jumpPad' ? 0xf59e0b : topOnly ? 0x34d399 : 0xef4444;
    const line = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 })
    );
    geo.dispose();
    line.renderOrder = 999;
    line.position.set(tx, ty - h * 0.5, tz);
    line.rotation.y = (pad as { rotYaw?: number }).rotYaw ?? 0;
    group.add(line);
  }
  scene.add(group);
  return group;
}

function placeholderForEntity(ent: MapDocument['entities'][number]): THREE.Object3D {
  return (
    makeGameplayFallback(ent) ??
    (() => {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({
          color: ent.color ? new THREE.Color(ent.color) : 0x888888,
        })
      );
      box.position.y = 0.5;
      return box;
    })()
  );
}

function shouldUsePlaceholder(
  ent: MapDocument['entities'][number],
  reason: 'missing-model' | 'load-failed'
): boolean {
  if (isInvisibleMarkerKind(ent.kind)) return false;
  return shouldUseGameplayFallback(ent, reason);
}

function snapBodyToPads(body: SimBody, pads: SimPad[]) {
  if (!pads.length) return;
  let best: SimPad | null = null;
  let bestDist = Infinity;
  for (const pad of pads) {
    if ((pad.doorControlled && pad.open) || pad.fxHidden) continue;
    const dx = body.x - pad.x;
    const dy = body.y - pad.y;
    const planar = Math.hypot(dx, dy);
    const halfW = pad.width / 2 + 0.5;
    const halfD = pad.depth / 2 + 0.5;
    if (Math.abs(dx) > halfW || Math.abs(dy) > halfD) {
      if (planar < bestDist) {
        bestDist = planar;
        best = pad;
      }
      continue;
    }
    body.z = pad.z;
    body.vz = 0;
    body.isGrounded = true;
    return;
  }
  if (best) {
    body.x = best.x;
    body.y = best.y;
    body.z = best.z;
    body.vz = 0;
    body.isGrounded = true;
  }
}

/**
 * Play Test uses the same pad export + platformer step as Deathrun match.
 * Camera is Fortnite-style TPS: body visible, screen-center crosshair = aim.
 */
export function MapPlayPreview({
  doc,
  onClose,
  embedded = false,
  tpsViewOverride,
  previewSkins = true,
  mapId,
  playTestRole,
}: {
  doc: MapDocument;
  onClose?: () => void;
  embedded?: boolean;
  tpsViewOverride?: TpsViewSettings | null;
  previewSkins?: boolean;
  /** Stable id for ghost WR (local or cloud map id). */
  mapId?: string;
  /** Which spawn to test from — Deathrun runner/trapper, Competitive team A/B.
   * Falls back to the runner/default spawn when omitted (Horde has no roles). */
  playTestRole?: 'runner' | 'trapper' | 'team_a' | 'team_b';
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const [matchSettings, setMatchSettings] = useState<PlayerMatchSettings>(() => loadPlayerMatchSettings());
  const { masterVolume, sfxVolume, musicVolume } = matchSettings;
  const matchSettingsRef = useRef(matchSettings);
  matchSettingsRef.current = matchSettings;
  const { toggle: toggleFullscreen } = useGameFullscreen(shellRef, false);
  useEffect(() => {
    emitPlaytest('ready', { mapId });
    return () => emitPlaytest('exit', { mapId });
  }, [mapId]);
  const joystickRef = useRef<DualJoystick | null>(null);
  const playMode = getMapGameMode(doc);
  const shopMode =
    playTestRole === 'team_a' || playTestRole === 'team_b'
      ? 'competitive'
      : playTestRole
        ? 'deathrun'
        : 'horde';
  // Test armory (I): any weapon or skin, free, swapped on the spot.
  const [shopOpen, setShopOpen] = useState(false);
  // Practice bots (N): spawn a target or an opponent with any weapon.
  const [botMenuOpen, setBotMenuOpen] = useState(false);
  const [testBots, setTestBots] = useState<TestBots | null>(null);
  const spawnBotRef = useRef<((weaponId: string, aggressive: boolean) => void) | null>(null);
  const botMenuWasOpen = useRef(false);
  useEffect(() => {
    if (botMenuOpen && document.pointerLockElement) document.exitPointerLock?.();
    botMenuWasOpen.current = botMenuOpen;
  }, [botMenuOpen]);
  const shopOpenRef = useRef(false);
  shopOpenRef.current = shopOpen;
  const [testWeapon, setTestWeapon] = useState<{ id?: string; skinId?: string }>({});
  /** What the weapon panel pictures. */
  const [hudWeapon, setHudWeapon] = useState<{ name: string; model: string; texture?: string } | null>(null);
  const armoryRef = useRef<{
    weapon: (preset: WeaponPreset) => Promise<void>;
    skin: (skin: WeaponSkinPreset) => Promise<void>;
  } | null>(null);
  const testWeaponIdRef = useRef<string | undefined>(undefined);
  testWeaponIdRef.current = testWeapon.id;
  useWeaponSlots({
    enabled: !embedded,
    items: () =>
      pausedRef.current || shopOpenRef.current ? [] : [...testShopPresets(doc, shopMode), BARE_HANDS],
    currentId: () => testWeaponIdRef.current,
    equip: (preset) => void armoryRef.current?.weapon(preset),
    taken: () => [
      ...Object.values(bindingsRef.current).flatMap(keyBindToCodes),
      ...(doc.customMoves ?? []).flatMap((m) => keyBindToCodes(m.key)),
    ],
  });
  useConfirmLeave(!embedded);
  const shopWasOpen = useRef(false);
  useEffect(() => {
    if (shopOpen) {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } else if (shopWasOpen.current && !pausedRef.current) {
      hostRef.current?.requestPointerLock?.()?.catch?.(() => {});
    }
    shopWasOpen.current = shopOpen;
  }, [shopOpen]);
  // Admin-configured global scheme (Map Editor → Controls) — same source
  // live matches use (kilrun-engine.tsx), so Play Test never drifts.
  // Defaults apply until the async fetch resolves.
  const [bindings, setBindings] = useState<Record<KeyBindAction, string>>(DEFAULT_KEY_BINDINGS);
  const bindingsRef = useRef<Record<KeyBindAction, string>>(DEFAULT_KEY_BINDINGS);
  bindingsRef.current = bindings;
  useEffect(() => {
    let cancelled = false;
    getKeyBindings()
      .then((b) => {
        if (!cancelled) setBindings(b);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    applyPlayerMatchAudio({ masterVolume, sfxVolume, musicVolume });
  }, [masterVolume, sfxVolume, musicVolume]);

  useEffect(() => {
    setMusicDuck(paused ? 0.22 : 1);
    return () => setMusicDuck(1);
  }, [paused]);

  useEffect(() => {
    if (paused && document.pointerLockElement) document.exitPointerLock?.();
  }, [paused]);
  const physOpts = useMemo<SimPhysicsOpts>(() => {
    const cs = ensureCombatSettings(doc);
    return {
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
      customMoves: doc.customMoves,
    };
  }, [doc]);
  const physOptsRef = useRef(physOpts);
  physOptsRef.current = physOpts;
  const resolvedTps = useMemo(() => {
    if (tpsViewOverride) return sanitizeTpsView(tpsViewOverride);
    const deathrunId = getActivePlayMapIdForMode('deathrun');
    const deathrunDoc = deathrunId ? loadMapPlayable(deathrunId) : null;
    return resolvePlatformTpsView({
      modeMapOverride: doc.tpsView as TpsViewSettings | null | undefined,
      deathrunMapOverride: deathrunDoc?.tpsView ?? null,
    });
  }, [doc.tpsView, tpsViewOverride]);
  const tpsRef = useRef<TpsViewSettings>(resolvedTps);
  const onCloseRef = useRef(onClose);
  const [hp, setHp] = useState(100);
  const [zoneMsg, setZoneMsg] = useState<string | null>(null);
  const [impact, setImpact] = useState<{ token: number; kind: ImpactKind; strength: number }>({ token: 0, kind: 'heavy', strength: 0 });
  const [hitMarker, setHitMarker] = useState<{ token: number; kind: 'player' | 'monster' }>({ token: 0, kind: 'player' });
  const [powerupNet, setPowerupNet] = useState<ReturnType<LocalPowerups['asNet']> | null>(null);
  // Power-up picker (P): five slots and a trail, free to swap while testing.
  const [powerMenuOpen, setPowerMenuOpen] = useState(false);
  const [powerDefs, setPowerDefs] = useState<PowerupDef[]>([]);
  const [powerSlugs, setPowerSlugs] = useState<string[]>(['', '', '', '', '']);
  const [powerTrail, setPowerTrail] = useState('');
  const applyPowersRef = useRef<((slugs: string[], trail: string) => void) | null>(null);
  const resetPowersRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (powerMenuOpen && document.pointerLockElement) document.exitPointerLock?.();
  }, [powerMenuOpen]);
  const [ammoUi, setAmmoUi] = useState('');
  const [energyUi, setEnergyUi] = useState(100);
  // The map's own HUD design, or the live game's look when it has none.
  const hudDesign = useMemo(() => {
    const settings = sanitizeHudSettings(doc.hudSettings);
    return settings.enabled ? settings : { enabled: true, elements: HUD_PRESETS[0]!.build() };
  }, [doc.hudSettings]);
  const [playSeconds, setPlaySeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setPlaySeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [abilityUi, setAbilityUi] = useState(() => defaultAbilityHostState());
  // Live text readout of player Z vs. the nearest collision pad's top —
  // lets you SEE the exact sink/float amount on screen (e.g. "legs inside
  // the mesh") without needing DevTools open. Remove once collision
  // accuracy issues are resolved.
  const [debugHud, setDebugHud] = useState('');
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(true);
  const [autoStartNote, setAutoStartNote] = useState(false);
  const [tpsHud, setTpsHud] = useState<TpsViewSettings>(() => resolvedTps);
  const [aimingHud, setAimingHud] = useState(false);
  /** Sniper zoom step: 0 = not scoped. */
  const [scopeHud, setScopeHud] = useState(0);
  const chargeRef = useRef<HTMLDivElement>(null);
  const [showGhost, setShowGhost] = useState(true);
  const [ghostLabel, setGhostLabel] = useState<string | null>(null);
  const [ghostResult, setGhostResult] = useState<string | null>(null);
  const isTouch = typeof window !== 'undefined' && detectTouchDevice();
  const showGhostRef = useRef(showGhost);
  showGhostRef.current = showGhost;

  useEffect(() => {
    tpsRef.current = resolvedTps;
    setTpsHud(resolvedTps);
  }, [resolvedTps]);

  // Hydrate the shared power-definitions registry with live (admin-tuned)
  // data once, so Play Test's power activations use the same numbers a real
  // match would instead of the static fallback defaults. Best-effort — the
  // static fallback (already loaded at module init) covers powers fine if
  // this fetch fails.
  useEffect(() => {
    let cancelled = false;
    import('@/lib/game-progression-client')
      .then(({ fetchPowerDefinitionsForMenu }) => fetchPowerDefinitionsForMenu())
      .then((records) => {
        if (!cancelled && Array.isArray(records) && records.length > 0) {
          applyDynamicPowerDefinitions(records);
        }
      })
      .catch(() => {
        /* keep static fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    preloadSoundboard();
    playIngameMusic();
    setHp(100);
    setFinished(false);
    setLoading(true);
    setAutoStartNote(false);
    setAimingHud(false);
    setScopeHud(0);
    setGhostLabel(null);
    setGhostResult(null);

    const prepared = prepareDocForPlayTest(doc);
    const playDoc = prepared.doc;
    if (prepared.autoStart) setAutoStartNote(true);

    const initialTps = tpsRef.current;
    setTpsHud(initialTps);

    let disposed = false;
    const scene = new THREE.Scene();
    const env = ensureEnvironment(playDoc);

    // near/far match createThreeWorld's live-engine camera (three-world.ts)
    // so Play Test's close-clip and fog/far cutoff preview what live
    // actually looks like instead of a slightly different render volume.
    const camera = new THREE.PerspectiveCamera(initialTps.camera.fov, 1, 0.15, 220);
    const pads = mapDocToSimPlatforms(playDoc).map((p, i) => ({
      ...p,
      id: p.entityId || `pad_${i}`,
      homeX: p.x,
      homeY: p.y,
      homeZ: p.z,
      open: false,
      fxHidden: !!(p.fx?.enabled && p.fx.mode === 'appear'),
      fxProgress: p.fx?.enabled && p.fx.mode === 'appear' ? 0 : 1,
    }));
    const fxConfigs = configsFromFxPads(pads);
    for (const ent of playDoc.entities) {
      if (!ent.solidFx?.enabled) continue;
      fxConfigs.set(ent.id, ensureSolidFx(ent));
    }
    const fxRuntimes = new Map(
      [...fxConfigs.keys()].map((id) => [id, createSolidFxRuntime()])
    );
    const fxWorldBox = new THREE.Box3();
    const fxWorldNear = new THREE.Box3();
    const fxWorldPt = new THREE.Vector3();
    const fxWorldChest = new THREE.Vector3();
    const fxWorldAvatar = new THREE.Vector3();
    const buttons = mapDocToSimButtons(playDoc);
    const actions = mapDocToSimActions(playDoc);
    const lastZonePressAt = new Map<string, number>();
    const armedUntil = new Map<string, number>();
    if (SHOW_COLLISION_DEBUG) {
      // eslint-disable-next-line no-console
      console.table(
        pads.map((p) => ({
          id: p.id,
          kind: p.kind,
          x: +p.x.toFixed(2),
          y: +p.y.toFixed(2),
          z: +p.z.toFixed(2),
          width: +p.width.toFixed(2),
          depth: +p.depth.toFixed(2),
          height: +(p.height ?? 0).toFixed(2),
        }))
      );
    }
    const finishes = mapDocToSimFinishes(playDoc);
    const hazards = mapDocToSimHazards(playDoc);
    const teleports = mapDocToSimTeleports(playDoc);
    const bounds = mapDocToWorldBounds(playDoc, pads, finishes);
    const spawnPoints = mapDocSpawnPoints(playDoc);
    const roleSpawn =
      playTestRole === 'trapper'
        ? spawnPoints.trapper
        : playTestRole === 'team_a'
          ? spawnPoints.teamA
          : playTestRole === 'team_b'
            ? spawnPoints.teamB
            : null;
    // Fall back to the runner/default spawn if the chosen role has no
    // dedicated spawn placed on this map yet — never a hard failure.
    const spawn = roleSpawn ?? spawnPoints.runner;
    const teleportCooldownUntil = new Map<string, number>();
    // Mirrors DeathrunRoom's obstacleTimers: an ms-in-current-phase counter
    // driven by fixed sim dt (not wall clock), so a hazard flips on/off at
    // the same simulated moment in Play Test as it does in the live match —
    // wall-clock timing would drift out of sync with match-time-driven
    // systems (moving platforms, matchElapsedMs-based ghost sampling) any
    // time a frame hitches.
    const hazardTimers = new Map<string, number>();
    const hazardActive = new Map<string, boolean>();
    for (const h of hazards) {
      if (h.alwaysActive || h.buttonControlled) continue;
      hazardTimers.set(h.id, 0);
      hazardActive.set(h.id, false);
    }

    const body: SimBody = {
      x: spawn?.x ?? 0,
      y: spawn?.y ?? 0,
      z: spawn?.z ?? 0,
      vz: 0,
      isGrounded: true,
      energy: 100,
    };
    snapBodyToPads(body, pads);
    // Shop power-ups: the player's equipped slots, free to use here (nothing is
    // spent or saved in Play Test) and run through the same shared maths as live.
    const localPowerups = new LocalPowerups();
    const powerupTrails = new PowerupTrails(scene);
    const trailAnchor = new THREE.Vector3();
    let powerupsDisposed = false;
    const powerupWasDown = [false, false, false, false, false];
    let lastTrailAt = performance.now();
    // Five slots at a time with plenty of copies, like a full live loadout.
    const applyPowers = (slugs: string[], trail: string) => {
      const slots = slugs
        .map((slug, slot) => ({ slot, slug, qty: 5 }))
        .filter((s) => s.slug);
      localPowerups.load(slots, trail);
      localPowerups.startRound(Date.now());
      setPowerSlugs([0, 1, 2, 3, 4].map((i) => slugs[i] ?? ''));
      setPowerTrail(trail);
      setPowerupNet(localPowerups.asNet());
    };
    applyPowersRef.current = applyPowers;
    resetPowersRef.current = () => {
      const slugs = [0, 1, 2, 3, 4].map((i) => localPowerups.slots.find((s) => s.slot === i)?.slug ?? '');
      applyPowers(slugs, localPowerups.trail);
    };
    const startPowers = (owned: { slot: number | null; slug: string }[]) => {
      setPowerDefs(getAllPowerupDefs());
      const slugs = ['', '', '', '', ''];
      owned.forEach((o) => {
        if (o.slot != null && o.slot >= 0 && o.slot < 5) slugs[o.slot] = o.slug;
      });
      // Nothing equipped (or not signed in): hand over the first five powers.
      if (!slugs.some(Boolean)) {
        getAllPowerupDefs()
          .filter((d) => powerupKind(d) !== 'cosmetic')
          .slice(0, 5)
          .forEach((d, i) => (slugs[i] = d.slug));
      }
      applyPowers(slugs, owned.find((o) => o.slot === 5)?.slug ?? '');
    };
    getMyPowerups()
      .then(({ defs, inventory }) => {
        if (powerupsDisposed) return;
        setPowerupDefs(defs);
        startPowers(inventory.owned);
      })
      .catch(() => {
        if (!powerupsDisposed) startPowers([]);
      });
    // Fixed-timestep interpolation state (see FIXED_DT / accumulator below):
    // the pose from the tick BEFORE the most recently completed one, so the
    // render can smoothly blend between two known simulated poses instead of
    // snapping straight to `body` — which only actually moves once per 30Hz
    // physics tick and reads as a stutter/slideshow on higher-refresh
    // displays, worse the faster you move (sprint covers more distance per
    // stuck-then-jump step).
    let lastDebugAt = 0;
    let prevSimX = body.x;
    let prevSimY = body.y;
    let prevSimZ = body.z;

    {
      const [sx, sy, sz] = simToThree(body.x, body.y, body.z);
      camera.position.set(sx, sy + 6.5, sz - 9);
      camera.lookAt(sx, sy + 1.1, sz);
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    const edPrefs = loadEditorPreferences();
    renderer.setPixelRatio(effectivePixelRatio(edPrefs, devicePixelRatio));
    renderer.shadowMap.enabled = edPrefs.shadows;
    // PCFSoftShadowMap is deprecated in this three.js version — the renderer
    // already silently substitutes PCFShadowMap for it (with a console
    // warning every frame setup). Request PCFShadowMap directly: identical
    // rendered result, no warning.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    host.appendChild(renderer.domElement);
    Object.assign(renderer.domElement.style, { width: '100%', height: '100%', display: 'block' });

    const damageFx = new DamageNumberFx(host);
    const screenFx = new ScreenFx(host);

    const bloom = createBloomComposer(renderer, scene, camera);

    const ambient = new THREE.AmbientLight(0xffffff, env.ambientIntensity ?? 0.55);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff2d6, env.sunIntensity ?? 1.15);
    sun.position.set(10, 22, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    // Without a bias, a 2048px map spread over a 90-unit shadow frustum is
    // coarse enough (~0.044 world units/texel) that large flat surfaces
    // self-shadow into visible banding/striping ("shadow acne") — exactly
    // what large flat prop faces (walls, archways) showed. normalBias offsets
    // the shadow sample along the surface normal rather than view depth, so
    // it doesn't introduce the peter-panning (shadow detaching from its
    // caster) a plain depth bias this large would.
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.045;
    scene.add(sun);
    // Bots wear the same body as the player: the map's player avatar and its skins.
    const bots = new TestBots(
      () =>
        new ThreeCharacter('Bot', false, {
          avatarEntity: avatarEntity ? { ...avatarEntity, playerSkins: undefined } : undefined,
          equippedSkins:
            previewSkins && avatarEntity?.playerSkins?.length
              ? avatarEntity.playerSkins.filter((a) => a.slot !== 'weapon')
              : [],
          customMoves: playDoc.customMoves,
          weaponGrips: playDoc.weaponGrips,
        }) as unknown as BotView
    );
    scene.add(bots.group);
    setTestBots(bots);
    spawnBotRef.current = (weaponId, aggressive) => {
      const at = new THREE.Vector3(playerPos.x + Math.sin(yaw) * 6, playerPos.y, playerPos.z + Math.cos(yaw) * 6);
      bots.spawn(at, yaw + Math.PI, weaponId, aggressive);
    };
    const hemi = new THREE.HemisphereLight(0x88aacc, 0x1a2740, 0.45);
    scene.add(hemi);

    // Match editor floor semantics (grid/solid/water/void) — no fake opaque plane over void.
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({
        color: env.floorColor || '#1a2740',
        roughness: 1,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    markOwnsGpuResources(floor);
    scene.add(floor);

    const envHandle = applyAuthoredEnvironment(scene, env, {
      lights: { ambient, sun, hemi },
      floorMesh: floor,
      sound: true,
      sunHome: SUN_HOME,
      // Cap fog only for non-void floors so World-tab void fog/shadow settings
      // still match the editor. Non-void playtest keeps a lighter fog for
      // readability on dense maps.
      maxFogDensity: env.floor === 'void' ? undefined : 0.014,
    });

    const unregisterParity = registerParity({ label: 'play-test', renderer, scene, camera, ambient, sun, hemi, tps: () => tpsRef.current });
    // Collision pads are sim-only; enable this when debugging exported platform volumes.
    if (SHOW_COLLISION_DEBUG) addCollisionPadMeshes(scene, pads);
    // Wireframes are built once (cheap) and toggled with F9 or the saved
    // "Show collision while testing" preference.
    const collisionWire = addCollisionWireframes(scene, pads, edPrefs.playTestShowCollision);

    const director = new AnimationDirector();
    const solidFxDirector = new SolidFxDirector();
    const roots = new Map<string, THREE.Object3D>();
    // Reaction materials: props that break, explode, burn or move when shot or touched.
    const reactiveFx = new ReactiveFx(scene);
    const simFeet = () => {
      const [fx, fy, fz] = simToThree(body.x, body.y, body.z);
      return new THREE.Vector3(fx, fy, fz);
    };
    const reactiveDir = new ReactiveDirector({
      fx: reactiveFx,
      playerPos: simFeet,
      damagePlayer: (n) => {
        if (hpLocal <= 0 || isBerserkActive(abilityHost, Date.now())) return;
        hpLocal = Math.max(0, hpLocal - n);
        setHp(hpLocal);
      },
      knockPlayer: (from, force) => {
        const at = simFeet();
        const dx = at.x - from.x;
        const dz = at.z - from.z;
        const len = Math.hypot(dx, dz) || 1;
        // Sim x = three z, sim y = three x.
        scratch.velX += (dz / len) * force;
        scratch.velY += (dx / len) * force;
        body.vz = Math.max(body.vz, force * 0.55);
        body.isGrounded = false;
      },
      damageBotsNear: (center, radius, damage, _force) => {
        const nowB = performance.now();
        for (const info of bots.snapshot()) {
          if (info.dead) continue;
          const at = bots.positionOf(info.id);
          if (!at) continue;
          const d = at.distanceTo(center);
          if (d >= radius) continue;
          const dealt = _force > 0 ? Math.max(1, damage * (1 - d / radius) * 1.2) : damage;
          const died = bots.damage(info.id, dealt, nowB);
          damageFx.spawn(at.z, at.x, at.y + 1.5, dealt, 'player');
          if (died) playSound('player_death', { volume: 0.7 });
        }
      },
      setPassThrough: (id, on) => {
        for (const p of pads) if (p.entityId === id) p.fxHidden = on;
        invalidatePadSpatialCache();
      },
      movePads: (id, dx, dz) => {
        // Sim x = three z, sim y = three x.
        const mine = pads
          .filter((p) => p.entityId === id)
          .map((p) => ({ ...p, height: p.height ?? 0.2 }));
        const others = pads
          .filter((p) => p.entityId !== id && !p.topOnly && !p.fxHidden)
          .map((p) => ({ ...p, height: p.height ?? 0.2 }));
        if (pushBlocked(mine, dz, dx, others, id)) return false;
        for (const p of pads) {
          if (p.entityId !== id) continue;
          p.x += dz;
          p.y += dx;
        }
        invalidatePadSpatialCache();
        return true;
      },
      setCollidable: (root, on) => {
        const i = cameraCollidables.indexOf(root);
        if (!on && i >= 0) cameraCollidables.splice(i, 1);
        else if (on && i < 0) cameraCollidables.push(root);
      },
      playSound: (key) => playSound(key, { volume: 0.8 }),
    });
    // TPS camera wall-avoidance raycast target list (see updateFollowCamera's
    // `collidables` option) — built once after entity placement finishes
    // below, filtered to genuinely solid entities only.
    let cameraCollidables: THREE.Object3D[] = [];
    let sceneryBatch: StaticBatch | null = null;
    const motionVisual = new Map<
      string,
      {
        rest: [number, number, number];
        offset: [number, number, number];
        periodMs: number;
        phaseMs: number;
      }
    >();
    const ghostMesh = createGhostMesh();
    markOwnsGpuResources(ghostMesh);
    scene.add(ghostMesh);
    let wrSamples: GhostSample[] = [];
    const recordedSamples: GhostSample[] = [];
    let lastGhostSampleAt = 0;
    let ghostSubmitted = false;
    let matchElapsedMs = 0;
    let playerRoot: THREE.Object3D | null = null;
    let playerId: string | null = null;
    let playerBaseScale: [number, number, number] = [1, 1, 1];
    let berserkGrowth = 1;
    let bodyYaw = 0;
    const mouseButtons = new Set<number>();
    let aimHeldUi = false;
    let hpLocal = 100;
    // Trigger zones: the same rules the game server runs, applied to the one local player.
    const zoneDefs = mapDocTriggerZones(playDoc)
      .map((z, i) => sanitizeTriggerZone(z, i))
      .filter((z): z is TriggerZoneDef => !!z);
    const zoneState = new TriggerZoneState();
    const zoneBoost = { speed: 1, jump: 1, speedUntil: 0, jumpUntil: 0 };
    let zoneMsgTimer = 0;
    // Set every frame inside the powers block below, read by the void-fall
    // check further down (out of that block's scope) so Fly's free-form
    // descent doesn't trip the "fell off the map" handler.
    let flyActiveNow = false;
    const lastDamageAt = new Map<string, number>();

    // Powers (visibility/fly/hook/berserk/bullet/thunder/backflip-dash) —
    // Play Test intentionally treats every power as unlocked at max level
    // (no real account/skill-tree context here) so a map author can freely
    // test all of them, per product decision. Shares the exact same
    // activation/cooldown/effect logic as live matches via
    // shared/active-abilities.ts — only the "host" object differs (plain
    // object here vs. the Colyseus PlayerState schema in a real match).
    const abilityHost: AbilityHost = {
      isAlive: true,
      hasFinished: false,
      energy: 100,
      x: 0,
      y: 0,
      z: 0,
      vz: 0,
      aimAngle: 0,
      isInvisible: false,
      ability: defaultAbilityHostState(),
    };
    const ABILITY_KEYS = ['hook', 'berserk', 'bullet', 'thunder', 'visibility', 'fly', 'backflip', 'slam'] as const;
    const abilityWasHeld = new Map<string, boolean>();
    // Play Test = every power "unlocked" at max level (no skill-tree context
    // here). Recomputed each call (not cached) since the power-definitions
    // hydration fetch (separate effect) can resolve after this sim starts.
    const abilityLevelsMaxed = (): Record<string, number> =>
      Object.fromEntries(getActivePowerDefinitions().map((def) => [def.key, def.maxLevel]));
    let abilityHudCounter = 0;
    const pushAbilityUiState = () => {
      setEnergyUi(Math.round(body.energy));
      setAbilityUi({ ...abilityHost.ability });
    };

    const keys = new Set<string>();
    const playGait = new GaitKeys();
    let yaw = 0;
    const recoilTracker = new RecoilTracker();
    let pitch = initialTps.camera.defaultPitch;
    let interactPulse = false;
    let attackPulse = false;
    let lastAttackAt = 0;
    let mag = -1;
    let reserve = 0;
    let reloadEndsAt = 0;
    let wasReloadHeld = false;
    let wasWantFire = false;
    let lastAmmoLabel = '';
    const impactRay = new THREE.Raycaster();
    const shotFx = new ShotFx(scene);
    const lines = (kind: ImpactKind, strength: number) => setImpact((i) => ({ token: i.token + 1, kind, strength }));
    /** The same impact a match shows, for a hit on a practice bot. */
    const strike = (at: THREE.Vector3, damage: number, melee: boolean, head: boolean, died: boolean) => {
      const power = head ? Math.max(0.7, hitPower(damage)) : hitPower(damage);
      shotFx.anime.hit(at, { damage, melee, strong: head });
      if (melee) playAnim?.freeze(50 + power * 50);
      shakeAmp = Math.max(shakeAmp, (melee ? 0.02 : 0.006) + power * 0.03);
      if (died) {
        shotFx.killBurst(at, '#ffd23f', 1);
        lines('kill', 0.7);
      } else if (power >= 0.55 || (melee && power >= 0.35)) lines('heavy', 0.35 + power * 0.35);
    };
    const powerFx = new PowerFx(scene);
    const powerupFx = new PowerupFx(scene);
    // Sprint streaks hang off the camera, so it has to be in the scene.
    scene.add(camera);
    const sprintParticles = new SprintParticles(camera);
    const speedOverlay = document.createElement('div');
    Object.assign(speedOverlay.style, SPEED_OVERLAY_STYLE);
    host.appendChild(speedOverlay);
    let speedFx = 0;
    let airFallSpeed = 0;
    let landDip = 0;
    const cameraLean = createCameraLean();
    let leanBob = 0;
    let leanRoll = 0;
    const camTarget = new THREE.Vector3();
    const aimDir = new THREE.Vector3();
    let aimPitchNow = 0;
    const impactNdc = new THREE.Vector2(0, 0);
    let raf = 0;
    const scratch = createSimScratch();
    let finishedLocal = false;
    let checkpoint: { x: number; y: number; z: number } | null = null;
    let wasGrounded = true;
    const movementSounds = new MovementSounds();
    let wasAliveForSound = true;
    let wasInvisibleForMaterial = false;
    let lastCustomMoveId = '';
    let meleeUntil = 0;
    let drawnUntil = 0;
    let animHp: number | null = null;
    // Same animation controller and weapon grip as the live match.
    let playAnim: PlayerAnimController | null = null;
    const inspectCam = new InspectCamera();
    let inspectWasHeld = false;
    let inspectPendingAt = 0;
    const FLOURISH_TAP_MS = 280;
    let playStance: WeaponStance = 'unarmed';
    let playGrip: WeaponGrip | null = null;
    let playAuthoredGrip: MapWeaponGrip | undefined;
    const playMotion = new GroundMotion();
    let recoilPitch = 0;
    let accWasGrounded = true;
    let accLandedAt = 0;
    let shakeAmp = 0;
    let weaponKick = 0;
    // Map Weapon Editor def with the same hold-pose migration as the live
    // match (resolveWeaponHoldPose), computed once per Play Test session.
    let playWepDef = (() => {
      if (!playDoc.weaponDef) return null;
      const base = { ...DEFAULT_WEAPON_DEF, ...playDoc.weaponDef };
      const pose = resolveWeaponHoldPose(base, weaponIsGunOriented(base.kind, base.customModelUrl));
      return pose ? { ...base, ...pose } : base;
    })();
    let playWeaponAtt: SkinAttachment | undefined;
    /** Bare hands picked from the armory: nothing held, attacks are punches. */
    let handsOnly = false;
    let chargeStart = 0;
    let heavyPunch = false;
    let scopeFovs: number[] = [];
    let heldKind = 'hitscan';
    let scopeFor = '';
    let scopeLevel = 0;
    let scopeShown = 0;
    let aimWasDown = false;
    /** Names the weapon for its shot and reload sounds. */
    let playWeaponModel = playWepDef?.model;
    let equippedList: SkinAttachment[] = [];
    let armoryScene: THREE.Object3D | null = null;
    let armoryVersion = 0;
    const playProc = createWeaponProcAnimState();
    const playProcSettings = resolveWeaponProcAnim(playWepDef?.procAnim);
    let lastHpForShake = hpLocal;
    const avatarEntity = getMapPlayerAvatar(playDoc) ?? null;
    let worldReady = false;

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      bloom.setSize(w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const dressWeapon = async (att: SkinAttachment) => {
      if (!armoryScene) return;
      const version = ++armoryVersion;
      const list = [...equippedList.filter((a) => a.slot !== 'weapon' || a.finishFor), att];
      await applySkinAttachments(armoryScene, list);
      if (disposed || version !== armoryVersion) return;
      equippedList = list;
      playWeaponAtt = att;    };
    armoryRef.current = {
      weapon: async (preset) => {
        if (preset.id === HANDS_ID) {
          if (!playAnim || !armoryScene) return;
          const version = ++armoryVersion;
          const list = equippedList.filter((a) => a.slot !== 'weapon');
          await applySkinAttachments(armoryScene, list);
          if (disposed || version !== armoryVersion) return;
          equippedList = list;
          handsOnly = true;
          playWeaponAtt = undefined;
          playWepDef = null;
          playWeaponModel = HANDS_ID;
          playStance = 'unarmed';
          playGrip = null;
          playAuthoredGrip = undefined;
          mag = -1;
          reloadEndsAt = 0;
          setTestWeapon((w) => ({ ...w, id: HANDS_ID }));
          setHudWeapon({ name: preset.label, model: '' });
          return;
        }
        const url = preset.modelUrl;
        if (!url || !playAnim) return;
        const base = weaponAttachment(playDoc, weaponFor(url, preset.label, '', preset.kind));
        const authored = gripFor(playDoc, url);
        const held = prepareHeldWeapon(
          {
            ...base,
            id: `test-weapon-${preset.id}`,
            textureUrl: preset.textureUrl,
            weapon: {
              ...defaultCombatForKind(preset.kind),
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
            },
          },
          playAnim,
          mapStanceFor(playDoc.weaponDef, url),
          authored
        );
        await dressWeapon(held.att);
        if (disposed || playWeaponAtt !== held.att) return;
        // The map's own weapon pose no longer applies to what is in hand.
        handsOnly = false;
        playWepDef = null;
        playWeaponModel = preset.id;
        playStance = held.stance;
        playGrip = held.grip;
        playAuthoredGrip = authored;
        mag = -1;
        reloadEndsAt = 0;
        drawnUntil = performance.now() + DRAWN_LINGER_MS;
        setTestWeapon((w) => ({ ...w, id: preset.id }));
        setHudWeapon({ name: preset.label, model: url, texture: held.att.textureUrl });
        playAnim?.triggerEquip();
      },
      skin: async (skin) => {
        if (!playWeaponAtt) return;
        await dressWeapon({
          ...playWeaponAtt,
          textureUrl: skin.design ? undefined : skin.textureUrl,
          weaponSkinDesign: skin.design,
        });
        setTestWeapon((w) => ({ ...w, skinId: skin.id }));
      },
    };

    const loadAll = async () => {
      try {
        const baseSkins =
          previewSkins && avatarEntity?.playerSkins?.length ? [...avatarEntity.playerSkins] : [];
        // A weapon authored only in the Weapon Editor (no Model Editor weapon
        // skin) used to be invisible in Play Test — synthesize it from the
        // map's weaponDef so what you build is what you test.
        if (playWepDef && !baseSkins.some((a) => a.slot === 'weapon')) {
          const synth = weaponDefAttachment(playWepDef);
          if (synth) baseSkins.push(synth);
        }
        const previewAttachments = baseSkins.map((a) => {
          if (!playWepDef || a.slot !== 'weapon') return a;
          return {
            ...a,
            attachMode: 'body' as const,
            position: playWepDef.holdPosition,
            rotation: playWepDef.holdRotation,
            scale: playWepDef.holdScale,
          };
        });
        playWeaponAtt = findWeaponAttachment(previewAttachments);
        if (playWeaponAtt) {
          const model = playWeaponAtt.customModelUrl || weaponIconModel(playWeaponModel);
          setHudWeapon({
            name: playWepDef?.name || catalogWeaponLabel(playWeaponModel) || 'Weapon',
            model,
            texture: playWeaponAtt.textureUrl,
          });
        }
        // Always keep the default pack player as the base. Body / fullbody /
        // clothing skins layer via applySkinAttachments — fullbody must never
        // replace the whole avatar (it stays over the default model).
        const loaded = await loadPlayerAvatar(avatarEntity, null);
        if (disposed) return;
        const avatarBindings = resolvePlayerBindings(avatarEntity?.playerAnims, loaded.clipNames);
        // Built before skins attach, so the bones are still at their bind pose.
        playAnim = new PlayerAnimController(loaded.scene, loaded.animations, avatarBindings, {
          customMoves: playDoc.customMoves,
          life: true,
        });
        const weaponIndex = previewAttachments.findIndex((a) => a.slot === 'weapon');
        if (weaponIndex >= 0) {
          const att = previewAttachments[weaponIndex]!;
          const url = resolveModelSrc(att.model, att.customModelUrl);
          playAuthoredGrip = gripFor(playDoc, url);
          const held = prepareHeldWeapon(
            att,
            playAnim,
            mapStanceFor(playDoc.weaponDef, url) ?? att.weapon?.stance,
            playAuthoredGrip
          );
          previewAttachments[weaponIndex] = held.att;
          playStance = held.stance;
          playGrip = held.grip;
        }
        if (previewAttachments.length) {
          await applySkinAttachments(loaded.scene, previewAttachments);
          if (disposed) return;
        }
        equippedList = previewAttachments;
        armoryScene = loaded.scene;
        // Trapper/team_a render red, runner/team_b (and default solo) render blue —
        // matches server-assigned bodyColorIndex behavior in live Deathrun/Competitive.
        applyTeamTint(
          loaded.scene,
          playTestRole === 'trapper' ? BODY_COLOR_RED : playTestRole?.startsWith('team_') ? assignCompetitiveColor(playTestRole) : BODY_COLOR_BLUE,
          { preferEmissive: false }
        );
        // Same 1.75m planted fit used by player and skin studios.
        const root = fitAvatarLikeEditor(loaded.scene, avatarEntity, loaded.isDefaultMannequin);
        if (ensureCombatSettings(playDoc).armsOnlyMode) {
          applyArmsOnlyMeshVisibility(root, true);
        }
        const [px, py, pz] = simToThree(body.x, body.y, body.z);
        root.position.set(px, py, pz);
        root.userData.entityId = avatarEntity?.id ?? '__play_avatar__';
        root.userData.isPlayAvatar = true;
        scene.add(root);
        playerRoot = root;
        playerBaseScale = avatarAuthoredScale(avatarEntity);
        playerId = avatarEntity?.id ?? '__play_avatar__';
        if (avatarEntity) {
          if (!avatarEntity.playerAnims || Object.keys(avatarEntity.playerAnims).length === 0) {
            avatarEntity.playerAnims = avatarBindings;
          }
          if (!avatarEntity.animation?.availableClips?.length) {
            avatarEntity.animation = {
              ...(avatarEntity.animation ?? {
                availableClips: [],
                trigger: 'none',
                radius: 2.5,
                loopActive: false,
                loopDefault: true,
              }),
              availableClips: loaded.clipNames,
            };
          }
        }
      } catch (err) {
        console.warn('[PlayPreview] avatar load failed', err);
        // Guaranteed visible body so Play Test never feels empty / first-person
        const fallback = new THREE.Mesh(
          new THREE.CapsuleGeometry(PLAYER_RADIUS, 0.95, 4, 10),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8 })
        );
        fallback.position.y = 0.85;
        const wrap = new THREE.Group();
        wrap.add(fallback);
        markOwnsGpuResources(wrap);
        const [px, py, pz] = simToThree(body.x, body.y, body.z);
        wrap.position.set(px, py, pz);
        scene.add(wrap);
        playerRoot = wrap;
        playerBaseScale = [1, 1, 1];
        playerId = '__play_avatar_fallback__';
      }

      const textured: Promise<void>[] = [];
      for (const ent of playDoc.entities) {
        if (disposed) return;
        if (shouldHideEntityInPlay(ent) || isInvisibleMarkerKind(ent.kind)) continue;
        if (ent.kind === 'light') {
          scene.add(makeAuthoredLight(ent));
          continue;
        }
        const placeVisual = (visual: THREE.Object3D, clips: THREE.AnimationClip[] = []) => {
          const planted = new THREE.Group();
          planted.add(visual);
          textured.push(applyTextureToObject(
            planted,
            ent.textureUrl || playDoc.environment?.defaultTextureUrl,
            {
              repeat: resolveEntityTextureRepeat(ent),
              offset: ent.textureOffset,
              rotation: ent.textureRotation,
              onApplied: () => {
                retileEntityTexture(planted, ent);
                applyEntitySurfaceStyle(planted, ent);
              },
            }
          ));
          applyEntityOpacity(planted, ent.opacity);
          applyEntityColor(planted, ent.color, ent.flatColor);
          applyEntityGlow(planted, ent.glow, ent.color);
          setObjectInk(planted, ent.ink);
          planted.position.set(...ent.position);
          planted.rotation.set(
            THREE.MathUtils.degToRad(ent.rotation[0]),
            THREE.MathUtils.degToRad(ent.rotation[1]),
            THREE.MathUtils.degToRad(ent.rotation[2])
          );
          planted.scale.set(...ent.scale);
          planted.userData.entityId = ent.id;
          // Lets the camera wall-avoidance raycast below filter to only
          // genuinely solid entities (entityExportsAsPlatform) once
          // placement finishes, same convention as CustomMapOverlay's live
          // equivalent.
          planted.userData.editorEntity = ent;
          scene.add(planted);
          roots.set(ent.id, planted);
          if (ent.solidFx?.enabled) {
            solidFxDirector.attach(ent.id, planted, ensureSolidFx(ent));
          }
          if (ent.reactive?.enabled) reactiveDir.attach(ent.id, planted, ensureReactive(ent));
          const motion = ensurePlatformMotion(ent);
          if (motion.enabled) {
            motionVisual.set(ent.id, {
              rest: [...ent.position] as [number, number, number],
              offset: [...(motion.offset ?? [0, 0, 4])] as [number, number, number],
              periodMs: motion.periodMs,
              phaseMs: motion.phaseMs,
            });
          }
          if (clips.length) {
            director.register(ent.id, planted, clips);
            if (ent.animation?.defaultClip || ent.animation?.trigger === 'always') {
              director.playDefault(ent);
            }
          }
        };

        if (isHammerSolidEntity(ent) || ent.model === HAMMER_SOLID_MODEL) {
          const shape = (ent.primitive as HammerPrimitive) || 'box';
          const size = ent.collisionSize ?? defaultSizeForHammer(shape);
          const hammerVisual = makeHammerSolidObject(shape, size, ent.color || '#64748b');
          markOwnsGpuResources(hammerVisual);
          placeVisual(hammerVisual);
          continue;
        }

        const src = resolveModelSrc(ent.model, ent.customModelUrl);
        try {
          if (src) {
            // NOT tagged __ownsGpuResources — geometry is shared with
            // loadAnimatedPrefab's module-level cache, never safe to dispose.
            const { root, clips } = await loadAnimatedPrefab(src);
            // Closing Play Test (or a rapid doc/map switch) mid-load lands
            // here after teardown already ran — the avatar load above already
            // guards this same race, this path didn't. Without it, this adds
            // fresh geometry into a scene nothing will ever dispose again.
            if (disposed) return;
            plantLocalFeet(root);
            placeVisual(root, clips);
            continue;
          }

          if (!shouldUsePlaceholder(ent, 'missing-model')) continue;
          const placeholder = placeholderForEntity(ent);
          markOwnsGpuResources(placeholder);
          placeVisual(placeholder);
        } catch (err) {
          console.warn('[PlayPreview] skip', ent.name, err);
          if (!shouldUsePlaceholder(ent, 'load-failed')) continue;
          try {
            const placeholder = placeholderForEntity(ent);
            markOwnsGpuResources(placeholder);
            placeVisual(placeholder);
          } catch {
            /* ignore */
          }
        }
      }

      for (const ent of playDoc.entities) {
        if (ent.visible === false || ent.kind !== 'action') continue;
        const ghost = new THREE.Group();
        ghost.visible = false;
        ghost.position.set(...ent.position);
        ghost.userData.entityId = ent.id;
        scene.add(ghost);
        roots.set(ent.id, ghost);
        director.register(ent.id, ghost, []);
      }

      // Once every texture is on, draw the still scenery in batches.
      void Promise.all(textured).then(() => {
        if (disposed) return;
        const mentioned = mentionedStrings(playDoc.entities);
        const scenery = playDoc.entities
          .filter((e) => isStaticScenery(e, mentioned))
          .flatMap((e) => roots.get(e.id) ?? []);
        sceneryBatch = batchStaticScenery(scene, scenery);
      });

      cameraCollidables = [];
      roots.forEach((root) => {
        const ent = root.userData.editorEntity as MapDocument['entities'][number] | undefined;
        if (ent && (entityExportsAsPlatform(ent) || ent.reactive?.enabled)) cameraCollidables.push(root);
      });

      if (!disposed) {
        worldReady = true;
        setLoading(false);
        if (mapId) {
          void (async () => {
            try {
              const { getMapWorldRecord } = await import('@/lib/ghost-actions');
              const wr = await getMapWorldRecord(mapId);
              if (disposed || !wr?.samples?.length) return;
              wrSamples = wr.samples;
              const sec = (wr.finishMs / 1000).toFixed(2);
              setGhostLabel(`WR ${wr.username} · ${sec}s`);
            } catch {
              /* guest / no table yet */
            }
          })();
        }
      }
    };
    void loadAll();

    if (!embedded) host.requestPointerLock?.().catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      // Embedded mode (TpsViewStudio) renders this next to native <input
      // type="range"> sliders — without this, arrow-keying a slider also
      // moved the player, and Escape force-closed the preview out from under
      // whatever else on the page had focus. Only guards keydown (new
      // actions); keyup below always clears so a key held before the input
      // gained focus can't get stuck "down" once it's released.
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      const isRangeSlider = tag === 'INPUT' && (active as HTMLInputElement).type === 'range';
      // A focused <input type="range"> (TpsViewStudio's sliders, right next
      // to the embedded canvas) only actually conflicts with Left/Right/
      // Up/Down — those also nudge the slider's value. Blocking ALL keys
      // here (as before) meant that after dragging any slider, Space/G/WASD
      // silently did nothing — not because the game ignored them, but
      // because this guard never even added them to `keys` — until the
      // player clicked back onto the canvas to steal focus. Real text
      // inputs/textareas still block everything (typing would otherwise
      // fight with movement).
      if (isRangeSlider) {
        if (e.code.startsWith('Arrow')) return;
      } else if (tag === 'INPUT' || tag === 'TEXTAREA' || active?.isContentEditable) {
        return;
      }
      // Space/arrows default to page-scroll, and Space additionally
      // re-clicks whatever <button> last had focus (e.g. the "Play Test"
      // trigger, or a role-prompt button) since browsers treat Space as
      // "activate the focused control" for buttons. Both silently eat the
      // jump/slide/move keypress before the game ever sees it register as
      // a *problem* — the key event still reaches this handler and `keys`
      // still gets the code, but the browser's side effect (scroll, or a
      // stray re-click) makes it look like the action "did nothing".
      if (tag === 'BUTTON' || tag === 'A') active?.blur();
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'F9' && !embedded) {
        e.preventDefault();
        collisionWire.visible = !collisionWire.visible;
        return;
      }
      if (!embedded && e.code === 'KeyI' && !pausedRef.current) {
        e.preventDefault();
        if (!e.repeat) setShopOpen((open) => !open);
        return;
      }
      if (!embedded && e.code === 'KeyP' && !pausedRef.current && !e.repeat) {
        e.preventDefault();
        setPowerMenuOpen((open) => !open);
        return;
      }
      if (!embedded && e.code === 'KeyN' && !pausedRef.current && !e.repeat) {
        e.preventDefault();
        setBotMenuOpen((open) => !open);
        return;
      }
      if (!embedded && eventMatchesBind(e, bindingsRef.current.pause)) {
        e.preventDefault();
        setPaused((p) => !p);
        return;
      }
      if (pausedRef.current) return;
      keys.add(e.code);
      if (keyBindToCodes(bindingsRef.current.interact).includes(e.code)) interactPulse = true;
      if (e.code === 'Mouse0') attackPulse = true;
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onMove = (e: MouseEvent) => {
      // Mouse looks only while locked — WASD/Space/Ctrl never touch the camera.
      if (document.pointerLockElement !== host && document.pointerLockElement !== document.body) {
        return;
      }
      const liveTps = tpsRef.current;
      // Slower aim the further the scope zooms in.
      const zoom = scopeLevel > 0 ? scopeFovs[scopeLevel - 1]! / 75 : 1;
      const mouseSens = mouseSensRadians(liveTps) * matchSettingsRef.current.mouseSensMult * zoom;
      yaw -= (e.movementX || 0) * mouseSens;
      pitch -= (e.movementY || 0) * mouseSens;
      pitch = THREE.MathUtils.clamp(pitch, liveTps.camera.pitchMin, liveTps.camera.pitchMax);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (embedded && e.target instanceof Node && !host.contains(e.target)) return;
      // Clicking into the canvas reclaims keyboard focus from a still-
      // focused slider (see onKeyDown's range-slider carve-out above) —
      // without this, clicking the canvas after dragging a slider left the
      // slider focused, so the very first Space/G press after that click
      // could still be swallowed even though the click itself lands on
      // the game.
      (document.activeElement as HTMLElement | null)?.blur();
      // Clicks belong to the armory while it is open.
      if (shopOpenRef.current) return;
      if (e.button === 0) {
        attackPulse = true;
        host.requestPointerLock?.().catch(() => {});
      }
      mouseButtons.add(e.button);
      if (mouseButtonFromBind(bindingsRef.current.aim) === e.button) {
        host.requestPointerLock?.().catch(() => {});
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      mouseButtons.delete(e.button);
    };
    const onBlur = () => {
      mouseButtons.clear();
      // A key released outside the window never sends keyup.
      keys.clear();
    };
    const onContextMenu = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', onKeyDown);
    const stopCtrlGuard = guardCtrlBinding(() =>
      Object.values(bindingsRef.current).some((v) => canonicalBindKey(v) === 'control')
    );
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onBlur);
    host.addEventListener('contextmenu', onContextMenu);

    let joy: DualJoystick | null = null;
    if (detectTouchDevice()) {
      joy = new DualJoystick(host);
      joystickRef.current = joy;
    }

    // THREE.Clock is deprecated in this three.js version in favor of Timer —
    // same getDelta()-in-seconds contract, but Timer requires an explicit
    // update() call per frame before reading it (see tick() below).
    const clock = new THREE.Timer();
    const playerPos = new THREE.Vector3();
    let smoothCamY: number | null = null;
    // Separate from smoothCamY: that softening was written for the old
    // stepped-shelf ramp approximation to keep the CAMERA from feeling
    // jerky hopping between shelves. Ramps are now true continuous analytic
    // slopes, so the softening is no longer needed for correctness — but it
    // was also being applied to the PLAYER MESH's own rendered height,
    // which made the visible character lag behind the real (already
    // correct) ramp height while walking uphill, sinking the legs into the
    // ramp. The camera can keep its cinematic lag; the mesh must not.
    let meshY: number | null = null;
    // Fixed 30 Hz physics timestep, matching the Colyseus server tick — see
    // TICK_DT_MS in shared/sim-constants.ts. Play Test used to step physics
    // once per *rendered* frame with a variable dt (0-50ms depending on
    // framerate), which is a different simulation than the server's fixed
    // 33.33ms steps: jump arcs, coyote/buffer windows, and platform carry all
    // integrate differently at a variable rate, so a course that cleared here
    // could play differently live. Rendering (camera, mesh smoothing,
    // animation) still runs every frame for visual smoothness — only the
    // simulation itself is decoupled onto the fixed-rate accumulator below.
    const FIXED_DT = 1 / 30;
    let accumulator = 0;
    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      clock.update();
      const frameDt = Math.min(clock.getDelta(), 0.05);
      const now = performance.now();
      if (pausedRef.current) {
        if (matchSettingsRef.current.bloom) bloom.render();
        else renderLive(renderer, scene, camera);
        return;
      }

      for (const ent of playDoc.entities) {
        if (ent.glow?.enabled && ent.glow.pulse && ent.glow.pulse !== 'none') {
          const r = roots.get(ent.id);
          if (r) tickEntityGlow(r, ent.glow, now);
        }
        const spinRoot = roots.get(ent.id);
        if (spinRoot) {
          tickSpinHazardVisual(spinRoot, ent, frameDt);
          tickAmbientMotion(spinRoot, ent, now);
        }
      }

      const moveStick = joy?.getMoveVector() ?? { x: 0, y: 0 };
      const lookStick = joy?.getAimVector() ?? { x: 0, y: 0 };
      if (lookStick.x || lookStick.y) {
        const liveTps = tpsRef.current;
        yaw -= lookStick.x * 1.2 * frameDt;
        pitch -= lookStick.y * 0.95 * frameDt;
        pitch = THREE.MathUtils.clamp(pitch, liveTps.camera.pitchMin, liveTps.camera.pitchMax);
      }
      // Mobile: holding look stick = aim focus (same as RMB)
      const aimBind = bindingsRef.current.aim;
      const mouseAim = mouseButtonFromBind(aimBind);
      const desktopAim =
        mouseAim != null
          ? mouseButtons.has(mouseAim)
          : keyBindToCodes(aimBind).some((c) => keys.has(c));
      const aimDown = joy ? Math.hypot(lookStick.x, lookStick.y) > 0.25 : desktopAim;
      const aimPressed = aimDown && !aimWasDown;
      aimWasDown = aimDown;
      heavyPunch = false;
      if (scopeFor !== playWeaponModel) {
        scopeFor = playWeaponModel ?? '';
        scopeFovs = [];
        scopeLevel = 0;
      }
      // Snipers step through their zooms; bare hands wind up a heavy punch.
      if (scopeFovs.length && !handsOnly) {
        if (aimPressed) {
          scopeLevel = (scopeLevel + 1) % (scopeFovs.length + 1);
          playSound('weapon_zoom');
        }
        if (reloadEndsAt > 0) scopeLevel = 0;
      } else {
        scopeLevel = 0;
      }
      let charge = 0;
      if (handsOnly && aimDown) {
        chargeStart ||= now;
        charge = Math.min(1, (now - chargeStart) / 450);
        drawnUntil = Math.max(drawnUntil, now + 200);
      } else if (chargeStart) {
        heavyPunch = handsOnly && now - chargeStart >= 250;
        chargeStart = 0;
      }
      playAnim?.setCharge(charge);
      if (chargeRef.current) {
        chargeRef.current.style.opacity = charge > 0 ? '1' : '0';
        (chargeRef.current.firstChild as HTMLElement).style.width = `${charge * 100}%`;
      }
      if (scopeLevel !== scopeShown) {
        scopeShown = scopeLevel;
        setScopeHud(scopeLevel);
      }
      const aimNow = handsOnly ? false : scopeFovs.length ? scopeLevel > 0 : aimDown;
      if (aimNow !== aimHeldUi) {
        if (aimNow && !scopeFovs.length) playSound('weapon_zoom');
        aimHeldUi = aimNow;
        setAimingHud(aimNow);
      }

      const gaitKeys = playGait.update(
        keyBindToCodes(bindingsRef.current.sprint).some((c) => keys.has(c))
      );
      const sprint = gaitKeys.sprint || !!joy?.isSprintHeld();
      const crouch = keyBindToCodes(bindingsRef.current.crouch).some((c) => keys.has(c));
      const flipPressed = keyBindToCodes(bindingsRef.current.flip).some((c) => keys.has(c));
      const slidePressed = keyBindToCodes(bindingsRef.current.slide).some((c) => keys.has(c));
      const customMoveKeysHeld = (playDoc.customMoves ?? [])
        .filter((m) => keyBindToCodes(m.key).some((c) => keys.has(c)))
        .map((m) => m.id);

      let wishFwd = 0;
      let wishStrafe = 0;
      if (keyBindToCodes(bindingsRef.current.moveForward).some((c) => keys.has(c)) || keys.has('ArrowUp')) wishFwd += 1;
      if (keyBindToCodes(bindingsRef.current.moveBack).some((c) => keys.has(c)) || keys.has('ArrowDown')) wishFwd -= 1;
      if (keyBindToCodes(bindingsRef.current.moveLeft).some((c) => keys.has(c)) || keys.has('ArrowLeft')) wishStrafe -= 1;
      if (keyBindToCodes(bindingsRef.current.moveRight).some((c) => keys.has(c)) || keys.has('ArrowRight')) wishStrafe += 1;
      if (moveStick.y || moveStick.x) {
        wishFwd += -moveStick.y;
        wishStrafe += moveStick.x;
      }
      const stickPush = Math.hypot(moveStick.x, moveStick.y);
      const walk = gaitKeys.walk && !sprint && stickPush < STICK_RUN_THRESHOLD;
      const sprintingNow = sprint && wasGrounded && (wishFwd !== 0 || wishStrafe !== 0);
      movementSounds.tick({
        moving: wishFwd !== 0 || wishStrafe !== 0,
        grounded: body.isGrounded,
        sprinting: sprintingNow,
        walking: walk || scratch.exhausted,
        sliding: scratch.slideMs > 0,
        flipping: scratch.flipMs > 0,
        crouching: crouch,
        vz: body.vz,
        surface: supportPadKind(pads, scratch.supportPadId),
      });
      if (scratch.customMoveActiveId && scratch.customMoveActiveId !== lastCustomMoveId) {
        playSound(customMoveSoundKey(scratch.customMoveActiveId));
      }
      lastCustomMoveId = scratch.customMoveActiveId;
      // Camera-relative: W into look, A = screen-left, D = screen-right.
      // Look flat = (sinYaw, cosYaw) in Three XZ; screen-right = (−cosYaw, sinYaw).
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const moveX = wishFwd * c + wishStrafe * s;
      const moveY = wishFwd * s - wishStrafe * c;
      const jumpPressed =
        keyBindToCodes(bindingsRef.current.jump).some((c) => keys.has(c)) || !!joy?.isJumpHeld();

      // Shot accuracy remembers the last touchdown (landing throws the aim).
      if (!accWasGrounded && body.isGrounded) accLandedAt = performance.now();
      accWasGrounded = body.isGrounded;

      // Weapon inspect (F): close camera while the take plays; any input ends it.
      {
        const nowI = performance.now();
        const held = keyBindToCodes(bindingsRef.current.inspect).some((c) => keys.has(c));
        const pulse = held && !inspectWasHeld;
        inspectWasHeld = held;
        playAnim?.setFlourishHeld(held && hpLocal > 0);
        const acting =
          wishFwd !== 0 ||
          wishStrafe !== 0 ||
          jumpPressed ||
          crouch ||
          aimNow ||
          keys.has('Mouse0') ||
          keyBindToCodes(bindingsRef.current.reload).some((c) => keys.has(c));
        if (inspectCam.isActive(nowI) && (acting || !playAnim?.isInspecting() || hpLocal <= 0)) {
          inspectCam.cancel();
          playAnim?.cancelInspect();
        }
        if (pulse && hpLocal > 0) {
          if (inspectCam.isActive(nowI)) {
            // F again while looking the weapon over puts it away.
            inspectCam.cancel();
            playAnim?.cancelInspect();
            inspectPendingAt = 0;
          } else if (inspectPendingAt && nowI - inspectPendingAt <= FLOURISH_TAP_MS) {
            // F F: spin it now; no camera move, and movement carries on.
            inspectPendingAt = 0;
            playAnim?.triggerFlourish();
          } else {
            inspectPendingAt = nowI;
          }
        }
        if (inspectPendingAt && nowI - inspectPendingAt > FLOURISH_TAP_MS) {
          inspectPendingAt = 0;
          if (!acting && body.isGrounded && hpLocal > 0 && !playAnim?.isFlourishing()) {
            const ms = playAnim?.triggerInspect() ?? 0;
            if (ms > 0) inspectCam.start(ms, nowI);
          }
        }
      }

      // --- Fixed-rate simulation: platforms, stepPlatformer, hazards,
      // checkpoints, finish/void — identical cadence to the server tick, run
      // as many (or zero) times as needed to catch this frame's real elapsed
      // time up to sim time. Input above is sampled once per frame (same as
      // a client polling its keyboard once before sending a tick) and reused
      // for every catch-up tick this frame produces.
      accumulator = Math.min(accumulator + frameDt, FIXED_DT * 6);
      while (accumulator >= FIXED_DT) {
        accumulator -= FIXED_DT;
        const dt = FIXED_DT;
        // Snapshot BEFORE stepping — this becomes the "previous" pose to
        // interpolate from once this loop ends, so even a frame with zero
        // ticks still has a valid prev→current pair to blend toward.
        prevSimX = body.x;
        prevSimY = body.y;
        prevSimZ = body.z;

        if (worldReady && hpLocal > 0 && !finishedLocal) {
          matchElapsedMs += dt * 1000;

          const interactNow =
            interactPulse ||
            keyBindToCodes(bindingsRef.current.interact).some((c) => keys.has(c)) ||
            !!joy?.isActionHeld();
          const inActivationRadius = (
            zone: { x: number; y: number; z: number; radius: number }
          ) => {
            const dx = body.x - zone.x;
            const dy = body.y - zone.y;
            const dz = body.z - zone.z;
            return Math.hypot(dx, dy) <= zone.radius + PLAYER_RADIUS && Math.abs(dz) <= 2.2;
          };
          const activateZone = (
            zone: { id: string; cooldownMs: number; holdMs: number; activatesObstacleIds: string[] },
            cooldownKey: string
          ) => {
            const last = lastZonePressAt.get(cooldownKey) ?? 0;
            if (matchElapsedMs - last < zone.cooldownMs) return;
            lastZonePressAt.set(cooldownKey, matchElapsedMs);
            const hold = zone.holdMs > 0 ? zone.holdMs : 1500;
            for (const oid of zone.activatesObstacleIds) {
              armedUntil.set(oid, matchElapsedMs + hold);
              director.fireSignal(oid);
            }
            playSound('button_press');
          };
          for (const [oid, until] of Array.from(armedUntil.entries())) {
            if (matchElapsedMs >= until) {
              armedUntil.delete(oid);
              director.clearSignal(oid);
            }
          }
          for (const btn of buttons) {
            if (inActivationRadius(btn)) activateZone(btn, `button:${btn.id}`);
          }
          for (const action of actions) {
            if (action.trigger === 'interact' && !interactNow) continue;
            if (!inActivationRadius(action)) continue;
            activateZone(action, `action:${action.id}`);
          }
          for (const pad of pads) {
            if (pad.doorControlled && pad.entityId) {
              pad.open = (armedUntil.get(pad.entityId) ?? 0) > matchElapsedMs;
            }
          }

          const platformDeltas = advanceMovingPads(pads, matchElapsedMs);
          if (platformDeltas.length) invalidatePadSpatialCache();
          applyPadCarry(body, scratch.supportPadId, platformDeltas);

          if (fxConfigs.size > 0) {
            const supportId = scratch.supportPadId ?? scratch.supportPadId ?? null;
            const [wx, wy, wz] = simToThree(body.x, body.y, body.z);
            fxWorldPt.set(wx, wy, wz);
            fxWorldChest.set(wx, wy + PLAYER_HEIGHT * 0.55, wz);
            if (playerRoot) fxWorldAvatar.copy(playerRoot.position);
            for (const [id, cfg] of fxConfigs) {
              const runtime = fxRuntimes.get(id) ?? createSolidFxRuntime();
              fxRuntimes.set(id, runtime);
              let distance = Infinity;
              let standingOn = false;
              for (const pad of pads) {
                if (pad.entityId !== id) continue;
                distance = Math.min(
                  distance,
                  distanceToFxPad(body.x, body.y, body.z, pad)
                );
                if (supportId && (supportId === pad.id || supportId === pad.entityId)) {
                  standingOn = true;
                }
              }
              const root = roots.get(id);
              if (root) {
                root.updateMatrixWorld(true);
                fxWorldBox.setFromObject(root);
                if (!fxWorldBox.isEmpty()) {
                  const dMesh = Math.min(
                    fxWorldBox.distanceToPoint(fxWorldPt),
                    fxWorldBox.distanceToPoint(fxWorldChest),
                    playerRoot ? fxWorldBox.distanceToPoint(fxWorldAvatar) : Infinity
                  );
                  distance = Math.min(distance, dMesh);
                  fxWorldNear.copy(fxWorldBox).expandByScalar(Math.max(0.15, cfg.radius));
                  if (
                    fxWorldNear.containsPoint(fxWorldPt) ||
                    fxWorldNear.containsPoint(fxWorldChest) ||
                    (playerRoot && fxWorldNear.containsPoint(fxWorldAvatar))
                  ) {
                    distance = 0;
                  }
                }
              }
              const result = evaluateSolidFx(
                cfg,
                { distance, standingOn, nowMs: matchElapsedMs },
                runtime
              );
              for (const pad of pads) {
                if (pad.entityId !== id) continue;
                pad.fxHidden = result.passThrough;
                pad.fxProgress = result.progress;
              }
              solidFxDirector.setProgress(id, result.progress);
            }
          }

          const prevJumpCount = scratch.jumpCount;
          const prevWallLock = scratch.wallJumpLockoutMs;
          const prevExhausted = scratch.exhausted;
          stepPlatformer(
            body,
            {
              moveX,
              moveY,
              jumpPressed,
              sprint,
              walk,
              crouch,
              meleeActive: performance.now() < meleeUntil,
              flipPressed,
              slidePressed,
              customMoveKeysHeld,
              cameraYaw: yaw,
              facingYaw: bodyYaw,
            },
            dt,
            pads,
            scratch,
            bounds,
            applyPowerupPhys(
              weighted(
                // Same 92% of walk speed the server gives the trapper.
                playTestRole === 'trapper' && physOptsRef.current?.walkSpeed
                  ? { ...physOptsRef.current, walkSpeed: physOptsRef.current.walkSpeed * 0.92 }
                  : physOptsRef.current,
                ensureCombatSettings(playDoc).weaponWeight,
                playWeaponModel,
                heldKind,
                aimHeldUi
              ),
              (() => {
                const m = { ...localPowerups.mods(Date.now()) };
                const t = Date.now();
                if (zoneBoost.speedUntil > t) m.speedMult *= zoneBoost.speed;
                if (zoneBoost.jumpUntil > t) m.jumpMult *= zoneBoost.jump;
                return m;
              })()
            )
          );
          if (scratch.wallJumpLockoutMs > 0 && prevWallLock <= 0) playMoveSfx('wall_jump');
          else if (scratch.jumpCount === 2 && prevJumpCount < 2) playSound('double_jump');
          if (scratch.exhausted && !prevExhausted) playSound('energy_exhausted');

          if (scratch.fallDamageThisTick > 0) {
            hpLocal = Math.max(0, hpLocal - scratch.fallDamageThisTick);
            setHp(hpLocal);
          }

          // Shop power-ups: timers, regen and the slot hotkeys (1-5 by default).
          {
            const puNow = Date.now();
            localPowerups.tick(puNow);
            const puMods = localPowerups.mods(puNow);
            if (puMods.regenPerSec > 0 && hpLocal > 0 && hpLocal < 100) {
              hpLocal = Math.min(100, hpLocal + puMods.regenPerSec * dt);
              setHp(Math.round(hpLocal));
            }
            for (let i = 0; i < 5; i += 1) {
              const down = keyBindToCodes(bindingsRef.current[`powerup_${i + 1}` as KeyBindAction]).some((c) => keys.has(c));
              if (down && !powerupWasDown[i]) {
                const host: PowerupHost = {
                  x: body.x,
                  y: body.y,
                  z: body.z,
                  vz: body.vz,
                  health: hpLocal,
                  maxHealth: 100,
                  shieldHp: 0,
                  energy: body.energy,
                  maxEnergy: 100,
                };
                const used = localPowerups.use(i, host, { aimYaw: yaw }, puNow);
                if (used) {
                  body.x = host.x;
                  body.y = host.y;
                  body.z = host.z;
                  body.vz = host.vz;
                  body.energy = host.energy;
                  hpLocal = host.health;
                  setHp(Math.round(hpLocal));
                  playSound('power_visibility');
                }
              }
              powerupWasDown[i] = down;
            }
          }

          if (zoneDefs.length && hpLocal > 0 && !finishedLocal) {
            const t = Date.now();
            for (const a of zoneState.step(zoneDefs, [{ id: 'me', role: 'team_a', x: body.x, y: body.y, z: body.z, alive: true }], t)) {
              if (a.effect === 'heal') hpLocal = Math.min(100, hpLocal + a.amount);
              else if (a.effect === 'damage') hpLocal = Math.max(0, hpLocal - a.amount);
              else if (a.effect === 'energy') body.energy = Math.min(100, body.energy + a.amount);
              else if (a.effect === 'speed') { zoneBoost.speed = a.amount; zoneBoost.speedUntil = t + a.durationMs; }
              else if (a.effect === 'jump') { zoneBoost.jump = a.amount; zoneBoost.jumpUntil = t + a.durationMs; }
              else if (a.effect === 'message' && a.text) {
                setZoneMsg(a.text);
                window.clearTimeout(zoneMsgTimer);
                zoneMsgTimer = window.setTimeout(() => setZoneMsg(null), 3500);
              }
              if (a.effect === 'heal' || a.effect === 'damage') setHp(Math.round(hpLocal));
            }
          }

          // Powers — sync the local ability host from the sim body, process
          // activations, tick timers, then write position/vz changes (hook
          // pull, backflip dash) back to the body.
          {
            const nowMs = Date.now();
            abilityHost.x = body.x;
            abilityHost.y = body.y;
            abilityHost.z = body.z;
            abilityHost.vz = body.vz;
            abilityHost.aimAngle = yaw;
            abilityHost.energy = body.energy;
            abilityHost.isGrounded = body.isGrounded;
            abilityHost.isAlive = hpLocal > 0;
            abilityHost.hasFinished = finishedLocal;
            let abilityChanged = false;
            for (const abilityKey of ABILITY_KEYS) {
              const codes = keyBindToCodes(bindingsRef.current[`power_${abilityKey}` as KeyBindAction]);
              const isHeld = codes.some((c) => keys.has(c));
              const wasHeld = abilityWasHeld.get(abilityKey) ?? false;
              abilityWasHeld.set(abilityKey, isHeld);
              if (isHeld && !wasHeld) {
                const activated = activateAbility(abilityHost, abilityKey, nowMs, abilityLevelsMaxed(), pads);
                if (activated) {
                  abilityChanged = true;
                  playSound(`power_${abilityKey}`);
                  // Radius-damage powers (Thunder Bolt…) also strike reaction props in reach.
                  const burst = getBurstEffectStatsByKey(abilityKey, abilityLevelsMaxed()[abilityKey] ?? 0);
                  if (burst.kind === 'radius_damage' && burst.radiusMeters && burst.damage) {
                    const [bx, by, bz] = simToThree(body.x, body.y, body.z);
                    reactiveDir.blastProps(new THREE.Vector3(bx, by, bz), burst.radiusMeters, burst.damage, true);
                  }
                  if (abilityKey === 'berserk' || abilityKey === 'thunder' || abilityKey === 'bullet' || abilityKey === 'visibility') {
                    playAnim?.triggerPowerCast();
                  }
                }
              }
            }
            tickActiveAbilityTimers(abilityHost, nowMs);
            // A slam leap lifts the body off the ground; its touchdown fires the shockwave.
            if (abilityHost.isGrounded === false && body.isGrounded && abilityHost.vz > 0.5) body.isGrounded = false;
            const slamHit = consumeSlamImpact(abilityHost, nowMs, abilityLevelsMaxed());
            if (slamHit) {
              abilityChanged = true;
              const [sx, sy, sz] = simToThree(slamHit.x, slamHit.y, body.z);
              reactiveDir.blastProps(new THREE.Vector3(sx, sy, sz), slamHit.radius, slamHit.damage, true);
            }
            body.x = abilityHost.x;
            body.y = abilityHost.y;
            body.vz = abilityHost.vz;
            body.energy = abilityHost.energy;
            flyActiveNow = isFlyActive(abilityHost, nowMs);
            if (flyActiveNow) {
              body.isGrounded = false;
              body.vz = 0;
              body.z += (jumpPressed ? 1.4 : crouch ? -1.4 : 0) * dt;
            }
            abilityHudCounter += 1;
            if (abilityChanged || abilityHudCounter % 10 === 0) pushAbilityUiState();
          }

          if (matchElapsedMs - lastGhostSampleAt >= 80) {
            lastGhostSampleAt = matchElapsedMs;
            recordedSamples.push({
              t: Math.round(matchElapsedMs),
              x: body.x,
              y: body.y,
              z: body.z,
            });
          }
        }

        for (const pad of pads) {
          if (pad.kind !== 'checkpoint') continue;
          if (
            Math.abs(body.x - pad.x) <= pad.width / 2 + 0.35 &&
            Math.abs(body.y - pad.y) <= pad.depth / 2 + 0.35 &&
            body.z >= pad.z - 0.35 &&
            body.z <= pad.z + 0.6
          ) {
            const isNewCheckpoint =
              !checkpoint || checkpoint.x !== pad.x || checkpoint.y !== pad.y || checkpoint.z !== pad.z;
            checkpoint = { x: pad.x, y: pad.y, z: pad.z };
            if (isNewCheckpoint) playSound('checkpoint');
          }
        }
        for (const f of finishes) {
          const halfW = f.width / 2;
          const halfD = f.depth / 2;
          if (
            Math.abs(body.x - f.x) <= halfW + 0.35 &&
            Math.abs(body.y - f.y) <= halfD + 0.35 &&
            body.z >= f.z - 0.35 &&
            body.z <= f.z + Math.max(f.height, 1.2)
          ) {
            if (!finishedLocal) {
              finishedLocal = true;
              playSound('finish_line');
              setFinished(true);
              if (mapId && !ghostSubmitted && recordedSamples.length > 2) {
                ghostSubmitted = true;
                const finishMs = Math.round(matchElapsedMs);
                void (async () => {
                  try {
                    const { submitGhostRun } = await import('@/lib/ghost-actions');
                    const res = await submitGhostRun({
                      mapId,
                      finishMs,
                      samples: recordedSamples,
                    });
                    if (disposed) return;
                    if (res.worldRecord) setGhostResult(`New WR · ${(finishMs / 1000).toFixed(2)}s`);
                    else if (res.personalBest) setGhostResult(`PB · ${(finishMs / 1000).toFixed(2)}s`);
                  } catch {
                    /* not signed in */
                  }
                })();
              }
            }
          }
        }
        // Void/hazard/teleport checks used to run unconditionally every
        // tick regardless of worldReady/hpLocal/finishedLocal — a player who
        // finished while standing in an active hazard zone could still be
        // dropped to 0 HP afterward, and the HUD only shows "FINISH" while
        // hp > 0, so "YOU DIED" silently overwrote a legitimate finish. Gated
        // with the same condition as the movement/ability step above so
        // nothing here can fire once the run is over (or before it started,
        // or while dead).
        if (worldReady && hpLocal > 0 && !finishedLocal) {
        if (body.z < -4 && !flyActiveNow) {
          playSound('void_fall');
          if (checkpoint) {
            body.x = checkpoint.x;
            body.y = checkpoint.y;
            body.z = checkpoint.z + 0.05;
            body.vz = 0;
            body.isGrounded = true;
            hpLocal = Math.max(hpLocal, 60);
            setHp(hpLocal);
          } else if (spawn) {
            body.x = spawn.x;
            body.y = spawn.y;
            body.z = spawn.z;
            snapBodyToPads(body, pads);
            body.vz = 0;
            hpLocal = Math.max(1, hpLocal - 25);
            setHp(hpLocal);
          } else if (hpLocal > 0) {
            hpLocal = 0;
            setHp(0);
          }
        }

        // Timed hazard pulses — same off(intervalMs)/on(activeMs) accumulator
        // as DeathrunRoom.tickObstacles, driven by fixed tick dt.
        for (const h of hazards) {
          if (h.alwaysActive || h.buttonControlled) continue;
          const elapsed = (hazardTimers.get(h.id) ?? 0) + dt * 1000;
          const active = hazardActive.get(h.id) ?? false;
          const intervalMs = Math.max(100, h.intervalMs);
          const activeMs = Math.max(100, h.activeMs ?? 900);
          if (!active && elapsed >= intervalMs) {
            hazardActive.set(h.id, true);
            hazardTimers.set(h.id, 0);
          } else if (active && elapsed >= activeMs) {
            hazardActive.set(h.id, false);
            hazardTimers.set(h.id, 0);
          } else {
            hazardTimers.set(h.id, elapsed);
          }
        }

        // Authoritative-style AABB hazards (sim space).
        for (const h of hazards) {
          // Button-controlled traps start disarmed and only deal damage once
          // a wired Button has activated them (director.activated mirrors the
          // same latch used for the trap's own activeClip animation). This
          // was previously skipped unconditionally, so button-armed traps
          // animated on trigger but never actually hurt the player.
          if (h.buttonControlled && (armedUntil.get(h.id) ?? 0) <= matchElapsedMs) continue;
          const pulsing = !h.alwaysActive && !h.buttonControlled && (hazardActive.get(h.id) ?? false);
          if (!h.alwaysActive && !h.buttonControlled && !pulsing) continue;
          const active =
            h.alwaysActive || h.buttonControlled || pulsing;
          if (
            !isPlayerOverlappingObstacle(
              body,
              {
                x: h.x,
                y: h.y,
                z: h.z,
                width: h.width,
                depth: h.depth,
                height: h.height,
                active,
              },
              PLAYER_RADIUS,
              PLAYER_HEIGHT
            )
          ) {
            continue;
          }
          // Berserk = damage immunity while active (mirrors the server's
          // damagePlayer() early-return on isBerserkActive).
          if (isBerserkActive(abilityHost, Date.now())) continue;
          if (h.instantKill) {
            if (hpLocal > 0) playTrapHitSfx(h);
            hpLocal = 0;
            setHp(0);
            continue;
          }
          const last = lastDamageAt.get(h.id) ?? 0;
          if (now - last >= Math.max(120, h.intervalMs * 0.35)) {
            lastDamageAt.set(h.id, now);
            hpLocal = Math.max(0, hpLocal - h.damage);
            setHp(hpLocal);
            playTrapHitSfx(h);
          }
        }

        runEntityPluginScripts({
          entities: playDoc.entities,
          player: { x: body.x, y: body.y, z: body.z },
          dt,
          damage: (amount) => {
            hpLocal = Math.max(0, hpLocal - amount);
            setHp(hpLocal);
          },
        });
        emitPlaytest('tick', {
          dt,
          hp: hpLocal,
          x: body.x,
          y: body.y,
          z: body.z,
          mapId,
        });

        // Teleporters
        for (const t of teleports) {
          const cd = teleportCooldownUntil.get(t.id) ?? 0;
          if (now < cd) continue;
          const halfW = t.width / 2 + 0.3;
          const halfD = t.depth / 2 + 0.3;
          if (
            Math.abs(body.x - t.x) <= halfW &&
            Math.abs(body.y - t.y) <= halfD &&
            body.z >= t.z - 0.4 &&
            body.z <= t.z + Math.max(t.height, 1.2)
          ) {
            body.x = t.targetX;
            body.y = t.targetY;
            body.z = t.targetZ;
            body.vz = 0;
            snapBodyToPads(body, pads);
            teleportCooldownUntil.set(t.id, now + t.cooldownMs);
            playSound('teleport');
          }
        }
        }
      }

      // Gated behind the same dev-only flag as addCollisionPadMeshes above —
      // this telemetry (raw z/grounded/support-alignment) was rendering
      // unconditionally for every Play Test session regardless of the flag.
      if (SHOW_COLLISION_DEBUG && now - lastDebugAt > 150) {
        lastDebugAt = now;
        // Show the pad actually holding the player up (scratch.supportPadId),
        // not just whatever's nearest by XY distance — a nearby-but-unrelated
        // pad reads as a false "sunk" warning even when you're standing
        // correctly on a different one right next to it.
        const support = scratch.supportPadId ? pads.find((p) => p.id === scratch.supportPadId) : undefined;
        const delta = support ? body.z - support.z : NaN;
        setDebugHud(
          support
            ? `z=${body.z.toFixed(2)}  grounded=${body.isGrounded}  support=${support.id}  supportTopZ=${support.z.toFixed(2)}  Δ(z-top)=${delta.toFixed(2)}${Math.abs(delta) > 0.02 ? '  ⚠ MISALIGNED' : '  ✓ flush'}`
            : `z=${body.z.toFixed(2)}  grounded=${body.isGrounded}  support=none (airborne)`
        );
      }

      // --- Variable-rate rendering: camera, mesh smoothing, animation —
      // runs once per rendered frame regardless of how many physics ticks
      // the accumulator ran above, using the body's latest simulated state.
      for (const [id, motion] of motionVisual) {
        const root = roots.get(id);
        if (!root) continue;
        const u = movingPlatformU(matchElapsedMs, motion.periodMs, motion.phaseMs);
        root.position.set(
          motion.rest[0] + motion.offset[0] * u,
          motion.rest[1] + motion.offset[1] * u,
          motion.rest[2] + motion.offset[2] * u
        );
      }

      if (wrSamples.length && showGhostRef.current) {
        const pose = sampleGhostAt(wrSamples, matchElapsedMs);
        if (pose) applyGhostPose(ghostMesh, pose);
        else ghostMesh.visible = false;
      } else {
        ghostMesh.visible = false;
      }

      // Blend between the previous and current simulated tick using the
      // leftover accumulator time, instead of snapping straight to `body`
      // (which only changes once per 30Hz tick) — see prevSimX/Y/Z above.
      // Skip the blend on a teleport/respawn-sized jump so the character
      // doesn't visibly slide across the map for one frame.
      const tickAlpha = FIXED_DT > 0 ? Math.min(1, Math.max(0, accumulator / FIXED_DT)) : 1;
      const jumpDist = Math.hypot(body.x - prevSimX, body.y - prevSimY, body.z - prevSimZ);
      const simX = jumpDist > 8 ? body.x : prevSimX + (body.x - prevSimX) * tickAlpha;
      const simY = jumpDist > 8 ? body.y : prevSimY + (body.y - prevSimY) * tickAlpha;
      const simZ = jumpDist > 8 ? body.z : prevSimZ + (body.z - prevSimZ) * tickAlpha;
      const [tx, ty, tz] = simToThree(simX, simY, simZ);
      // Soften visual/camera height on stepped ramps so Play Test matches live feel.
      if (smoothCamY === null || Math.abs(smoothCamY - ty) > 3.5) {
        smoothCamY = ty;
      } else {
        const yLerp = 1 - Math.pow(0.001, frameDt * 16);
        smoothCamY += (ty - smoothCamY) * Math.min(1, yLerp);
      }
      playerPos.set(tx, smoothCamY, tz);

      // Player mesh height: sharp snap while grounded (matches the true
      // continuous ramp surface instead of lagging into it), softer while
      // airborne so jumps/falls still look smooth. See `meshY` comment above.
      if (meshY === null || Math.abs(meshY - ty) > 3.5) {
        meshY = ty;
      } else {
        const meshSharpness = body.isGrounded ? 40 : 16;
        const meshLerp = 1 - Math.pow(0.001, frameDt * meshSharpness);
        meshY += (ty - meshY) * Math.min(1, meshLerp);
      }

      const liveTps = tpsRef.current;
      speedFx = stepSpeedFx(
        speedFx,
        gaitKeys.sprint && (wishFwd !== 0 || wishStrafe !== 0),
        scratch.slideMs > 0,
        Math.hypot(scratch.velX, scratch.velY),
        frameDt
      );
      sprintParticles.update(frameDt, speedFx);
      speedOverlay.style.opacity = String(speedFx);
      const wideFov = liveTps.camera.fov + speedFx * SPEED_FOV_KICK;
      pitch = THREE.MathUtils.clamp(pitch, liveTps.camera.pitchMin, liveTps.camera.pitchMax);

      const combatFeel = ensureCombatSettings(playDoc);
      if (!body.isGrounded) airFallSpeed = Math.max(0, -body.vz);
      else if (airFallSpeed > 0) {
        const hit = landingImpact(airFallSpeed);
        if (hit > 0) {
          shakeAmp = Math.max(shakeAmp, (combatFeel.shakeOnLand ?? 0) * hit);
          landDip = Math.min(0.45, 0.14 * hit);
          // The physics floor height: the drawn position still trails mid-air.
          shotFx.dust(new THREE.Vector3(tx, body.z + liveTps.player.offsetY, tz), hit);
        }
        airFallSpeed = 0;
      }
      landDip *= Math.max(0, 1 - frameDt * 9);
      if (hpLocal < lastHpForShake) {
        const lost = lastHpForShake - hpLocal;
        shakeAmp = Math.max(shakeAmp, combatFeel.shakeOnHit ?? 0);
        if (lost > 0.5) lines('hurt', Math.min(0.95, 0.4 + lost / 60));
        if (lost >= 4) screenFx.splat('blood', Math.min(0.8, lost / 70));
        if (lost >= 3 && playerRoot) shotFx.anime.hurt(playerRoot.position.clone().setY(playerRoot.position.y + 1.25), lost);
      }
      lastHpForShake = hpLocal;
      const recover = (combatFeel.recoilRecoverySpeed * Math.PI) / 180;
      // Eases back, so a big kick stays up long enough to be felt.
      recoilPitch = Math.max(0, recoilPitch - Math.min(recover * frameDt, recoilPitch * frameDt * 6 + 0.001));
      shakeAmp *= Math.max(0, 1 - frameDt * 8);
      shotFx.update(frameDt);
      if (playerRoot) powerFx.trackActor('local', abilityHost.ability, playerRoot.position);
      if (playerRoot) powerupFx.trackActor('local', localPowerups.asNet(), playerRoot.position, { alive: hpLocal > 0 });
      powerFx.update(frameDt);
      powerupFx.update(frameDt);
      if (reactiveDir.size > 0) {
        const standing = new Set<string>();
        const sup = scratch.supportPadId;
        if (sup) {
          for (const p of pads) if ((p.id === sup || p.entityId === sup) && p.entityId) standing.add(p.entityId);
        }
        reactiveDir.update(frameDt, performance.now(), standing);
      }
      reactiveFx.update(frameDt, camera);
      shakeAmp = Math.max(shakeAmp, powerFx.consumeShake(), powerupFx.consumeShake(), reactiveFx.consumeShake());
      weaponKick *= Math.max(0, 1 - frameDt * 12);
      const shakeX = (Math.random() - 0.5) * 2 * shakeAmp;
      const shakeY = (Math.random() - 0.5) * 2 * shakeAmp;

      const lean = cameraLean({
        dt: frameDt,
        strafe: wishStrafe,
        sliding: scratch.slideMs > 0,
        grounded: body.isGrounded,
        speed: Math.hypot(scratch.velX, scratch.velY),
        yaw,
        aiming: aimNow,
        amount: combatFeel.cameraSway,
      });
      leanBob = lean.bob;
      leanRoll = lean.roll;
      camTarget.copy(playerPos).y += leanBob - landDip;
      const inspectState = inspectCam.update(frameDt);
      updateFollowCamera(
        camera,
        camTarget,
        yaw + shakeX * 0.35 + inspectState.yawOffset,
        pitch + recoilPitch + shakeY * 0.5 + inspectState.pitchOffset,
        frameDt,
        inspectCameraOpts(
        aimNow
          ? {
              ...liveTps.camera,
              boomDistance: Math.max(2.2, liveTps.camera.boomDistance * 0.72),
              shoulder:
                liveTps.camera.shoulder === 0
                  ? 0.42
                  : liveTps.camera.shoulder + Math.sign(liveTps.camera.shoulder) * 0.35,
              followSharpness: liveTps.camera.followSharpness + 8,
              collidables: cameraCollidables,
            }
          : { ...liveTps.camera, fov: wideFov, collidables: cameraCollidables },
        inspectState.blend)
      );

      camera.rotateZ(leanRoll);
      if (scopeLevel > 0) {
        placeScopeCamera(camera, playerPos, yaw, pitch + recoilPitch, scopeFovs[scopeLevel - 1]!);
      }

      const colliding = new Set<string>();
      roots.forEach((root, id) => {
        if (playerPos.distanceTo(root.position) < 1.2) colliding.add(id);
      });

      if (playerRoot && playerId) {
        playerRoot.visible =
          scopeLevel === 0 &&
          !(liveTps.player.hideWhenClose && liveTps.camera.boomDistance < liveTps.player.hideDistance);
        playerRoot.position.set(tx, (meshY ?? ty) + liveTps.player.offsetY, tz);
        {
          const trailNow = performance.now();
          powerupTrails.update(
            'local',
            localPowerups.trail,
            playAnim?.backAnchor(trailAnchor)
              ? trailAnchor
              : trailAnchor.set(playerRoot.position.x, playerRoot.position.y + PLAYER_HEIGHT * 0.6, playerRoot.position.z),
            playerRoot.rotation.y,
            Math.min(0.05, (trailNow - lastTrailAt) / 1000),
            hpLocal <= 0
          );
          lastTrailAt = trailNow;
        }
        const raging = abilityHost.ability.berserkEndsAt > Date.now() && hpLocal > 0;
        berserkGrowth += ((raging ? 1.55 : 1) - berserkGrowth) * Math.min(1, frameDt * 7);
        const tpsScale = (liveTps.player.scale || 1) * berserkGrowth;
        const squash = playAnim?.squash ?? 0;
        playerRoot.scale.set(
          playerBaseScale[0] * tpsScale * (1 - squash * 0.6),
          playerBaseScale[1] * tpsScale * (1 + squash),
          playerBaseScale[2] * tpsScale * (1 - squash * 0.6)
        );
        // GTA: RMB aim = face camera + strafe; free = face walk direction
        // A flip keeps its facing, so the camera can look around mid-air.
        const facingLocked = aimNow || performance.now() < drawnUntil;
        if (scratch.flipMs <= 0 && !scratch.wallAction) {
          const targetYaw =
            scratch.wallRunMs > 0
              ? Math.atan2(scratch.velY, scratch.velX)
              : facingLocked
                ? yaw
                : computeLocomotionFacingYaw(yaw, wishFwd, wishStrafe, bodyYaw);
          bodyYaw = stepBodyYaw(
            bodyYaw,
            targetYaw,
            frameDt,
            facingLocked ? AIM_TURN_SPEED : MOVE_TURN_SPEED
          );
        }
        playerRoot.rotation.y =
          bodyYaw + (liveTps.player.yawOffsetDeg * Math.PI) / 180;
        // Visibility power: fade the local model so a map author can
        // confirm it's actually toggling (no other players in solo Play
        // Test to actually hide it from, so this is a visual self-check).
        const invisibleNow = isInvisibleActive(abilityHost, Date.now());
        if (invisibleNow !== wasInvisibleForMaterial) {
          wasInvisibleForMaterial = invisibleNow;
          playerRoot.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh || !mesh.material) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              std.transparent = true;
              std.opacity = invisibleNow ? 0.25 : 1;
              std.needsUpdate = true;
            }
          });
        }
        wasGrounded = body.isGrounded;
        if (hpLocal <= 0 && wasAliveForSound) playSound('player_death');
        wasAliveForSound = hpLocal > 0;

        bots.update(frameDt, {
          collidables: cameraCollidables,
          target: playerPos,
          targetAlive: hpLocal > 0 && !finishedLocal,
          camera,
          now: performance.now(),
          damagePlayer: (amount) => {
            if (hpLocal <= 0) return;
            hpLocal = Math.max(0, hpLocal - amount);
            setHp(hpLocal);
            playSound('hit_taken');
          },
          onAttack: (w) =>
            playWeaponFireSfx(w.id === HANDS_ID ? HANDS_ID : packWeaponUrl(w.id), w.kind, { volume: 0.45 }),
        });
        const weaponAtt = handsOnly
          ? undefined
          : playWeaponAtt ?? findWeaponAttachment(previewSkins ? avatarEntity?.playerSkins : undefined);
        const combat = handsOnly
          ? {
              ...defaultCombatForKind('melee'),
              damage: heavyPunch ? BARE_HANDS.damage * 2.5 : BARE_HANDS.damage,
              range: BARE_HANDS.range,
              cooldownMs: BARE_HANDS.cooldownMs,
              attackStyle: 'punch' as const,
            }
          : resolveWeaponCombat(weaponAtt);
        const wepDef = playWepDef;
        scopeFovs = scopeLevels(combat.fireMode, combat.adsZoomFov);
        heldKind = combat.kind;

        if (joy?.consumeAttackPulse()) attackPulse = true;
        const shootHeld =
          attackPulse ||
          mouseButtons.has(0) ||
          !!joy?.isAttackHeld();
        const fireMode = combat.fireMode || 'semi';
        const wantFire = heavyPunch || (fireMode === 'auto' ? shootHeld : attackPulse);
        const fireEdge = wantFire && !wasWantFire;
        wasWantFire = wantFire;
        attackPulse = false;

        const magSize = combat.kind === 'hitscan' ? Math.max(0, combat.magSize ?? 12) : 0;
        const reloadMs = Math.max(200, combat.reloadMs ?? 1600);
        if (mag < 0) {
          mag = magSize;
          reserve = combat.reserveAmmo ?? magSize * 4;
        }
        const unlimited = isUnlimitedAmmoActive(abilityHost, Date.now());
        const reloading = reloadEndsAt > 0 && now < reloadEndsAt;
        if (reloadEndsAt > 0 && now >= reloadEndsAt) {
          const need = Math.max(0, magSize - mag);
          const take = Math.min(need, reserve);
          mag += take;
          reserve -= take;
          reloadEndsAt = 0;
        }
        const reloadHeld = keyBindToCodes(bindingsRef.current.reload).some((c) => keys.has(c));
        if (reloadHeld && !wasReloadHeld && magSize > 0 && mag < magSize && reserve > 0 && !reloading) {
          reloadEndsAt = now + reloadMs;
          playProc.reloadAt = performance.now();
          playProc.reloadMs = reloadMs;
          playAnim?.triggerReload(reloadMs);
          playWeaponReloadSfx(playWeaponModel, { durationMs: reloadMs });
        }
        wasReloadHeld = reloadHeld;

        if (wantFire) {
          const effectiveCooldownMs = unlimited
            ? Math.min(combat.cooldownMs, 80)
            : combat.cooldownMs;
          if (heavyPunch || now - lastAttackAt >= effectiveCooldownMs) {
            if (magSize > 0 && !unlimited && (reloading || mag <= 0)) {
              if (fireEdge) playSound('weapon_empty');
              lastAttackAt = now;
            } else {
              lastAttackAt = now;
              playProc.fireAt = performance.now();
              if (magSize > 0 && !unlimited) mag = Math.max(0, mag - 1);
              playWeaponFireSfx(playWeaponModel, combat.kind, {
                autoCooldownMs: fireMode === 'auto' ? effectiveCooldownMs : undefined,
                heavy: heavyPunch,
              });
              if (combat.kind === 'melee') meleeUntil = now + 500;
              drawnUntil = performance.now() + DRAWN_LINGER_MS;
              playAnim?.setStance(playStance);
              playAnim?.triggerAttack(
                heavyPunch ? 'heavy' : (combat.attackStyle ?? 'attack'),
                combat.cooldownMs
              );
              if (combat.kind !== 'melee') {
                playAnim?.triggerShot(shotKickStrength(weaponSfxFamily(playWeaponModel)));
              }
              const acc = shotAccuracy({
                grounded: body.isGrounded,
                crouching: crouch,
                sliding: scratch.slideMs > 0,
                sprinting: sprint,
                moveMag: Math.min(1, Math.hypot(wishFwd, wishStrafe)),
                sinceLandMs: accLandedAt ? performance.now() - accLandedAt : Infinity,
              });
              // Aim error for this shot: the practice bots and the tracer both follow it.
              const err = scatterOffset(combat.kind === 'hitscan' ? acc.scatter : 0);
              const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
              impactNdc.set(Math.tan(err.yaw) / (tanHalf * camera.aspect), Math.tan(err.pitch) / tanHalf);
              const kickDeg =
                (wepDef?.recoilKickDeg || combatFeel.recoilKickDeg || 2) *
                recoilScale(playWeaponModel, combat.kind) *
                acc.recoilScale;
              // Each gun sprays in its own fixed pattern: up, and a little to one side.
              const spray = recoilTracker.next(playWeaponModel, combat.kind, now, combat.cooldownMs);
              recoilPitch += (kickDeg * spray.pitch * Math.PI) / 180;
              yaw -= (kickDeg * spray.yaw * Math.PI) / 180;
              shakeAmp = Math.max(shakeAmp, combatFeel.shakeOnFire ?? 0.015);
              weaponKick = Math.max(
                weaponKick,
                wepDef?.weaponKickZ ?? combatFeel.weaponKickZ ?? 0
              );
              if (combat.kind === 'hitscan') {
                kickCrosshair(combatFeel.crosshairBloomPx * acc.coneScale);
                const holder = playerRoot ? findWeaponHolder(playerRoot) : null;
                const muzzle = new THREE.Vector3();
                const barrel = new THREE.Vector3();
                if (holder && weaponMuzzle(holder, muzzle, barrel)) {
                  if (scopeLevel === 0) shotFx.muzzleBlast(muzzle, barrel, combatFeel.muzzleFlash);
                  impactRay.setFromCamera(impactNdc, camera);
                  shotFx.shoot(muzzle, impactRay.ray, Math.max(1.2, combat.range), cameraCollidables, combatFeel, playerRoot, {
                    pellets: packDefFor(playWeaponModel ?? '')?.pellets,
                    spread: 0.35,
                  });
                }
              }
              let metalHit = false;
              let wallDist = Infinity;
              if (combat.kind !== 'cosmetic') {
                const cosP = Math.cos(pitch);
                const sinP = Math.sin(pitch);
                const forward = new THREE.Vector3(
                  Math.sin(yaw) * cosP,
                  sinP,
                  Math.cos(yaw) * cosP
                );
                const reach = Math.max(1.2, combat.range);
                const eye = playerPos.clone().add(new THREE.Vector3(0, 1.5, 0));
                const aimPoint = eye
                  .clone()
                  .addScaledVector(forward, Math.min(reach, combat.kind === 'hitscan' ? 3.2 : 2.4));
                const hitRadius = combat.kind === 'hitscan' ? 1.6 : Math.max(1.35, reach * 0.55);
                roots.forEach((root, id) => {
                  if (root.position.distanceTo(aimPoint) > hitRadius) return;
                  const ent = playDoc.entities.find((e) => e.id === id);
                  if (!ent) return;
                  if (ent.animation?.trigger === 'interact' || ent.kind === 'button') {
                    colliding.add(id);
                    director.evaluateTriggers([ent], playerPos, true, colliding);
                  }
                });
                if (combat.kind === 'hitscan' && cameraCollidables.length) {
                  impactRay.setFromCamera(impactNdc, camera);
                  impactRay.far = reach;
                  const hits = impactRay.intersectObjects(cameraCollidables, true);
                  for (const h of hits) {
                    if (h.distance < 0.4) continue;
                    let skip = false;
                    let obj: THREE.Object3D | null = h.object;
                    while (obj) {
                      if (obj === playerRoot) {
                        skip = true;
                        break;
                      }
                      obj = obj.parent;
                    }
                    if (!skip) {
                      metalHit = true;
                      wallDist = h.distance;
                      const reactiveId = reactiveDir.idOf(h.object);
                      if (reactiveId) {
                        reactiveDir.hit(
                          reactiveId,
                          combat.damage * Math.max(1, combat.pellets ?? 1),
                          'bullet',
                          h.point.clone(),
                          impactRay.ray.direction.clone()
                        );
                      }
                      break;
                    }
                  }
                }
              }
              // Practice bots.
              let botHit = false;
              const nowT = performance.now();
              if (combat.kind === 'hitscan') {
                impactRay.setFromCamera(impactNdc, camera);
                const camDist = camera.position.distanceTo(playerPos);
                const hit = bots.hitscan(impactRay.ray, Math.min(wallDist, combat.range + camDist));
                if (hit) {
                  const shotgun = (combat.pellets ?? 1) > 1;
                  const fall = shotgun ? 1 - Math.min(0.7, (hit.dist / Math.max(1, combat.range + camDist)) * 0.7) : 1;
                  const dmg = combat.damage * (shotgun ? combat.pellets ?? 1 : 1) * fall * (hit.head ? 1.5 : 1);
                  const died = bots.damage(hit.id, dmg, nowT);
                  botHit = true;
                  // Hit tag: floating number (gold on a headshot), marker, sounds.
                  damageFx.spawn(hit.point.z, hit.point.x, hit.point.y, dmg, hit.head ? 'monster' : 'player');
                  setHitMarker((h) => ({ token: h.token + 1, kind: hit.head ? 'monster' : 'player' }));
                  strike(hit.point, dmg, false, hit.head, died);
                  if (hit.head) playSound('hit_metal');
                  if (died) playSound('player_death', { volume: 0.7 });
                }
              } else if (combat.kind === 'melee') {
                const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
                if (reactiveDir.size > 0) reactiveDir.hitNear(simFeet(), fwd, Math.max(1.4, combat.range), combat.damage);
                const ids = bots.meleeTargets(playerPos.clone().setY(playerPos.y + 1.1), fwd, combat.range);
                ids.forEach((id) => {
                  const at = bots.positionOf(id);
                  const died = bots.damage(id, combat.damage, nowT);
                  if (at) damageFx.spawn(at.z, at.x, at.y + 1.5, combat.damage, 'player');
                  if (at) strike(at.clone().setY(at.y + 1.25), combat.damage, true, false, died);
                  if (died) playSound('player_death', { volume: 0.7 });
                });
                botHit = ids.length > 0;
                if (botHit) setHitMarker((h) => ({ token: h.token + 1, kind: 'player' }));
              }
              if (botHit) playSound('hit_dealt');
              const cue = pendingImpactCue({
                fireKind: combat.kind,
                hitConfirmed: botHit,
                metalHit,
                bareHands: playWeaponModel === HANDS_ID,
              });
              if (cue) playSound(cue);
            }
          }
        }
        const nextAmmo =
          magSize > 0
            ? reloading || (reloadEndsAt > 0 && now < reloadEndsAt)
              ? 'RELOADING…'
              : `${Math.max(0, mag)} / ${Math.max(0, reserve)}`
            : '';
        if (nextAmmo !== lastAmmoLabel) {
          lastAmmoLabel = nextAmmo;
          setAmmoUi(nextAmmo);
        }

        const proc = computeWeaponProcOffsets(
          playProc,
          performance.now(),
          combat.kind,
          playProcSettings
        );
        const drawn =
          playStance === 'melee' ||
          (!!playGrip && !wepDef?.backPosition) ||
          aimNow ||
          (reloadEndsAt > 0 && now < reloadEndsAt) ||
          performance.now() < drawnUntil;
        if (wepDef && playAuthoredGrip && playGrip) {
          const grip = playAuthoredGrip;
          applyWeaponSlotPose(
            playerRoot,
            [0, 0, 0],
            drawn ? grip.rotation : (grip.backRotation ?? grip.rotation),
            [grip.scale, grip.scale, grip.scale]
          );
        } else if (wepDef) {
          const [hx, hy, hz] = drawn ? wepDef.holdPosition : wepDef.backPosition;
          const [rx, ry, rz] = drawn ? wepDef.holdRotation : wepDef.backRotation;
          const RAD2DEG = 180 / Math.PI;
          // With a hand grip the position and procedural motion are applied
          // after the body is posed; only rotation / scale matter here.
          const move = drawn && !playGrip;
          applyWeaponSlotPose(
            playerRoot,
            move ? [hx, hy + proc.py, hz + weaponKick + proc.pz] : [hx, hy, hz],
            move ? [rx + proc.rx * RAD2DEG, ry, rz + proc.rz * RAD2DEG] : [rx, ry, rz],
            drawn ? wepDef.holdScale : wepDef.backScale
          );
        }

        playMotion.track(playerRoot.position.x, playerRoot.position.z, frameDt);
        const locked = aimNow || performance.now() < drawnUntil;
        const gait = playMotion.gait(bodyYaw, locked, wishFwd, wishStrafe);
        if (playAnim) {
          if (animHp !== null && hpLocal < animHp && hpLocal > 0) playAnim.triggerHit(Math.min(1.4, 0.5 + (animHp - hpLocal) / 40));
          animHp = hpLocal;
          playAnim.setStance(drawn || !playGrip ? playStance : 'unarmed');
          playAnim.setArmPose(playGrip?.arms);
          playAnim.setWeaponMoves(playGrip?.moves);
          camera.getWorldDirection(aimDir);
          aimPitchNow = Math.asin(THREE.MathUtils.clamp(aimDir.y, -1, 1));
          playAnim.setAimPitch(locked ? aimPitchNow : 0);
          playAnim.setVitality(hpLocal / 100);
          playAnim.update(frameDt, {
            alive: hpLocal > 0,
            ...gait,
            sprint,
            grounded: body.isGrounded,
            crouch,
            sliding: scratch.slideMs > 0,
            flipping: scratch.flipMs > 0,
            aiming: aimNow,
            facingLocked: locked,
            wallRun: scratch.wallRunSide,
            wallAction: scratch.wallAction,
            powerupFx: localPowerups.fxSeq,
            slam:
              abilityHost.ability.slamEndsAt > Date.now()
                ? 'leap'
                : abilityHost.ability.slamImpactAt > 0 && Date.now() - abilityHost.ability.slamImpactAt < 650
                  ? 'impact'
                  : null,
            flying: abilityHost.ability.flyEndsAt > Date.now(),
            grappling: abilityHost.ability.hookEndsAt > Date.now(),
            customMoveId: scratch.customMoveActiveId,
          });
          const holder = playGrip ? findWeaponHolder(playerRoot) : null;
          if (holder && playGrip) {
            const feel = ensureCombatSettings(playDoc);
            playAnim.placeWeapon(holder, {
              drawn,
              handOffset: playGrip.offset,
              support: playGrip.support,
              backPosition: playAuthoredGrip ? playAuthoredGrip.backPosition : wepDef?.backPosition,
              proc: { ...proc, pz: proc.pz + weaponKick },
              sway: weaponSwayAngles(now * 0.001, {
                enabled: feel.swayEnabled,
                amplitudeDeg: feel.swayAmplitudeDeg,
                speedHz: feel.swaySpeedHz,
                moveMult: feel.swayMoveMult,
                moving: gait.speed > 0.3,
              }),
            });
          }
        }
      }

      director.evaluateTriggers(playDoc.entities, playerPos, interactPulse, colliding);
      interactPulse = false;
      if (joy?.consumeActionPulse()) {
        director.evaluateTriggers(playDoc.entities, playerPos, true, colliding);
      }

      director.update(frameDt);
      solidFxDirector.update(frameDt);
      if (playerRoot) {
        const swayCombat = ensureCombatSettings(playDoc);
        tickSkinAttachments(playerRoot, frameDt, now * 0.001, {
          enabled: swayCombat.swayEnabled && !playGrip,
          amplitudeDeg: swayCombat.swayAmplitudeDeg,
          speedHz: swayCombat.swaySpeedHz,
          moveMult: swayCombat.swayMoveMult,
          moving: Math.abs(wishFwd) + Math.abs(wishStrafe) > 0.05,
        });
      }

      damageFx.update(frameDt, camera, host.clientWidth, host.clientHeight);
      screenFx.strength = matchSettingsRef.current.screenSplatter;
      screenFx.update(frameDt, envHandle.lens(camera, cameraCollidables, frameDt));

      envHandle.tick(renderer, scene, camera, frameDt);
      if (matchSettingsRef.current.bloom) bloom.render();
      else renderLive(renderer, scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      unregisterParity();
      damageFx.dispose();
      screenFx.dispose();
      movementSounds.stop();
      stopIngameMusic();
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      stopCtrlGuard();
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
      shotFx.dispose();
      sprintParticles.dispose();
      powerFx.dispose();
      powerupFx.dispose();
      speedOverlay.remove();
      host.removeEventListener('contextmenu', onContextMenu);
      bots.clear();
      spawnBotRef.current = null;
      setTestBots(null);
      joy?.destroy();
      joystickRef.current = null;
      if (document.pointerLockElement) document.exitPointerLock?.();
      envHandle.dispose();
      director.clear();
      playAnim?.dispose();
      solidFxDirector.clear();
      reactiveDir.clear();
      reactiveFx.dispose();
      // Every entity mesh here mixes uniquely-created geometry (hammer
      // solids, placeholders, the fallback capsule, floor, ghost) with
      // cache-derived GLB parts (loadAnimatedPrefab / loadPlayerAvatar —
      // geometry shared with a module-level cache, see
      // disposeClonedMaterials's doc comment). renderer.dispose() alone only
      // frees renderer-owned GPU state, not per-object geometry/material/
      // texture buffers — without disposeClonedMaterials, every Play Test
      // open/close leaked the whole loaded scene's materials, and without
      // disposeOwnedGeometry it additionally leaked every uniquely-built
      // mesh's vertex/index buffers (GLB-cached geometry is deliberately
      // left alone — see disposeOwnedGeometry's doc comment).
      if (playerRoot) {
        disposeClonedMaterials(playerRoot);
        disposeOwnedGeometry(playerRoot);
      }
      disposeClonedMaterials(ghostMesh);
      disposeOwnedGeometry(ghostMesh);
      disposeClonedMaterials(floor);
      disposeOwnedGeometry(floor);
      sceneryBatch?.dispose();
      roots.forEach((root) => {
        disposeClonedMaterials(root);
        disposeOwnedGeometry(root);
      });
      powerupsDisposed = true;
      applyPowersRef.current = null;
      resetPowersRef.current = null;
      powerupTrails.dispose();
      bloom.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, [doc, previewSkins, embedded, mapId, playTestRole]);

  return (
    <div
      ref={shellRef}
      className={`${embedded ? 'absolute inset-0 z-0' : 'fixed inset-0 z-[9999]'} bg-black flex flex-col`}
    >
      <div className={`${embedded ? 'h-9 px-3' : 'h-11 px-4'} flex items-center gap-3 bg-black/80 border-b border-white/10 relative z-[60]`}>
        <span className="text-sm font-bold text-emerald-300 tracking-wide uppercase shrink-0 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          {embedded ? 'Map Preview' : 'Play Test'}
        </span>
        {playTestRole && (
          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider uppercase ${
            playTestRole === 'trapper' || playTestRole === 'team_a'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
          }`}>
            {playTestRole}
          </span>
        )}
        <span className="text-[10px] sm:text-xs text-white/50 truncate min-w-0">
          {isTouch
            ? '3rd person · Left move · Right look · Jump / Use / Attack'
            : `${formatBindKey(bindings.aim)} aim · Mouse look · ${formatBindKey(bindings.pause)} pause`}
        </span>
        <div className="ml-4 flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black tracking-wider text-rose-400 uppercase">HP</span>
            <div className="w-28 h-2.5 rounded-full bg-black/60 border border-white/10 overflow-hidden shadow-inner">
              <div
                className={`h-full transition-all duration-150 ${
                  hp <= 25 ? 'bg-rose-500' : hp <= 50 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hp))}%` }}
              />
            </div>
            <span className={`tabular-nums font-bold text-xs ${hp <= 25 ? 'text-rose-400' : 'text-white/80'}`}>{hp}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black tracking-wider text-sky-400 uppercase">EN</span>
            <div className="w-24 h-2.5 rounded-full bg-black/60 border border-white/10 overflow-hidden shadow-inner">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-75"
                style={{ width: `${Math.max(0, Math.min(100, energyUi))}%` }}
              />
            </div>
            <span className="tabular-nums font-bold text-xs text-sky-200">{energyUi}</span>
          </div>

          {ammoUi ? (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 border border-white/10">
              <span className="text-[10px] text-white/40 uppercase font-bold">Ammo</span>
              <span className="text-amber-300 font-black tabular-nums text-xs whitespace-nowrap">{ammoUi}</span>
            </div>
          ) : null}
        </div>
        <div className="ml-3 flex items-end gap-1.5">
          {getActivePowerDefinitions()
            .filter((def) => getAbilitySlotKind(def.key) !== null)
            .map((def) => {
              const slot = getAbilitySlotKind(def.key)!;
              const fields = ABILITY_UI_FIELDS[slot];
              return (
                <AbilityRingIcon
                  key={def.key}
                  icon={def.icon}
                  cooldownMs={getCooldownForAbility(def.key)}
                  cooldownEndsAt={(abilityUi as unknown as Record<string, number>)[fields.cooldownEndsAt] ?? 0}
                  buffEndsAt={(abilityUi as unknown as Record<string, number>)[fields.endsAt] ?? 0}
                  energyCost={getEnergyCostForAbility(def.key)}
                  playerEnergy={energyUi}
                />
              );
            })}
        </div>
        {powerupNet && (
          <PowerupHud
            customMoves={powerupNet}
            keys={[1, 2, 3, 4, 5].map((n) => bindingsRef.current[`powerup_${n}` as KeyBindAction])}
            className="ml-3 flex items-end gap-1.5 scale-75 origin-bottom-left"
          />
        )}
        <div className="flex-1" />
        {ghostLabel && (
          <button
            type="button"
            className={`mr-2 text-[10px] sm:text-xs px-2 py-1 rounded border ${
              showGhost
                ? 'border-sky-400/50 text-sky-200 bg-sky-500/15'
                : 'border-white/15 text-white/40'
            }`}
            onClick={() => setShowGhost((v) => !v)}
            title="Toggle WR ghost"
          >
            Ghost {showGhost ? 'ON' : 'OFF'} · {ghostLabel}
          </button>
        )}
        {ghostResult && (
          <span className="mr-2 text-[10px] sm:text-xs text-amber-300 font-semibold">{ghostResult}</span>
        )}
        {onClose && (
          <Button size="sm" variant="destructive" onClick={onClose}>
            <X className="w-4 h-4 mr-1" /> {embedded ? 'Close' : 'Exit Test'}
          </Button>
        )}
      </div>
      <div className="flex-1 relative min-h-0">
        <div ref={hostRef} className="absolute inset-0 touch-none" />
        {zoneMsg && (
          <div className="pointer-events-none absolute left-1/2 top-24 z-[60] -translate-x-1/2 border border-white/15 bg-black/70 px-4 py-1.5 text-sm font-semibold text-white">{zoneMsg}</div>
        )}
        <Crosshair visible={aimingHud && !scopeHud} style={tpsHud.crosshair} />
        <HitMarker token={hitMarker.token} kind={hitMarker.kind} />
        <DamageFlash health={hp} />
        <ImpactLines token={impact.token} kind={impact.kind} strength={impact.strength} />
        {scopeHud > 0 && <SniperScope level={scopeHud} />}
        {!loading && (
          <CustomHud
            settings={hudDesign}
            data={{
              hp,
              energy: energyUi,
              level: 1,
              levelPercent: 0,
              username: 'You',
              roleLabel:
                playTestRole === 'team_a' || playTestRole === 'team_b'
                  ? playTestRole === 'team_a'
                    ? 'TEAM A'
                    : 'TEAM B'
                  : playTestRole === 'trapper'
                    ? 'TRAPPER'
                    : playMode === 'horde'
                      ? 'SURVIVOR'
                      : playMode === 'competitive' || playMode === 'battleroyale'
                        ? 'PLAYER'
                        : 'RUNNER',
              timeLabel: `${Math.floor(playSeconds / 60)}:${String(playSeconds % 60).padStart(2, '0')}`,
              aliveLabel:
                playTestRole === 'team_a' || playTestRole === 'team_b'
                  ? 'ALIVE: 1'
                  : playTestRole === 'trapper'
                    ? 'HUNT'
                    : playMode === 'horde'
                      ? 'SURVIVORS: 1'
                      : playMode === 'competitive' || playMode === 'battleroyale'
                        ? 'ALIVE: 1'
                        : 'RUNNERS LEFT: 1',
              hints: `I All weapons · N Bots · P Powers · ${WEAPON_SLOT_HINT} · 4 Hands // ${defaultHudHints()}`,
              weapon: {
                name: hudWeapon?.name ?? '',
                modelUrl: hudWeapon?.model ?? '',
                textureUrl: hudWeapon?.texture,
                ammo: ammoUi,
              },
            }}
          />
        )}
        <div
          ref={chargeRef}
          className="pointer-events-none absolute left-1/2 top-[56%] z-[60] h-1 w-24 -translate-x-1/2 overflow-hidden rounded bg-white/20 opacity-0"
        >
          <div className="h-full w-0 bg-amber-300" />
        </div>
        {debugHud && (
          <div className="absolute top-2 left-2 z-[80] pointer-events-none rounded bg-black/70 px-2 py-1 font-mono text-[11px] text-lime-300">
            {debugHud}
          </div>
        )}
        {loading && (
          <div className="absolute inset-0 z-[70] flex items-center justify-center bg-black/55 pointer-events-none">
            <HubLoadingState label="Loading play test" className="w-full max-w-sm p-5" compact />
          </div>
        )}
        {autoStartNote && !loading && (
          <div className="absolute top-3 left-3 right-3 z-[70] pointer-events-none">
            <p className="mx-auto max-w-md rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-2 text-center text-[11px] text-amber-100">
              Auto-spawned on a solid floor (no Start marker needed). Optional: place a green Start
              if you want a specific spawn spot.
            </p>
          </div>
        )}
        {isTouch && (
          <>
            <JoystickOverlay joystickRef={joystickRef} enabled />
            <div className="absolute bottom-16 right-3 z-[120] flex flex-col gap-2 pointer-events-auto items-end">
              <button
                type="button"
                className="w-12 h-12 rounded-full border-2 border-amber-400/70 bg-amber-500/35 text-white font-black text-[10px] uppercase tracking-wider active:scale-95"
                onTouchStart={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setAttackHeld(true);
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setAttackHeld(false);
                }}
                onTouchCancel={() => joystickRef.current?.setAttackHeld(false)}
              >
                Attack
              </button>
              <button
                type="button"
                className="w-12 h-12 rounded-full border-2 border-violet-400/70 bg-violet-500/35 text-white font-black text-[10px] uppercase tracking-wider active:scale-95"
                onTouchStart={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setActionHeld(true);
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setActionHeld(false);
                }}
                onTouchCancel={() => joystickRef.current?.setActionHeld(false)}
              >
                Use
              </button>
              <button
                type="button"
                className="w-14 h-14 rounded-full border-2 border-emerald-400/70 bg-emerald-500/35 text-white font-black text-[10px] uppercase tracking-wider active:scale-95"
                onTouchStart={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setJumpHeld(true);
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setJumpHeld(false);
                }}
                onTouchCancel={() => joystickRef.current?.setJumpHeld(false)}
              >
                Jump
              </button>
              <button
                type="button"
                className="w-14 h-14 rounded-full border-2 border-sky-400/70 bg-sky-500/35 text-white font-black text-[10px] uppercase tracking-wider active:scale-95"
                onTouchStart={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setSprintHeld(true);
                }}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  joystickRef.current?.setSprintHeld(false);
                }}
                onTouchCancel={() => joystickRef.current?.setSprintHeld(false)}
              >
                Sprint
              </button>
            </div>
          </>
        )}
      </div>
      {!embedded && !paused && powerMenuOpen && (
        <TestPowerPanel
          defs={powerDefs}
          slugs={powerSlugs}
          trail={powerTrail}
          onChange={(s, t) => applyPowersRef.current?.(s, t)}
          onResetTimers={() => resetPowersRef.current?.()}
          onClose={() => setPowerMenuOpen(false)}
        />
      )}
      {!embedded && !paused && botMenuOpen && (
        <TestBotPanel
          bots={testBots}
          onSpawn={(w, a) => spawnBotRef.current?.(w, a)}
          onClose={() => setBotMenuOpen(false)}
        />
      )}
      {!embedded && !paused && shopOpen && (
        <WeaponShop
          free
          onClose={() => setShopOpen(false)}
          currentWeaponId={testWeapon.id}
          currentSkinId={testWeapon.skinId}
          items={[...testShopPresets(doc, shopMode), BARE_HANDS]}
          skins={mapShopSkinsToPresets(shopSkinsForMode(doc, shopMode)).map((s) => ({ ...s, shopPrice: 0 }))}
          onBuy={(preset) => void armoryRef.current?.weapon(preset)}
          onBuySkin={(skin) => void armoryRef.current?.skin(skin)}
        />
      )}
      <PauseMenu
        open={!embedded && paused}
        onResume={() => {
          setPaused(false);
          hostRef.current?.requestPointerLock?.().catch(() => {});
        }}
        onOpenEditor={() => setPaused(false)}
        onToggleFullscreen={toggleFullscreen}
        onExit={() => onClose?.()}
        matchSettings={matchSettings}
        onMatchSettingsChange={(next) => {
          const saved = savePlayerMatchSettings(next);
          setMatchSettings(saved);
          applyPlayerMatchAudio(saved);
        }}
        pauseHint={formatBindKey(bindings.pause)}
      />
      {hp <= 0 && (
        <div className="absolute inset-0 top-11 flex items-center justify-center bg-black/50 pointer-events-none px-4">
          <p className="text-xl sm:text-2xl font-black text-red-400 tracking-wide text-center">
            YOU DIED — exit & retry
          </p>
        </div>
      )}
      {finished && hp > 0 && (
        <div className="absolute inset-0 top-11 flex items-center justify-center bg-black/45 pointer-events-none px-4">
          <p className="text-xl sm:text-2xl font-black text-amber-300 tracking-wide text-center">
            FINISH — course cleared
          </p>
        </div>
      )}
    </div>
  );
}
