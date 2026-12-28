'use client';
import { confirmDialog } from '@/components/ui/ask-dialog';
import { READY_MAPS } from './templates/ready-maps';

import { copyToClipboard, nudgeOffset, prepareForPaste, readClipboard, selectableIds } from './editor-clipboard';
import type { MonsterSpawnType } from '@shared/horde-waves';
import { CommandPalette, type PaletteItem } from './command-palette';
import { StructureBuilderDialog } from './structure-builder-dialog';
import type { BuildContext } from './structure-builders';
import { PublishDialog } from './publish-dialog';
import { MapLayoutPanel } from './map-layout-panel';
import { buildPublishFix, type PublishFix } from './publish-fixes';
import { batchTransform, type Axis, type TransformKey } from './batch-edit';
import { BatchTransformFields } from './batch-transform-fields';
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Blocks,
  Save,
  Upload,
  X,
  Plus,
  Trash2,
  Flag,
  User,
  Menu,
  EyeOff,
  Eye,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Rocket,
  FlagTriangleRight,
  PersonStanding,
  Home,
  Link2,
  Unlink2,
  Sparkles,
  Scissors,
  Combine,
  Layers,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';
import { useToast } from '@/hooks/use-toast';
import type {
  EditorEntity,
  EntityCollideMaterial,
  EntityLightType,
  GlowPulseMode,
  HammerPrimitive,
  MapDocument,
} from './map-document';
import {
  HAMMER_SOLID_MODEL,
  ensureAnimation,
  ensureEntityGlow,
  ensureEnvironment,
  ensureHazard,
  ensureHealthFloor,
  ensureInteract,
  ensureJumpPad,
  ensureLight,
  ensureMonsterSpawn,
  ensurePlatformMotion,
  ensurePushBlock,
  ensureControlPoint,
  ensureCtfFlag,
  ensureTriggerZone,
  ensurePushRail,
  ensureRedZone,
  ensureRevive,
  ensureSpinHazard,
  ensureSurface,
  ensureTeleport,
  ensureWaveAnchor,
  entityExportsAsPlatform,
  entityKindHint,
  entityKindLabel,
  entityKindsForMode,
  entityShowsGameplayMaterial,
  getEntityWarnings,
  entityShowsModelPicker,
  findPlayerEntity,
  generateId,
  getMapGameMode,
  applyDeathrunFeel,
  isHammerSolidEntity,
  isInvisibleMarkerKind,
  isPlatformPlayerKind,
  isEntityEditLocked,
  expandIdsWithGroups,
  patchCollideMaterial,
  resolveCollideMaterial,
  entityWorldSize,
} from './map-document';
import { isUsefulUndoSnapshot } from './editor-history';
import { EditorSettingsDialog, type SettingsTabId } from './editor-settings-dialog';
import {
  loadEditorPreferences,
  sanitizeEditorPreferences,
  saveEditorPreferences,
  type EditorPreferences,
} from './editor-preferences';
import {
  loadPlayerMatchSettings,
  savePlayerMatchSettings,
  type PlayerMatchSettings,
} from '../player-match-settings';
import { applyPlayerMatchAudio } from '../effects/soundboard';
import {
  MapEditorPlayTestRolePrompt,
  MapEditorPrefabUploadDialog,
  type PlayTestRole,
} from './map-editor-dialogs';
import { MapEditorTopBar } from './map-editor-top-bar';
import { MapEditorToolstrip } from './map-editor-toolstrip';
import { ObjectInkControls } from './look-controls';
import { collisionMismatchIds } from './collision-mismatch';
import {
  defaultSizeForHammer,
  HAMMER_PRIMITIVES,
  hollowHammerCollisionPads,
  loadStickyHammerShape,
  saveStickyHammerShape,
} from './hammer-shapes';
import { TextureAtlasPicker } from './texture-atlas-picker';
import { PLAY_TEST_MESH_BAKE_OPTS } from './play-test-bake';
import { worldScaleToUvRepeat } from './editor-mesh';
import { ModifyPanel } from './modify-panel';
import { getKilrunModeInfo, resolveModeBase } from '@/lib/game-modes';
import { PROTOTYPE_MODELS } from './prototype-catalog';
import {
  getPrefabLibrary,
  getPrefabLibraryCategories,
  adminUploadPrefabModel,
} from '@/lib/prefab-library-actions';
import { CharacterAssetPicker } from './character-asset-picker';
import { persistEditorModelDataUrl, persistEditorModelFile, persistEditorImageFile } from '@/lib/engine/platform-client';
import {
  ensureStarterMap,
  exportJson,
  getMapThumbnail,
  importJson,
  uniqueMapName,
  withDeathrunDefaults,
  listMaps,
  loadMapDetailed,
  saveMap,
  shouldAdoptCloudMapDocument,
  loadDeathrunReferenceMap,
} from './map-storage';
import {
  createEditorViewport,
  type EditTool,
  type EditorCameraState,
  type EditorPerfMode,
  type EditorViewLayout,
  type EditorViewportApi,
  type PivotMode,
  type SnapTarget,
  type TransformMode,
  type TransformSpace,
} from './editor-viewport';
import { MapPlayPreview } from './map-play-preview';
import { MenuSfxRoot } from '../effects/menu-sfx';
import { playSound } from '../effects/soundboard';
import { PlayTestEngine } from './play-test-engine';
import { askWhoIAm } from './play-test-identity';
import { ensureMapPlayerEntity } from './player-avatar';
import type { TpsViewSettings } from '../tps/tps-view-settings';
import { sanitizeTpsView } from '../tps/tps-view-settings';
import type { SkinAttachment } from '@/lib/player-skins';
import './engine/builtins';
import { emitPlaytest } from '@/lib/engine/plugin-sdk';
import { getInspectorPlugins, getSidebarPlugin, getSidebarPlugins, isStudioPluginTab } from './engine/registry';
import type { MapEditorBrains, MapEditorStudioOptions } from './engine/types';
import { hydrateWeaponCatalogFromApi } from '@/lib/weapon-catalog';
import { publishCloudMap } from '@/lib/game-map-actions';
import { syncCloudMaps } from './cloud-map-sync';
import { fitMapUpload } from '@/lib/map-publish-limits';
import { attachPluginRuntimeToDoc } from '@/lib/engine/plugin-runtime-store';
import { loadMapEmbeddedPlugins } from '@/lib/engine/plugin-loader';
import {
  isEditorMapTheLiveCloudMap,
  liveCloudMismatchMessage,
  type CloudActiveMapMeta,
} from './live-map-identity';
import type { MapShopSettings } from './map-document';
import {
  BUILTIN_TEXTURES,
  listCustomTextures,
  saveCustomTexture,
  type CustomTexture,
} from './texture-library';
import { AnimationPropsPanel } from './animation-props-panel';
import {
  EditorTutorial,
  hasCompletedTutorial,
  KeyboardShortcutsOverlay,
  resetTutorialFlag,
  type TutorialStep,
} from './editor-help';
import { shortcutKeys, shortcutTitle } from './editor-shortcuts';
import { EditorTip } from './editor-tooltip';
import {
  getActivePlayMapIdForMode,
  listPrefabs,
  setActivePlayMapIdForMode,
  stripLegacyBakedStairPads,
  type PrefabStamp,
} from './prefab-storage';
import { setLastPrefabScale } from './prefab-defaults';
import { formatValidationSummary, validateMapForPublish } from './map-validate';
import {
  MAX_MESH_COLLISION_PADS,
  bakeMeshCollisionForEntity,
  meshCollisionBakeKeyFor,
  needsMeshCollisionBake,
} from './mesh-voxelize';
import { confirmLeaveStudio, hasUnsavedStudio } from './studio-guard';
import { isCsgDeleteResult, isCsgEligible, subtractEntities, unionEntities, intersectEntities } from './csg-tools';
import { DualJoystick } from '../input/dual-joystick';
import { JoystickOverlay } from '../ui/joystick-overlay';
import { detectTouchDevice } from '../utils/constants';

/** Studios whose settings every other map takes from the MAIN Deathrun map (see applyDeathrunFeel). */
const MAP1_STUDIOS = ['tps', 'player', 'skins', 'weapon', 'combat', 'hud'];

/**
 * Any registered sidebar plugin id. Host: undo/history, viewport and play test
 * stay here — every panel, built-in or add-on, comes from engine/registry.
 */
type SidebarTab = string;

function isStudioSidebarTab(tab: SidebarTab): boolean {
  return isStudioPluginTab(tab);
}

/** Solid props that collide by their real shape and haven't been fitted to it yet (`force`: all of them). */
function solidsToFit(d: MapDocument, force = false): EditorEntity[] {
  return d.entities.filter(
    (e) =>
      resolveCollideMaterial(e) === 'solid' &&
      !isHammerSolidEntity(e) &&
      // Only things that really collide and have a model file to fit.
      entityExportsAsPlatform(e) &&
      meshCollisionBakeKeyFor(e) !== null &&
      // Otherwise only what has no pads, or pads from a different model or an older voxelizer.
      (force || needsMeshCollisionBake(e))
  );
}

function snapshotMapDoc(d: MapDocument) {
  return JSON.stringify(d);
}

/** Undo depth in steps. */
const HISTORY_MAX_STEPS = 60;
/**
 * Ceiling on the serialized bytes the undo stack may hold (~48 MB). Guards
 * against a very large map turning 60 full document snapshots into hundreds of
 * megabytes of retained heap; ordinary maps never come close.
 */
const HISTORY_MAX_BYTES = 48 * 1024 * 1024;

export type MapEditorVariant = 'overlay' | 'engine';

const sendMapToCloud = async (input: Parameters<typeof publishCloudMap>[0]) =>
  publishCloudMap(fitMapUpload(input));

export function MapEditor({
  onClose,
  initialMapId,
  variant = 'overlay',
  onViewportReady,
}: {
  onClose: () => void;
  isAdmin?: boolean;
  initialMapId?: string;
  /** overlay = hub portal; engine = fill Kilrun Engine shell */
  variant?: MapEditorVariant;
  onViewportReady?: (api: EditorViewportApi | null) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<EditorViewportApi | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const texFileRef = useRef<HTMLInputElement>(null);
  const propTexFileRef = useRef<HTMLInputElement>(null);
  const skyFileRef = useRef<HTMLInputElement>(null);

  const starter = useMemo(() => {
    if (initialMapId) {
      const loaded = loadMapDetailed(initialMapId);
      if (loaded.ok) return { id: initialMapId, doc: stripLegacyBakedStairPads(loaded.doc), error: null as string | null };
      const fresh = ensureStarterMap();
      return { id: fresh.id, doc: stripLegacyBakedStairPads(fresh.doc), error: loaded.error };
    }
    const fresh = ensureStarterMap();
    return { id: fresh.id, doc: stripLegacyBakedStairPads(fresh.doc), error: null as string | null };
  }, [initialMapId]);
  const [mapId, setMapId] = useState(starter.id);
  const [doc, setDoc] = useState<MapDocument>(() => ({
    ...starter.doc,
    environment: ensureEnvironment(starter.doc),
  }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [tab, setTabRaw] = useState<SidebarTab>('assets');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  /** Every way out of a studio goes through here, so unsaved work is asked about once. */
  const setTab = useCallback((next: SidebarTab | ((prev: SidebarTab) => SidebarTab)) => {
    const target = typeof next === 'function' ? next(tabRef.current) : next;
    if (target === tabRef.current) return;
    if (!hasUnsavedStudio()) {
      setTabRaw(target);
      return;
    }
    void confirmLeaveStudio().then((ok) => {
      if (ok) setTabRaw(target);
    });
  }, []);

  // Hydrate admin-tunable global weapon catalog stats from the DB once per
  // editor session, so Weapon Editor defaults / shop presets reflect the
  // latest admin-tuned numbers. Safe no-op on any network/DB failure.
  useEffect(() => {
    void hydrateWeaponCatalogFromApi();
  }, []);

  useEffect(() => {
    void loadMapEmbeddedPlugins(doc.pluginRuntime);
    // Map open / switch — don't re-run on every entity edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId]);
  /** Active placeable model (kept while in Select so Brush can resume). */
  const [brush, setBrush] = useState<string | null>('floor-square');
  /** Select = pick objects; Brush = paint/place. Defaults to Select so clicks don't stack. */
  const [editTool, setEditTool] = useState<EditTool>('select');
  const [extensionToolId, setExtensionToolId] = useState<string | null>(null);
  const [hammerShape, setHammerShape] = useState<HammerPrimitive>(() => loadStickyHammerShape());
  const [paintTextureUrl, setPaintTextureUrl] = useState<string | null>(null);
  /** Set after RMB-click on a solid with the Paint tool: exact texture+UV ready to LMB-paste. */
  const [copiedTextureInfo, setCopiedTextureInfo] = useState<{
    textureUrl: string | null;
    sourceName?: string;
  } | null>(null);
  /** Armed click-to-place kind (spawn flag, light, etc.) — cleared by Select / Escape / place-once. */
  const [pendingPlaceKind, setPendingPlaceKind] = useState<EditorEntity['kind'] | null>(null);
  const [viewLayout, setViewLayout] = useState<EditorViewLayout>('single');
  /** World units per texture tile — remembered across paints (and sessions). */
  const [paintWorldScale, setPaintWorldScale] = useState(() => {
    if (typeof window === 'undefined') return 1;
    try {
      const raw = window.localStorage.getItem('kilrun.paintWorldScale');
      const n = raw ? Number(raw) : NaN;
      if (Number.isFinite(n) && n > 0) return n;
    } catch {
      /* ignore */
    }
    return 1;
  });
  const [paintRepeat, setPaintRepeat] = useState<[number, number]>([2, 2]);
  const [mode, setMode] = useState<TransformMode>('translate');
  const [gridSnap, setGridSnap] = useState(true);
  const [query, setQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [libraryPrefabs, setLibraryPrefabs] = useState<
    Awaited<ReturnType<typeof getPrefabLibrary>>
  >([]);
  const [libraryCategories, setLibraryCategories] = useState<string[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadForm, setUploadForm] = useState({ name: '', category: '', file: null as File | null });

  const reloadPrefabLibrary = () => {
    getPrefabLibrary()
      .then(setLibraryPrefabs)
      .catch(() => {});
    getPrefabLibraryCategories()
      .then(setLibraryCategories)
      .catch(() => {});
  };
  useEffect(() => {
    reloadPrefabLibrary();
    const onLive = () => reloadPrefabLibrary();
    window.addEventListener('kilrun-engine-live-session', onLive);
    return () => window.removeEventListener('kilrun-engine-live-session', onLive);
  }, []);
  const [activeLayerId, setActiveLayerId] = useState(starter.doc.layers[0]?.id ?? '');
  const [freeFly, setFreeFly] = useState(false);
  const [playTest, setPlayTest] = useState(false);
  const [playTestRole, setPlayTestRole] = useState<PlayTestRole | undefined>(undefined);
  const [playTestRolePrompt, setPlayTestRolePrompt] = useState(false);
  /** "Play Test (Live)" — real KilrunEngine game client (HUD/chat/admin/skill
   * menu) against a private practice room, instead of the lightweight local
   * MapPlayPreview renderer. Requires the Colyseus game server (server/)
   * running locally. Horde starts immediately; Deathrun/Competitive pick a role. */
  const [playTestLive, setPlayTestLive] = useState(false);
  /** Which start function the role-prompt's confirm buttons should call. */
  const [playTestPromptTarget, setPlayTestPromptTarget] = useState<'preview' | 'live'>('preview');
  const [customTextures, setCustomTextures] = useState<CustomTexture[]>([]);
  const [snapY, setSnapY] = useState(false);
  const [snapTarget, setSnapTarget] = useState<SnapTarget>('face');
  const [pivotMode, setPivotMode] = useState<PivotMode>('median');
  const [transformSpace, setTransformSpace] = useState<TransformSpace>('world');
  const [scaleFromSide, setScaleFromSide] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      const raw = window.localStorage.getItem('kilrun.scaleFromSide');
      if (raw === '0') return false;
      if (raw === '1') return true;
    } catch {
      /* ignore */
    }
    return true;
  });
  const isMobile = useIsMobile();
  const { toast } = useToast();
  useEffect(() => {
    if (!starter.error) return;
    toast({
      title: 'Map is corrupted',
      description: `${starter.error}. Opened a new draft instead. The original text was kept for recovery (local storage key ends in .corrupt).`,
      variant: 'destructive',
    });
    // Only once on mount for the initial id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isTouch = typeof window !== 'undefined' && detectTouchDevice();
  const mobileFirst =
    typeof window !== 'undefined' &&
    (window.innerWidth < 768 || detectTouchDevice());
  /** Quick tips stay closed once dismissed, instead of covering the viewport every visit. */
  const [showHelp, setShowHelp] = useState(
    () =>
      !mobileFirst &&
      typeof window !== 'undefined' &&
      window.localStorage.getItem('kilrun.editorTips') !== '0'
  );
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [csgBusy, setCsgBusy] = useState(false);
  const [prefabs, setPrefabs] = useState<PrefabStamp[]>([]);
  const [cloudPrefabs, setCloudPrefabs] = useState<
    Array<{
      id: string;
      name: string;
      updatedAt: string;
      entityCount: number;
      thumbnailUrl?: string | null;
    }>
  >([]);
  const [prefabName, setPrefabName] = useState('My Prefab');
  const [tutorialOpen, setTutorialOpen] = useState(false);
  // First-time admins get dropped into a raw 3D viewport with an icon-only
  // toolbar and no explanation otherwise — auto-launch the tour once, ever,
  // per browser. hasCompletedTutorial()/markTutorialDone() already existed
  // but nothing called the auto-open half of that pair.
  useEffect(() => {
    if (!hasCompletedTutorial()) setTutorialOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [activePlayId, setActivePlayId] = useState<string | null>(null);
  const [cloudActive, setCloudActive] = useState<CloudActiveMapMeta | null>(null);
  /** The last cloud upload failed, so other devices would still get an older copy. */
  const [cloudSyncFailed, setCloudSyncFailed] = useState(false);
  const cloudActiveRef = useRef<CloudActiveMapMeta | null>(null);
  useEffect(() => {
    cloudActiveRef.current = cloudActive;
  }, [cloudActive]);
  const [measureMode, setMeasureMode] = useState(false);
  const [measureDist, setMeasureDist] = useState<number | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  /** Master hide: collapses top bar, side menus, tools, and properties for a clear canvas. */
  const [uiCollapsed, setUiCollapsed] = useState(mobileFirst);
  /** Mobile left asset/library drawer (overlay). Desktop keeps the panel in-flow. */
  const [sidebarOpen, setSidebarOpen] = useState(!mobileFirst);
  /** Icon rail (tool strip) — stays visible even when the wide content panel is collapsed. */
  const [railOpen, setRailOpen] = useState(!mobileFirst);
  /** Draggable width (px) of the wide content panel. Persisted across sessions. */
  const [panelWidth, setPanelWidth] = useState(() => {
    if (typeof window === 'undefined') return 288;
    const raw = window.localStorage.getItem('kilrun.editorPanelWidth');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : 288;
  });
  const panelResizeRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [panelResizing, setPanelResizing] = useState(false);
  /** Magnet tool: which face to snap the selection onto (side/top/etc) — user picks, we don't guess. */
  const [snapFaceMenuOpen, setSnapFaceMenuOpen] = useState(false);
  const [snapFaceAnchorRect, setSnapFaceAnchorRect] = useState<DOMRect | null>(null);
  const [bakingMeshId, setBakingMeshId] = useState<string | null>(null);
  const [bakingAllMesh, setBakingAllMesh] = useState(false);
  const snapMagnetBtnRef = useRef<HTMLButtonElement>(null);
  const rotateMenuBtnRef = useRef<HTMLButtonElement>(null);
  const [rotateMenuOpen, setRotateMenuOpen] = useState(false);
  const [rotateMenuAnchorRect, setRotateMenuAnchorRect] = useState<DOMRect | null>(null);
  const prefabSnapBtnRef = useRef<HTMLButtonElement>(null);
  /** Entities frozen via per-object Stop in the editor viewport (editor-only, not saved to the map). */
  const [stoppedAnimIds, setStoppedAnimIds] = useState<Set<string>>(new Set());
  /** Global Stop All toggle for every animated entity in the editor viewport. */
  const [allAnimStopped, setAllAnimStopped] = useState(false);
  /** Mobile/desktop properties inspector visibility when something is selected. */
  const [propsOpen, setPropsOpen] = useState(!mobileFirst);
  const draggedRef = useRef(false);
  /** Solid FX / Reaction panel. Closed until asked for: open it covers the object being edited. */
  const [inspectorOpen, setInspectorOpen] = useState(false);
  /** Bottom transform/place toolbar — persisted so Settings can toggle visibility. */
  const [toolsOpen, setToolsOpen] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      const raw = window.localStorage.getItem('kilrun.editorToolsVisible');
      if (raw === '0') return false;
      if (raw === '1') return true;
    } catch {
      /* ignore */
    }
    return true;
  });
  /** Play Test optional camera override (from 3rd View “Test in Play”). */
  const [playTpsOverride, setPlayTpsOverride] = useState<TpsViewSettings | null>(null);
  const [showAllCollisionGizmos, setShowAllCollisionGizmos] = useState(false);
  const [editorPrefs, setEditorPrefsState] = useState<EditorPreferences>(() => loadEditorPreferences());
  const [matchSettings, setMatchSettingsState] = useState<PlayerMatchSettings>(() => loadPlayerMatchSettings());
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('graphics');
  const editorPerf: EditorPerfMode = editorPrefs.perf;
  const updateEditorPrefs = (next: EditorPreferences) => setEditorPrefsState(sanitizeEditorPreferences(next));
  const setEditorPerf = (updater: EditorPerfMode | ((prev: EditorPerfMode) => EditorPerfMode)) => {
    setEditorPrefsState((prev) => ({
      ...prev,
      perf: typeof updater === 'function' ? updater(prev.perf) : updater,
    }));
  };
  const updateMatchSettings = (next: PlayerMatchSettings) => {
    const saved = savePlayerMatchSettings(next);
    setMatchSettingsState(saved);
    applyPlayerMatchAudio(saved);
  };
  const openSettings = (tabId: SettingsTabId = 'graphics') => {
    setShowShortcuts(false);
    setSettingsTab(tabId);
    setMatchSettingsState(loadPlayerMatchSettings());
    setShowSettings(true);
  };
  const lastLockedToastAt = useRef(0);
  /** One-time-per-session nudge toward the Button/Trap/Door wiring UI (Animation panel). */
  const wiringHintShown = useRef<Set<EditorEntity['kind']>>(new Set());
  /** Confirm once per session before an explicit Save overwrites the live/Active map. */
  const liveSaveConfirmedRef = useRef(false);
  const cameraBeforePlayRef = useRef<EditorCameraState | null>(null);
  const joystickRef = useRef<DualJoystick | null>(null);
  const touchLayerRef = useRef<HTMLDivElement>(null);

  const docRef = useRef(doc);
  const uiCollapsedRef = useRef(mobileFirst);
  const playTestRef = useRef(false);
  const playTestLiveRef = useRef(false);
  const freeFlyRef = useRef(false);
  const handleEngineCommandRef = useRef<(type: string) => void>(() => {});
  const undoStack = useRef<MapDocument[]>([]);
  /** Serialized size of each undoStack entry, same index — see pushUndoSnapshot. */
  const undoStackBytes = useRef<number[]>([]);
  const redoStack = useRef<MapDocument[]>([]);
  const skipHistory = useRef(false);
  const lastSavedRef = useRef(
    snapshotMapDoc({
      ...starter.doc,
      environment: ensureEnvironment(starter.doc),
    })
  );
  docRef.current = doc;
  // getDoc() copies on every call; play test must not restart on each re-render.
  const playDoc = useMemo(() => {
    if (!playTest && !playTestLive) return doc;
    const current = apiRef.current?.getDoc() ?? doc;
    // Every map but the MAIN Deathrun one itself plays with that map's feel, as matches do.
    return mapId === getActivePlayMapIdForMode('deathrun')
      ? current
      : applyDeathrunFeel(current, loadDeathrunReferenceMap());
  }, [playTest, playTestLive, doc]);
  playTestRef.current = playTest;
  playTestLiveRef.current = playTestLive;
  freeFlyRef.current = freeFly;

  const selected = doc.entities.find((e) => e.id === selectedId) ?? null;
  const env = ensureEnvironment(doc);
  /** Studio open = left-nav tab (single source of truth — no desync with setTab). */
  const tpsViewOpen = tab === 'tps';
  const playerStudioOpen = tab === 'player';
  const modelEditorOpen = tab === 'skins';
  const anyStudioOpen = isStudioSidebarTab(tab);
  const [mapListTick, setMapListTick] = useState(0);
  const maps = useMemo(() => {
    void mapListTick;
    return listMaps();
  }, [mapListTick]);

  /**
   * Push one snapshot, then enforce both ceilings: the step cap (unchanged) and
   * a byte budget. Every entry is a full structuredClone of the document, so on
   * a very large map 60 of them can pin hundreds of megabytes — the step cap
   * alone can't see that. Normal maps stay far under the budget and keep all 60
   * steps; huge maps lose their oldest steps instead of the tab's heap.
   */
  const liveDocForHistory = () => apiRef.current?.getDoc() ?? docRef.current;

  const pushUndoSnapshot = (snapshot: MapDocument) => {
    const last = undoStack.current[undoStack.current.length - 1];
    if (last && !isUsefulUndoSnapshot(snapshot, last)) return;
    undoStack.current.push(snapshot);
    // One stringify per debounced history entry (not per mutation), alongside a
    // structuredClone of the same document — no meaningful added cost.
    undoStackBytes.current.push(snapshotMapDoc(snapshot).length);
    const dropOldest = () => {
      undoStack.current.shift();
      undoStackBytes.current.shift();
    };
    if (undoStack.current.length > HISTORY_MAX_STEPS) dropOldest();
    let total = undoStackBytes.current.reduce((sum, n) => sum + n, 0);
    // Always keep at least one step, so a single huge edit stays undoable.
    while (undoStack.current.length > 1 && total > HISTORY_MAX_BYTES) {
      total -= undoStackBytes.current[0];
      dropOldest();
    }
  };

  const popUndoSnapshot = () => {
    undoStackBytes.current.pop();
    return undoStack.current.pop();
  };

  const historyAnchor = useRef<MapDocument | null>(null);
  const historyTimer = useRef<number | null>(null);
  const scheduleHistory = () => {
    if (skipHistory.current) return;
    if (!historyAnchor.current) {
      historyAnchor.current = structuredClone(docRef.current);
      // The edit is about to happen: Undo must be live right away, not 400 ms later.
      setCanUndo(true);
    }
    if (historyTimer.current) window.clearTimeout(historyTimer.current);
    const settle = () => {
      // Pausing mid-stroke must not split one drag into several undo steps.
      if (apiRef.current?.isStrokeActive()) {
        historyTimer.current = window.setTimeout(settle, 400);
        return;
      }
      commitHistoryAnchor();
    };
    historyTimer.current = window.setTimeout(settle, 400);
  };

  const commitHistoryAnchor = () => {
    if (!historyAnchor.current) return;
    // Hover / click on a gizmo plate still emits onDocChange with no mutation.
    // Recording that live document makes the next undo a no-op, and wiping
    // redo here would force the user to redo then undo again.
    if (isUsefulUndoSnapshot(historyAnchor.current, liveDocForHistory())) {
      pushUndoSnapshot(historyAnchor.current);
      redoStack.current = [];
      setCanRedo(false);
    }
    historyAnchor.current = null;
    setCanUndo(undoStack.current.length > 0);
  };

  const flushHistory = () => {
    if (historyTimer.current) {
      window.clearTimeout(historyTimer.current);
      historyTimer.current = null;
    }
    commitHistoryAnchor();
  };

  const pullViewportDoc = () => {
    const live = apiRef.current?.getDoc();
    if (!live) return;
    const merged = { ...live, environment: ensureEnvironment(live) };
    docRef.current = merged;
    setDoc(merged);
  };

  const undo = () => {
    flushHistory();
    const current = structuredClone(liveDocForHistory());
    let prev = popUndoSnapshot();
    while (prev && !isUsefulUndoSnapshot(prev, current)) {
      prev = popUndoSnapshot();
    }
    if (!prev) {
      setCanUndo(undoStack.current.length > 0);
      return;
    }
    redoStack.current.push(current);
    skipHistory.current = true;
    apiRef.current?.setDoc(prev);
    setDoc({ ...prev, environment: ensureEnvironment(prev) });
    docRef.current = prev;
    skipHistory.current = false;
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(true);
  };

  const redo = () => {
    flushHistory();
    const next = redoStack.current.pop();
    if (!next) return;
    const current = structuredClone(apiRef.current?.getDoc() ?? docRef.current);
    pushUndoSnapshot(current);
    skipHistory.current = true;
    apiRef.current?.setDoc(next);
    setDoc({ ...next, environment: ensureEnvironment(next) });
    docRef.current = next;
    skipHistory.current = false;
    setCanUndo(true);
    setCanRedo(redoStack.current.length > 0);
  };

  useEffect(() => {
    setCustomTextures(listCustomTextures());
    setPrefabs(listPrefabs());
    setActivePlayId(getActivePlayMapIdForMode(getMapGameMode(doc)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gameMode = getMapGameMode(doc);
  const modeInfo = getKilrunModeInfo(gameMode);
  const kindOptions = entityKindsForMode(gameMode);
  const isCloudLive = isEditorMapTheLiveCloudMap(mapId, cloudActive);
  const isLiveHere = isCloudLive || (!cloudActive && activePlayId === mapId);

  // Mobile: start with menus tucked away so the viewport is usable for placing.
  useEffect(() => {
    if (!isMobile) {
      setUiCollapsed(false);
      setSidebarOpen(true);
      setRailOpen(true);
      setPropsOpen(true);
      setToolsOpen(true);
      return;
    }
    setUiCollapsed(true);
    setSidebarOpen(false);
    setRailOpen(false);
    setToolsOpen(false);
    setPropsOpen(false);
    setShowHelp(false);
  }, [isMobile]);

  useEffect(() => {
    if (!isMobile) window.localStorage.setItem('kilrun.editorTips', showHelp ? '1' : '0');
  }, [showHelp, isMobile]);

  // Keep ref in sync so viewport callbacks can read current value without stale closure.
  uiCollapsedRef.current = uiCollapsed;

  // Re-open properties when selection changes (unless chrome is fully hidden or a studio tab is open).
  useEffect(() => {
    if (selectedId && !uiCollapsed && !isStudioSidebarTab(tab)) setPropsOpen(true);
  }, [selectedId, uiCollapsed, tab]);

  const collapseAllMenus = () => {
    setTab((prev) => (isStudioSidebarTab(prev) ? 'assets' : prev));
    setUiCollapsed(true);
    setSidebarOpen(false);
    setPropsOpen(false);
    setToolsOpen(false);
    setShowHelp(false);
  };

  const expandMenus = () => {
    setUiCollapsed(false);
    if (isMobile) {
      setToolsOpen(true);
    } else {
      setSidebarOpen(true);
      setToolsOpen(true);
      setPropsOpen(true);
    }
  };

  const openEditorTab = (id: SidebarTab) => {
    playSound('ui_transition');
    setUiCollapsed(false);
    setSidebarOpen(true);
    setRailOpen(true);
    setTab(id);
  };

  const toggleEditorUi = () => {
    if (uiCollapsedRef.current) expandMenus();
    else collapseAllMenus();
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const api = createEditorViewport(host, doc, {
      onSelect: setSelectedId,
      onSelectionChange: setSelectedIds,
      onDocChange: (next, opts) => {
        const merged = { ...next, environment: ensureEnvironment(next) };
        // Plate hover / click-release still emits a settled onDocChange with
        // the live document. Do not dirty the map or open a history window
        // for that — it was the dummy undo step and the yellow-hover partner
        // bug. Mid-drag is always a real mutation, so skip the stringify.
        // A drag edits the entities in place, so its settled call looks identical to
        // the last mid-drag one: remember the drag, or the panels never refresh.
        const changed =
          Boolean(opts?.transient) || draggedRef.current || isUsefulUndoSnapshot(docRef.current, merged);
        draggedRef.current = Boolean(opts?.transient);
        if (changed) scheduleHistory();
        docRef.current = merged;
        if (!changed) return;
        setDirty(true);
        // Mid-drag the ref is enough: every reader that matters goes through
        // docRef or the viewport's own copy, and re-rendering this component on
        // every gizmo frame is what made dragging stutter on big maps. The
        // viewport always follows up with a settled call when the drag ends.
        if (opts?.transient) return;
        setDoc(merged);
      },
      onFreeFlyChange: setFreeFly,
      onEditToolChange: setEditTool,
      onMeasureChange: setMeasureDist,
      onPendingPlaceChange: setPendingPlaceKind,
      onPlaceResult: (result, layerName) => {
        if (result === 'locked') {
          const now = Date.now();
          if (now - lastLockedToastAt.current < 1600) return;
          lastLockedToastAt.current = now;
          toast({
            title: 'Locked',
            description: layerName
              ? `“${layerName}” is locked — unlock it in the Layers panel.`
              : 'Object is locked — double-tap it to open properties, or unlock in Layers panel.',
            variant: 'destructive',
          });
          return;
        }
        if (result === 'hidden-layer') {
          const now = Date.now();
          if (now - lastLockedToastAt.current < 1600) return;
          lastLockedToastAt.current = now;
          toast({
            title: 'Placed on a hidden layer',
            description: layerName
              ? `“${layerName}” is hidden — the object was placed but you won't see it until you toggle that layer visible in the Layers panel.`
              : "This layer is hidden — the object was placed but you won't see it until you toggle the layer visible in the Layers panel.",
          });
          return;
        }
        // Click-to-place arming hint (layerName reused as message).
        if (layerName?.startsWith('Click once to place') || layerName?.startsWith('Click floor')) {
          toast({
            title: 'Place entity',
            description: layerName.includes('Shift')
              ? layerName
              : `${layerName}. Click once to place; Shift+click keeps placing.`,
          });
        }
        if (layerName?.startsWith('Player Model is platform')) {
          toast({
            title: 'Player Model',
            description: 'Opens platform-wide avatar settings — not placed on the map.',
          });
        }
      },
      onEntityPlaced: (ent) => {
        if (wiringHintShown.current.has(ent.kind)) return;
        if (ent.kind === 'button') {
          wiringHintShown.current.add('button');
          toast({
            title: 'Button placed',
            description:
              'Select it, then open Properties → Animation → "Activates trap / door" to wire it to a Trap, Hazard, Door, Prop, or Checkpoint.',
          });
        } else if (ent.kind === 'trap' || ent.kind === 'hazard') {
          wiringHintShown.current.add(ent.kind);
          toast({
            title: `${entityKindLabel(ent.kind)} placed`,
            description:
              'On its own this triggers automatically. To make a Button control it instead, select the Button and set its "Activates trap / door" to this object.',
          });
        } else if (ent.kind === 'door') {
          wiringHintShown.current.add('door');
          toast({
            title: 'Door placed',
            description:
              'Closed by default and stays that way with no setup — open Properties → Animation and set a Trigger (Interact/Proximity), or wire a Button\'s "Activates trap / door" to this door.',
          });
        }
      },
      onCopiedTexture: (info) => {
        // RMB-click with Paint tool copies the source solid's exact texture +
        // UV (tile density, offset, rotation). Surface it so the user knows
        // the copy worked and what's loaded — previously this fired silently
        // with zero UI feedback.
        setCopiedTextureInfo({ textureUrl: info.textureUrl, sourceName: info.sourceName });
        setPaintTextureUrl(info.textureUrl);
        toast({
          title: 'Texture copied',
          description: info.sourceName
            ? `Copied from “${info.sourceName}”. Left-click another solid to paste it aligned exactly the same.`
            : 'Left-click another solid to paste it aligned exactly the same.',
        });
      },
      onLockedEntityDoubleTap: (id) => {
        // Double-tap/double-click on a locked entity opens its properties panel
        // so the user can review and unlock it.
        setSelectedId(id);
        setSelectedIds([id]);
        if (!uiCollapsedRef.current) {
          setPropsOpen(true);
          setSidebarOpen(true);
        }
        toast({
          title: 'Locked object',
          description: 'Properties opened — unlock this object to edit it.',
        });
      },
    });
    apiRef.current = api;
    onViewportReady?.(api);
    api.setBrush(brush);
    api.setEditTool(editTool);
    api.setActiveLayerId(activeLayerId);
    api.setGridSnap(gridSnap);
    api.setSnapY(snapY);
    api.setScaleFromSide(scaleFromSide);
    if (detectTouchDevice()) {
      // Mobile defaults to free-fly so joysticks control look + move immediately
      api.setFreeFly(true);
    }
    return () => {
      api.destroy();
      apiRef.current = null;
      onViewportReady?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist device preferences and push them into the live viewport. Runs on
  // mount too, so saved FOV / fly speed / quality apply as soon as it opens.
  useEffect(() => {
    saveEditorPreferences(editorPrefs);
    const api = apiRef.current;
    if (!api) return;
    api.setEditorPerfMode(editorPrefs.perf);
    api.setViewSettings({
      fov: editorPrefs.editorFov,
      flySpeed: editorPrefs.flySpeed,
      pixelRatioCap: editorPrefs.renderScale,
    });
  }, [editorPrefs]);

  // Optional autosave: local slot only (skipCloudSync) so it can never publish
  // an edit to the live MAIN map the way an explicit Save does.
  useEffect(() => {
    const secs = editorPrefs.autosaveSeconds;
    if (!secs || playTest || playTestLive) return;
    const id = window.setInterval(() => writeLocalDraftRef.current(), secs * 1000);
    return () => window.clearInterval(id);
  }, [editorPrefs.autosaveSeconds, playTest, playTestLive]);

  useEffect(() => {
    apiRef.current?.setKeyboardEnabled(!anyStudioOpen && !builderOpen && !publishOpen);
  }, [anyStudioOpen, builderOpen, publishOpen]);

  // Touch joysticks → editor camera
  useEffect(() => {
    if (!isTouch) return;
    const layer = touchLayerRef.current;
    if (!layer) return;
    const joy = new DualJoystick(layer);
    joystickRef.current = joy;
    let raf = 0;
    const tick = () => {
      const move = joy.getMoveVector();
      const look = joy.getAimVector();
      apiRef.current?.setTouchAxes({
        moveX: move.x,
        moveY: move.y,
        lookX: look.x,
        lookY: look.y,
        sprint: joy.isSprintHeld(),
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      joy.destroy();
      joystickRef.current = null;
      apiRef.current?.setTouchAxes({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 });
    };
  }, [isTouch]);

  const onTutorialStep = (step: TutorialStep) => {
    if (!step.tab) return;
    // Leaving a studio tab: switch library without desync (tab is the only studio flag).
    setTab(step.tab as SidebarTab);
    setSidebarOpen(true);
  };

  const applyPublishFix = (fix: PublishFix) => {
    const api = apiRef.current;
    if (!api) return;
    const [x, y, z] = api.getViewFocus();
    const added = buildPublishFix(workingDoc(), fix, {
      at: [Math.round(x), y, Math.round(z)],
      layerId: activeLayerId,
    });
    if (!added.length) return;
    flushHistory();
    api.insertEntities(added);
    flushHistory();
    toast({
      title: `Added ${added.length === 1 ? added[0]!.name : `${added.length} ${fix === 'wire_traps' ? 'buttons' : 'spawns'}`}`,
      description: 'Selected on the map, so you can drag it into place.',
    });
  };

  const publishToMatch = async () => {
    const latest = apiRef.current?.getDoc() ?? doc;
    if (validateMapForPublish(latest).some((i) => i.level === 'error')) return;
    setPublishOpen(false);
    // The live match collides with whatever is saved, so fit it first.
    if (!(await bakeAllSolidMeshCollision(PLAY_TEST_MESH_BAKE_OPTS))) return;
    persist({ skipCloudSync: true });
    setActivePlayMapIdForMode(gameMode, mapId);
    setActivePlayId(mapId);
    const published = workingDoc();
    void sendMapToCloud({
      localId: mapId,
      name: published.name,
      mode: gameMode,
      document: attachPluginRuntimeToDoc(published),
      thumbnailDataUrl: getMapThumbnail(mapId),
      setActive: true,
    })
      .then((row) => {
        setCloudActive({
          id: row.id,
          localId: row.localId,
          name: row.name,
          updatedAt: row.updatedAt,
        });
        toast({
          title: `“${published.name}” is now the MAIN map for ${modeInfo.shortTitle}`,
          description: 'Players load this map on the live web game. Rejoin a match (or wait for the next round) to see it.',
        });
      })
      .catch((err) => {
        console.warn('[publishToMatch cloud]', err);
        toast({
          title: `“${published.name}” is Active locally`,
          description:
            'Cloud publish failed — run Admin → Sync database schema if needed, then retry.',
          variant: 'destructive',
        });
      });
  };

  const workingDoc = () => {
    const latest = apiRef.current?.getDoc() ?? docRef.current;
    return {
      ...latest,
      name: docRef.current.name,
      gameMode: getMapGameMode(docRef.current),
      environment: ensureEnvironment(latest),
    };
  };

  const isDirty = () => snapshotMapDoc(workingDoc()) !== lastSavedRef.current;
  const [dirty, setDirty] = useState(false);

  const clearHistory = () => {
    undoStack.current = [];
    undoStackBytes.current = [];
    redoStack.current = [];
    historyAnchor.current = null;
    setCanUndo(false);
    setCanRedo(false);
  };

  const markClean = (next: MapDocument) => {
    lastSavedRef.current = snapshotMapDoc(next);
    setDirty(false);
  };

  const persist = (opts?: { quiet?: boolean; skipCloudSync?: boolean }) => {
    try {
      const next = workingDoc();
      const liveThumb = apiRef.current?.captureThumbnail() ?? null;
      saveMap(mapId, next, { thumbnailDataUrl: liveThumb });
      setDoc(next);
      docRef.current = next;
      markClean(next);
      setMapListTick((t) => t + 1);
      // The offline box render is only a stand-in for a failed screenshot.
      if (!liveThumb) {
        void import('./map-thumbnail').then(({ ensureMapThumbnail }) =>
          ensureMapThumbnail(mapId, { force: true })
        );
      }
      // Skip when the caller (publishToMatch) is about to fire its own
      // setActive:true publish for the same map right after this — two
      // concurrent publishCloudMap calls for the same row used to race,
      // and if this draft-sync (setActive:false, built from a stale
      // `existing.isActive` read) committed after the real publish, it
      // silently flipped the just-published MAIN map back to inactive.
      if (opts?.skipCloudSync) return true;
      // Keep cloud draft in sync so other devices see the same map.
      void sendMapToCloud({
        localId: mapId,
        name: next.name,
        mode: gameMode,
        document: attachPluginRuntimeToDoc(next),
        thumbnailDataUrl: liveThumb ?? getMapThumbnail(mapId),
        setActive: false,
      }).then((row) => {
        setCloudSyncFailed(false);
        if (row.isActive) {
          setCloudActive({
            id: row.id,
            localId: row.localId,
            name: row.name,
            updatedAt: row.updatedAt,
          });
        }
        if (!opts?.quiet) {
          const isLive = row.isActive;
          const origin = typeof window !== 'undefined' ? (window.__KILRUN_PLATFORM_URL__ || '') : '';
          toast({
            title: isLive
              ? `This is now the MAIN map for ${modeInfo.shortTitle}`
              : variant === 'engine'
                ? `Uploaded${origin ? ` to ${origin.replace(/^https?:\/\//, '')}` : ''} as a draft`
                : 'Map saved',
            description: isLive
              ? `Players load “${next.name}” on the next match.`
              : `“${next.name}” saved. Set as MAIN when it is ready for players.`,
          });
        }
      }).catch((err) => {
        console.warn('[map persist cloud]', err);
        setCloudSyncFailed(true);
        const msg = err instanceof Error ? err.message : String(err);
        const isSize = msg.includes('too large');
        if (!opts?.quiet) {
          toast({
            title: 'Map saved locally',
            description: isSize
              ? `Cloud sync skipped — map is too large (embedded model data URLs). Re-upload the GLB in the model studio to fix cross-device sync.`
              : `Cloud sync failed: ${msg}. The map is only saved on this device.`,
            variant: 'destructive',
          });
        }
      });
      return true;
    } catch (err) {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Could not save map',
        variant: 'destructive',
      });
      return false;
    }
  };

  /**
   * Explicit user-triggered Save (button click / Ctrl+S). Unlike autosave and
   * the Play Test snapshot, this warns once per session before the very first
   * save that would land on the live Active map — plain "Save" looks like it
   * writes a draft, but persist() always syncs to cloud preserving isActive,
   * so if this map is already Active it goes live for players immediately.
   */
  const escHintShownRef = useRef(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const isEditingLiveMap = () => isEditorMapTheLiveCloudMap(mapId, cloudActiveRef.current);

  const confirmLiveWrite = async () => {
    if (!isEditingLiveMap() || liveSaveConfirmedRef.current) return true;
    const ok = await confirmDialog(
      `“${docRef.current.name}” is the Active ${modeInfo.shortTitle} map — live matches load this document.\n\nSave will publish your changes to new matches immediately. Continue?`
    );
    if (ok) liveSaveConfirmedRef.current = true;
    return ok;
  };

  const handleManualSave = async () => ((await confirmLiveWrite()) ? persist() : false);

  /** Last document written to the local slot without being saved properly. */
  const lastLocalWriteRef = useRef('');

  /** Writes the local slot only. The map stays "unsaved" until a real Save. */
  const writeLocalDraft = () => {
    const next = workingDoc();
    const snapshot = snapshotMapDoc(next);
    if (snapshot === lastSavedRef.current || snapshot === lastLocalWriteRef.current) return;
    try {
      saveMap(mapId, next);
      lastLocalWriteRef.current = snapshot;
    } catch (err) {
      console.warn('[map autosave]', err);
    }
  };

  /** Saves taken on the creator's behalf (timer, play test). These never reach
   * the live MAIN map: that takes an explicit, confirmed Save. */
  const saveWithoutGoingLive = (opts?: { quiet?: boolean }) => {
    if (isEditingLiveMap()) writeLocalDraft();
    else persist(opts);
  };
  const writeLocalDraftRef = useRef(writeLocalDraft);
  writeLocalDraftRef.current = writeLocalDraft;
  const autosaveRef = useRef(saveWithoutGoingLive);
  autosaveRef.current = saveWithoutGoingLive;

  const uploadDraftToLive = async () => {
    if (!(await confirmLiveWrite())) return;
    try {
      const next = workingDoc();
      const liveThumb = apiRef.current?.captureThumbnail() ?? null;
      saveMap(mapId, next, { thumbnailDataUrl: liveThumb });
      setDoc(next);
      docRef.current = next;
      markClean(next);
      setMapListTick((t) => t + 1);
      void sendMapToCloud({
        localId: mapId,
        name: next.name,
        mode: gameMode,
        document: attachPluginRuntimeToDoc(next),
        thumbnailDataUrl: liveThumb ?? getMapThumbnail(mapId),
        setActive: false,
      })
        .then((row) => {
          if (row.isActive) {
            setCloudActive({
              id: row.id,
              localId: row.localId,
              name: row.name,
              updatedAt: row.updatedAt,
            });
          }
          const origin =
            typeof window !== 'undefined' ? window.__KILRUN_PLATFORM_URL__ || '' : '';
          const host = origin.replace(/^https?:\/\//, '').replace(/\/$/, '');
          toast({
            title: host ? `Uploaded to ${host} as a draft` : 'Uploaded as a draft',
            description: `“${next.name}” is on the website. Set as MAIN when it is ready for players.`,
          });
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          toast({
            title: 'Upload failed',
            description: msg,
            variant: 'destructive',
          });
        });
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Could not save map',
        variant: 'destructive',
      });
    }
  };

  const requestClose = async () => {
    if (!(await confirmLeaveStudio())) return;
    if (!isDirty()) {
      onClose();
      return;
    }
    // The dialog has two buttons, so Save / Don't save / Stay takes two questions.
    if (await confirmDialog('You have unsaved changes.\n\nConfirm saves and exits.\nCancel shows the option to leave without saving.')) {
      if (await handleManualSave()) onClose();
      return;
    }
    if (await confirmDialog('Leave without saving? Your unsaved changes will be lost.')) {
      onClose();
    }
  };

  // Fit new props while you look around, so that Test Play doesn't have to.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const e of solidsToFit(doc)) void bakeMeshCollisionForEntity(e).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [doc]);

  // Test Play should start at once: have who you are and the live settings ready by then.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void askWhoIAm(false);
      void import('../net/offline-site').then((site) => site.warmOfflineSite());
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Pull cloud drafts + the real Active/MAIN identity so live-play isn't
  // confused with "whatever this browser last edited".
  useEffect(() => {
    let cancelled = false;
    // Play Test borrows the MAIN Deathrun map's feel, so this browser needs a copy of it.
    if (resolveModeBase(gameMode) !== 'deathrun') {
      void syncCloudMaps('deathrun', setActivePlayMapIdForMode).catch(() => {});
    }
    void syncCloudMaps(gameMode, setActivePlayMapIdForMode)
      .then(({ rows, activeLocalId }) => {
        if (cancelled) return;
        const openDocBeforeHydrate = workingDoc();
        const savedSnapshotBeforeHydrate = lastSavedRef.current;
        const active = rows.find((r) => r.isActive) ?? null;
        setCloudActive(
          active
            ? {
                id: active.id,
                localId: active.localId,
                name: active.name,
                updatedAt: active.updatedAt,
              }
            : null
        );
        if (activeLocalId) setActivePlayId(activeLocalId);
        const openRow = rows.find((r) => (r.localId || r.id) === mapId);
        if (
          openRow?.document &&
          shouldAdoptCloudMapDocument(
            openDocBeforeHydrate,
            savedSnapshotBeforeHydrate,
            openRow.updatedAt
          )
        ) {
          const next = {
            ...openRow.document,
            name: openRow.name || openRow.document.name,
            gameMode,
            environment: ensureEnvironment(openRow.document),
          };
          skipHistory.current = true;
          apiRef.current?.setDoc(next);
          setDoc(next);
          docRef.current = next;
          markClean(next);
          skipHistory.current = false;
        }
      })
      .catch((err) => {
        console.warn('[map editor cloud hydrate]', err);
      });
    return () => {
      cancelled = true;
    };
    // Re-run when switching modes so Horde/Comp MAIN isn't confused with Deathrun.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameMode, mapId]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Warn before closing the tab with unsaved creator work
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (snapshotMapDoc(workingDoc()) === lastSavedRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave every 30s while dirty — creator engine must not lose work
  useEffect(() => {
    const id = window.setInterval(() => {
      if (playTest || playTestLive) return;
      if (!isDirtyRef.current()) return;
      autosaveRef.current({ quiet: true });
    }, 30_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId, playTest, playTestLive]);

  useEffect(() => {
    apiRef.current?.setBrush(brush);
  }, [brush]);
  useEffect(() => {
    apiRef.current?.setEditTool(editTool);
  }, [editTool]);
  useEffect(() => {
    apiRef.current?.setHammerShape(hammerShape);
    saveStickyHammerShape(hammerShape);
  }, [hammerShape]);
  useEffect(() => {
    apiRef.current?.setPaintTexture(paintTextureUrl);
  }, [paintTextureUrl]);
  useEffect(() => {
    apiRef.current?.setPaintUv({ worldScale: paintWorldScale, repeat: paintRepeat });
    try {
      window.localStorage.setItem('kilrun.paintWorldScale', String(paintWorldScale));
    } catch {
      /* ignore */
    }
  }, [paintWorldScale, paintRepeat]);

  useEffect(() => {
    try {
      window.localStorage.setItem('kilrun.editorToolsVisible', toolsOpen ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [toolsOpen]);
  useEffect(() => {
    apiRef.current?.setViewLayout(viewLayout);
  }, [viewLayout]);
  useEffect(() => {
    apiRef.current?.setActiveLayerId(activeLayerId);
  }, [activeLayerId]);
  useEffect(() => {
    apiRef.current?.setTransformMode(mode);
  }, [mode]);
  useEffect(() => {
    apiRef.current?.setGridSnap(gridSnap);
  }, [gridSnap]);
  useEffect(() => {
    apiRef.current?.setSnapY(snapY);
  }, [snapY]);
  useEffect(() => {
    apiRef.current?.setScaleFromSide(scaleFromSide);
    try {
      window.localStorage.setItem('kilrun.scaleFromSide', scaleFromSide ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [scaleFromSide]);

  const applyMagnetSnap = () => {
    // 2+ selected: join them face-to-face (pick which side).
    // 1 selected: attach to the nearest neighbor if close, else floor.
    if (selectedIds.length >= 2) {
      setSnapFaceAnchorRect(snapMagnetBtnRef.current?.getBoundingClientRect() ?? null);
      setSnapFaceMenuOpen((v) => !v);
      return;
    }
    const attached = apiRef.current?.snapSelectionToNearestNeighbor();
    if (attached) {
      toast({
        title: 'Attached',
        description: 'Clicked onto the nearest object’s closest face.',
      });
      return;
    }
    const ok = apiRef.current?.snapSelectedToFloor(
      selectedIds.length ? selectedIds : selectedId ? [selectedId] : undefined
    );
    toast({
      title: ok ? 'Snapped to floor' : 'Select an object first',
      description: ok
        ? 'Nothing close enough to attach — sat on the floor / surface under it.'
        : undefined,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inField =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        !!(e.target as HTMLElement)?.isContentEditable;
      // playTestLive mounts the real KilrunEngine (gameplay's own keyboard
      // handling) over the editor — without this guard, ordinary gameplay
      // keys (WASD, E, R, V, H, B, …) also drove the hidden editor
      // underneath: switching tools/gizmo mode, toggling grid snap, and
      // Delete/Escape could delete the prior selection or pop the exit-editor
      // confirm dialog mid-test.
      if (playTestRef.current || playTestLiveRef.current) return;

      // Save / Hide UI must win over the browser even while a Properties
      // field is focused — otherwise Ctrl+S downloads the page and Ctrl+H
      // opens History.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleManualSave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        if (!e.repeat) toggleEditorUi();
        return;
      }
      // Ctrl+, opens Engine & editor settings (works even inside a field).
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        if (!e.repeat) openSettings('graphics');
        return;
      }
      // Ctrl+K opens the search box (and closes it again).
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!e.repeat && !anyStudioOpen) setPaletteOpen((v) => !v);
        return;
      }
      if (builderOpen || publishOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setBuilderOpen(false);
          setPublishOpen(false);
        }
        return;
      }
      if (paletteOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setPaletteOpen(false);
        }
        return;
      }
      // F5 / Shift+F5 start preview / live Play Test. These must win over the
      // browser's reload shortcut, while still going through the same mode
      // routing as the Play Test buttons.
      if (e.key === 'F5') {
        e.preventDefault();
        if (!e.repeat) requestPlayTest(e.shiftKey ? 'live' : 'preview');
        return;
      }

      // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y undo the MAP even when focus sits in a number box, slider, colour
      // picker or checkbox (it does after any Properties edit). Only real text fields keep their own undo.
      const isHistoryKey =
        (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y');
      const el = e.target as HTMLInputElement | null;
      const typesText =
        tag === 'TEXTAREA' ||
        !!el?.isContentEditable ||
        (tag === 'INPUT' && ['text', 'search', 'email', 'url', 'tel', 'password', ''].includes((el?.type ?? '').toLowerCase()));
      if (inField && !(isHistoryKey && !typesText)) return;
      // A studio covers the map: its Delete / undo / tool / Esc keys are its
      // own. Only a dialog opened over it still closes from here.
      if (anyStudioOpen && !(e.key === 'Escape' && (showShortcuts || tutorialOpen))) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        redo();
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        // Esc peels off ONE layer per press, top-most first, and never leaves
        // the editor (that used to pop the exit/unsaved-changes prompt, which
        // felt like "Esc closes everything"). Exit is the explicit button.
        // (The settings dialog handles its own Esc in the capture phase.)
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        if (tutorialOpen) {
          setTutorialOpen(false);
          return;
        }
        if (playTestRolePrompt) {
          setPlayTestRolePrompt(false);
          return;
        }
        if (uploadOpen && !uploadBusy) {
          setUploadOpen(false);
          return;
        }
        if (rotateMenuOpen) {
          setRotateMenuOpen(false);
          return;
        }
        if (snapFaceMenuOpen) {
          setSnapFaceMenuOpen(false);
          return;
        }
        if (apiRef.current?.getPendingPlaceKind()) {
          apiRef.current.clearPendingPlace();
          setPendingPlaceKind(null);
          toast({ title: 'Placement cancelled', description: 'Back to Select.' });
          return;
        }
        if (uiCollapsedRef.current) {
          expandMenus();
          return;
        }
        if (freeFly) {
          apiRef.current?.setFreeFly(false);
          return;
        }
        if (selectedId || selectedIds.length > 0) {
          apiRef.current?.setSelectedId(null);
          setSelectedId(null);
          setSelectedIds([]);
          return;
        }
        if (!escHintShownRef.current) {
          escHintShownRef.current = true;
          toast({
            title: 'Esc no longer exits the editor',
            description: 'Use the Exit button in the top bar. Ctrl+, opens settings.',
          });
        }
        return;
      }

      // Placement / edit shortcuts off while free-flying
      if (freeFly) return;

      if (e.ctrlKey || e.metaKey) {
        const combo = e.key.toLowerCase();
        // Text highlighted on the page keeps the browser's own copy.
        const textSelected = !!window.getSelection()?.toString();
        if (combo === 'c' && !textSelected) {
          e.preventDefault();
          copySelection();
        } else if (combo === 'x') {
          e.preventDefault();
          if (!e.repeat) cutSelection();
        } else if (combo === 'v') {
          e.preventDefault();
          if (!e.repeat) pasteClipboard();
        } else if (combo === 'a') {
          e.preventDefault();
          selectAll();
        } else if (combo === 'i') {
          e.preventDefault();
          if (!e.repeat) invertSelection();
        } else if (combo === 'g') {
          e.preventDefault();
          if (!e.repeat) {
            if (e.shiftKey) ungroupSelection();
            else groupSelection();
          }
        } else if (combo === 'p') {
          e.preventDefault();
          requestPlayTest(e.shiftKey ? 'live' : 'preview');
        } else if (combo === 'd') {
          e.preventDefault();
          // OS key auto-repeat would otherwise spam-duplicate the selection
          // while the combo is held.
          if (!e.repeat) apiRef.current?.duplicateSelected(e.shiftKey ? 'z' : 'x');
        }
        // Any other Ctrl combo belongs to the browser, never to a tool key.
        return;
      }
      if (e.code === 'KeyH' && (e.altKey || e.shiftKey)) {
        e.preventDefault();
        if (e.altKey) showAllObjects();
        else hideSelection();
        return;
      }
      if (e.altKey) return;
      if (e.key.startsWith('Arrow') || e.key.startsWith('Page')) {
        if (nudgeSelection(e.key, e.shiftKey)) e.preventDefault();
        return;
      }

      if (e.key === 'w' || e.key === 'W') {
        setExtensionToolId(null);
        setEditTool('select');
        setMode('translate');
      }
      if (e.key === 'e' || e.key === 'E') {
        setExtensionToolId(null);
        setEditTool('select');
        setMode('rotate');
      }
      if (e.key === 'r' || e.key === 'R') {
        setExtensionToolId(null);
        setEditTool('select');
        setMode('scale');
      }
      if (e.key === 'v' || e.key === 'V') {
        setExtensionToolId(null);
        setEditTool('select');
        apiRef.current?.clearPendingPlace();
        setPendingPlaceKind(null);
      }
      if (e.key === 'b' || e.key === 'B') {
        setExtensionToolId(null);
        setEditTool('brush');
        if (!brush || brush === HAMMER_SOLID_MODEL) setBrush('floor-square');
      }
      if (e.key === 'p' || e.key === 'P') {
        setExtensionToolId(null);
        const selModel = docRef.current.entities.find((ent) => ent.id === selectedId)?.model;
        if (selModel && selModel !== HAMMER_SOLID_MODEL) setBrush(selModel);
        else if (!brush || brush === HAMMER_SOLID_MODEL) setBrush('floor-square');
        setEditTool('bucket');
        if (freeFly) apiRef.current?.setFreeFly(false);
      }
      if (e.key === 'h' || e.key === 'H') {
        setExtensionToolId(null);
        setEditTool('hammer');
        setMode('scale');
        if (freeFly) apiRef.current?.setFreeFly(false);
      }
      if (e.key === 'm' || e.key === 'M') {
        if (e.repeat) {
          // OS key auto-repeat would otherwise flap this toggle rapidly while held.
        } else {
          applyMagnetSnap();
        }
      }
      if (e.key === 'g' || e.key === 'G') {
        // OS key auto-repeat would otherwise flap this toggle rapidly while held.
        if (!e.repeat) setGridSnap((v) => !v);
      }
      if (e.key === 'f' || e.key === 'F') apiRef.current?.focusSelected();
      if (e.key === 'Delete' || e.key === 'Backspace') apiRef.current?.deleteSelected();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, selectedId, selectedIds, freeFly, playTest, mapId, brush, showShortcuts, tutorialOpen, playTestRolePrompt, uploadOpen, uploadBusy, rotateMenuOpen, snapFaceMenuOpen, showSettings, anyStudioOpen, activeLayerId, paletteOpen, builderOpen, publishOpen]);

  const filtered = useMemo(() => {
    if (libraryCategory !== 'all' && libraryCategory !== 'built-in') return [];
    const q = query.trim().toLowerCase();
    return PROTOTYPE_MODELS.filter((n) => !q || n.includes(q));
  }, [query, libraryCategory]);

  const filteredLibraryPrefabs = useMemo(() => {
    if (libraryCategory === 'built-in') return [];
    const q = query.trim().toLowerCase();
    return libraryPrefabs.filter(
      (p) =>
        (libraryCategory === 'all' || p.category === libraryCategory) &&
        (!q || p.name.toLowerCase().includes(q))
    );
  }, [libraryPrefabs, query, libraryCategory]);

  const doExport = () => {
    const blob = new Blob([exportJson(apiRef.current?.getDoc() ?? doc)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${doc.name.replace(/\s+/g, '_').toLowerCase()}.json`;
    a.click();
  };

  const patchSelected = (patch: Partial<EditorEntity>) => {
    // Property-panel edits (material, solid toggle, animation, hazard config, etc.)
    // go through here for the single-selection case — this was not calling
    // scheduleHistory(), so Ctrl+Z silently skipped nearly every panel edit and
    // only caught viewport drag/move/rotate/scale mutations. Anchor the
    // pre-edit state like every other mutator does.
    scheduleHistory();
    setDirty(true);
    apiRef.current?.updateSelected(patch);
    pullViewportDoc();
    if (patch.scale && selected?.model) {
      setLastPrefabScale(selected.model, patch.scale as [number, number, number]);
    }
  };

  /** Apply a patch to the current selection (multi + group members). */
  const patchSelection = (patch: Partial<EditorEntity>) => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    if (!base.length) return;
    scheduleHistory();
    const live = apiRef.current?.getDoc() ?? docRef.current;
    const ids = new Set(expandIdsWithGroups(live.entities, base));
    const next = {
      ...live,
      entities: live.entities.map((e) => (ids.has(e.id) ? { ...e, ...patch } : e)),
      environment: ensureEnvironment(live),
    };
    apiRef.current?.setDoc(next);
    docRef.current = next;
    setDoc(next);
    setDirty(true);
  };

  /** What the Modify panel acts on: the selection, expanded to whole groups. */
  const modifySelection = useMemo(() => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    if (!base.length) return [];
    const ids = new Set(expandIdsWithGroups(doc.entities, base));
    return doc.entities.filter((e) => ids.has(e.id));
  }, [doc.entities, selectedIds, selectedId]);

  const addBulkEntities = (added: EditorEntity[], label: string) => {
    if (!added.length) return;
    mutateLiveDoc((d) => ({ ...d, entities: [...d.entities, ...added] }));
    // Select the new pieces so the next op chains off them.
    const ids = added.map((e) => e.id);
    setSelectedIds(ids);
    setSelectedId(ids[0] ?? null);
    apiRef.current?.setSelectedIds(ids);
    toast({ title: label, description: `${ids.length} object${ids.length === 1 ? '' : 's'} added.` });
  };

  const updateBulkEntities = (updated: EditorEntity[], label: string) => {
    if (!updated.length) return;
    const byId = new Map(updated.map((e) => [e.id, e]));
    mutateLiveDoc((d) => ({ ...d, entities: d.entities.map((e) => byId.get(e.id) ?? e) }));
    toast({
      title: label,
      description: `${updated.length} object${updated.length === 1 ? '' : 's'} updated.`,
    });
  };

  const mutateLiveDoc = (fn: (d: MapDocument) => MapDocument) => {
    scheduleHistory();
    setDirty(true);
    const live = structuredClone(apiRef.current?.getDoc() ?? docRef.current);
    const mutated = fn(live);
    const next = { ...mutated, environment: ensureEnvironment(mutated) };
    apiRef.current?.setDoc(next);
    docRef.current = next;
    setDoc(next);
  };

  // ── Clipboard, selection and quick edits ──

  const currentSelection = () => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    const live = apiRef.current?.getDoc() ?? docRef.current;
    const ids = new Set(expandIdsWithGroups(live.entities, base));
    return { live, ids, entities: live.entities.filter((e) => ids.has(e.id)) };
  };

  const copySelection = () => {
    const count = copyToClipboard(currentSelection().entities);
    toast(
      count
        ? { title: `Copied ${count} object${count === 1 ? '' : 's'}`, description: 'Ctrl+V pastes, in this map or another.' }
        : { title: 'Nothing to copy', description: 'Select an object first.', variant: 'destructive' }
    );
    return count;
  };

  const cutSelection = () => {
    if (!copySelection()) return;
    scheduleHistory();
    apiRef.current?.deleteSelected();
  };

  const pasteClipboard = () => {
    const api = apiRef.current;
    if (!api) return;
    const copies = prepareForPaste(readClipboard(), api.getDoc(), { activeLayerId, step: docRef.current.gridSize || 1 });
    if (!copies.length) {
      toast({ title: 'Clipboard is empty', description: 'Copy objects with Ctrl+C first.' });
      return;
    }
    // Each paste is its own undo step.
    flushHistory();
    api.insertEntities(copies);
    flushHistory();
  };

  const addStructure = (make: (ctx: BuildContext) => EditorEntity[]) => {
    const api = apiRef.current;
    if (!api) return;
    const grid = docRef.current.gridSize || 1;
    const [x, y, z] = api.getViewFocus();
    const at: [number, number, number] = [Math.round(x / grid) * grid, y, Math.round(z / grid) * grid];
    const added = make({ at, layerId: activeLayerId });
    // One undo step for the whole piece.
    flushHistory();
    api.insertEntities(added);
    flushHistory();
    setBuilderOpen(false);
    toast({ title: `Added ${added.length} objects`, description: 'They are grouped and selected.' });
  };

  const selectIds = (ids: string[]) => {
    apiRef.current?.setSelectedIds(ids);
  };

  const selectAll = () => selectIds(selectableIds(apiRef.current?.getDoc() ?? docRef.current));

  const invertSelection = () => {
    const { live, ids } = currentSelection();
    selectIds(selectableIds(live).filter((id) => !ids.has(id)));
  };

  const nudgeSelection = (key: string, big: boolean) => {
    const api = apiRef.current;
    if (!api) return false;
    const offset = nudgeOffset(key, api.getCameraState(), (docRef.current.gridSize || 1) * (big ? 5 : 1));
    return offset ? api.nudgeSelected(offset) : false;
  };

  const hideSelection = () => {
    const { ids } = currentSelection();
    if (!ids.size) return;
    mutateLiveDoc((d) => ({
      ...d,
      entities: d.entities.map((e) => (ids.has(e.id) ? { ...e, visible: false } : e)),
    }));
    apiRef.current?.setSelectedId(null);
    toast({ title: `Hid ${ids.size} object${ids.size === 1 ? '' : 's'}`, description: 'Alt+H shows everything again.' });
  };

  const showAllObjects = () => {
    const live = apiRef.current?.getDoc() ?? docRef.current;
    if (!live.entities.some((e) => e.visible === false)) return;
    mutateLiveDoc((d) => ({
      ...d,
      entities: d.entities.map((e) => (e.visible === false ? { ...e, visible: true } : e)),
    }));
  };

  const goToObject = (id: string) => {
    setEditTool('select');
    selectIds([id]);
    apiRef.current?.focusSelected();
  };

  const paletteItems = (): PaletteItem[] => {
    const live = apiRef.current?.getDoc() ?? docRef.current;
    const command = (id: string, label: string, run: () => void, keys?: string): PaletteItem => ({
      id: `cmd-${id}`,
      group: 'Command',
      label,
      keys: keys ?? shortcutKeys(id),
      run,
    });
    const engine = (id: string, label: string, type: string, keys?: string) =>
      command(id, label, () => handleEngineCommandRef.current(type), keys);
    return [
      engine('save', 'Save map', 'save'),
      engine('undo', 'Undo', 'undo'),
      engine('redo', 'Redo', 'redo'),
      engine('play', 'Play Test', 'play', 'F5'),
      engine('play-live', 'Play Test (Live)', 'play-live', 'Shift+F5'),
      command('copy', 'Copy selection', () => void copySelection()),
      command('cut', 'Cut selection', cutSelection),
      command('paste', 'Paste', pasteClipboard),
      engine('duplicate', 'Duplicate selection', 'duplicate'),
      engine('delete', 'Delete selection', 'delete'),
      engine('group', 'Group selection', 'group'),
      engine('ungroup', 'Ungroup selection', 'ungroup'),
      command('select-all', 'Select all', selectAll),
      command('invert', 'Invert selection', invertSelection),
      command('hide', 'Hide selection', hideSelection),
      command('show-all', 'Show all hidden objects', showAllObjects),
      engine('focus', 'Frame selection or whole map', 'focus-selected'),
      engine('floor', 'Drop selection to the floor', 'snap-floor', ''),
      command('build', 'Build a room, stairs, platform run, movement course or Horde arena', () => setBuilderOpen(true), ''),
      engine('layout-check', 'Check the layout and name areas for the minimap', 'layout-check', ''),
      engine('grid-snap', 'Toggle grid', 'toggle-grid', ''),
      engine('collision', 'Show / hide collision boxes', 'toggle-collision-gizmos', ''),
      engine('cam-top', 'Camera: top view', 'camera-top', ''),
      engine('cam-front', 'Camera: front view', 'camera-front', ''),
      engine('cam-side', 'Camera: side view', 'camera-side', ''),
      engine('cam-reset', 'Camera: reset', 'reset-camera', ''),
      engine('layout-split', 'View layout: split', 'layout-split', ''),
      engine('layout-single', 'View layout: single', 'layout-single', ''),
      engine('settings', 'Engine & editor settings', 'engine-settings'),
      engine('layers', 'Open Layers', 'tab-layers', ''),
      engine('outliner', 'Open Outliner', 'tab-outliner', ''),
      engine('world', 'Open World settings', 'tab-world', ''),
      engine('export', 'Export map file', 'export', ''),
      engine('import', 'Import map file', 'import', ''),
      ...READY_MAPS.map((t) => engine(t.command, `Load template: ${t.label}`, t.command, '')),
      engine('shortcuts', 'Keyboard shortcuts', 'shortcuts', ''),
      ...live.entities
        .filter((e) => e.kind !== 'player')
        .map(
          (e): PaletteItem => ({
            id: `ent-${e.id}`,
            group: 'Object',
            label: e.name || e.kind,
            hint: e.kind,
            run: () => goToObject(e.id),
          })
        ),
      ...PROTOTYPE_MODELS.map(
        (name): PaletteItem => ({
          id: `model-${name}`,
          group: 'Place model',
          label: name,
          run: () => {
            setExtensionToolId(null);
            setBrush(name);
            setEditTool('brush');
          },
        })
      ),
    ];
  };

  const applyBatchTransform = (key: TransformKey, axis: Axis, text: string) => {
    const ids = new Set(modifySelection.map((e) => e.id));
    const live = apiRef.current?.getDoc() ?? docRef.current;
    if (!batchTransform(live, ids, key, axis, text).changed) {
      toast({
        title: 'Nothing changed',
        description: 'Type a number, or +=2, -=2, *=2, /=2. Locked objects are skipped.',
      });
      return;
    }
    mutateLiveDoc((d) => batchTransform(d, ids, key, axis, text).doc);
  };

  const groupSelection = () => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    if (base.length < 2) {
      toast({
        title: 'Select 2+ objects',
        description: 'Shift+click multiple objects, then Group.',
        variant: 'destructive',
      });
      return;
    }
    const groupId = generateId('grp');
    patchSelection({ groupId });
    toast({ title: 'Grouped', description: `${base.length} objects linked.` });
  };

  const ungroupSelection = () => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    if (!base.length) return;
    mutateLiveDoc((d) => {
      const ids = new Set(expandIdsWithGroups(d.entities, base));
      const anyGrouped = d.entities.some((e) => ids.has(e.id) && e.groupId);
      if (!anyGrouped) return d;
      return {
        ...d,
        entities: d.entities.map((e) => {
          if (!ids.has(e.id) || !e.groupId) return e;
          const { groupId: _removed, ...rest } = e;
          return rest;
        }),
      };
    });
    toast({ title: 'Ungrouped', description: 'Objects are independent again.' });
  };

  const persistCsgOrWarn = async (dataUrl: string, filename: string) => {
    const url = await persistEditorModelDataUrl(dataUrl, filename);
    if (url.startsWith('data:')) {
      toast({
        title: 'CSG kept locally',
        description:
          'Link live game and keep the mesh under ~4 MB to publish it. Publish rejects inline meshes.',
      });
    }
    return url;
  };

  /** First selected = stays (base), last shift-clicked = cut off (cutter). */
  const runCsgSubtract = async () => {
    if (selectedIds.length !== 2) {
      toast({
        title: 'Select exactly 2 objects',
        description: 'Click the object that stays, then shift+click the one to cut off, then Subtract.',
        variant: 'destructive',
      });
      return;
    }
    const base = doc.entities.find((e) => e.id === selectedIds[0]);
    const cutter = doc.entities.find((e) => e.id === selectedIds[1]);
    if (!base || !cutter) return;
    if (!isCsgEligible(base) || !isCsgEligible(cutter)) {
      toast({
        title: 'Not supported',
        description: 'Subtract works on Hammer solids (Box, Cylinder, Wedge, …) and prior merge results.',
        variant: 'destructive',
      });
      return;
    }
    setCsgBusy(true);
    try {
      const result = await subtractEntities(base, cutter);
      if ('error' in result) {
        toast({ title: 'Subtract failed', description: result.error, variant: 'destructive' });
        return;
      }
      const deleted = isCsgDeleteResult(result);
      const meshUrl = isCsgDeleteResult(result)
        ? ''
        : await persistCsgOrWarn(result.customModelUrl, 'csg-subtract.glb');
      mutateLiveDoc((d) => {
        let entities = d.entities.filter((e) => e.id !== cutter.id);
        entities = deleted
          ? entities.filter((e) => e.id !== base.id)
          : entities.map((e) =>
              e.id === base.id
                ? {
                    ...e,
                    model: undefined,
                    primitive: undefined,
                    customModelUrl: meshUrl,
                    position: result.position,
                    rotation: result.rotation,
                    scale: result.scale,
                    collisionSize: result.collisionSize,
                    csgPads: result.csgPads,
                    csgOp: result.csgOp,
                    csgSources: result.csgSources,
                    csgWarning: result.warning,
                    solid: true,
                    collideMaterial: 'solid' as const,
                  }
                : e
            );
        return { ...d, entities };
      });
      const nextSelected = deleted ? null : base.id;
      setSelectedIds([]);
      setSelectedId(nextSelected);
      apiRef.current?.setSelectedId(nextSelected);
      if (deleted) {
        toast({ title: 'Object removed', description: 'The cutter fully covered the base — nothing left.' });
      } else if (result.warning) {
        toast({ title: 'Subtract applied', description: result.warning });
      } else {
        toast({ title: 'Subtract applied', description: 'Collision matches the cut exactly.' });
      }
    } catch (err) {
      toast({
        title: 'Subtract failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setCsgBusy(false);
    }
  };

  /** Merge 2+ selected objects into one visual + collision piece. */
  const runCsgUnion = async () => {
    if (selectedIds.length < 2) {
      toast({
        title: 'Select 2+ objects',
        description: 'Shift+click multiple Hammer solids, then Union.',
        variant: 'destructive',
      });
      return;
    }
    const sources = selectedIds
      .map((id) => doc.entities.find((e) => e.id === id))
      .filter((e): e is EditorEntity => !!e);
    if (sources.length !== selectedIds.length || sources.some((e) => !isCsgEligible(e))) {
      toast({
        title: 'Not supported',
        description: 'Union works on Hammer solids (Box, Cylinder, Wedge, …) and prior merge results.',
        variant: 'destructive',
      });
      return;
    }
    setCsgBusy(true);
    try {
      const result = await unionEntities(sources);
      if ('error' in result || isCsgDeleteResult(result)) {
        toast({
          title: 'Union failed',
          description: 'error' in result ? result.error : 'Unexpected result.',
          variant: 'destructive',
        });
        return;
      }
      const newId = generateId('csg');
      const meshUrl = await persistCsgOrWarn(result.customModelUrl, 'csg-union.glb');
      mutateLiveDoc((d) => {
        const entities = d.entities.filter((e) => !selectedIds.includes(e.id));
        const merged: EditorEntity = {
          id: newId,
          name: 'Union',
          kind: 'prop',
          layerId: sources[0].layerId,
          position: result.position,
          rotation: result.rotation,
          scale: result.scale,
          color: sources[0].color,
          customModelUrl: meshUrl,
          collisionSize: result.collisionSize,
          csgPads: result.csgPads,
          csgOp: result.csgOp,
          csgSources: result.csgSources,
          solid: true,
          collideMaterial: 'solid',
        };
        return { ...d, entities: [...entities, merged] };
      });
      setSelectedIds([]);
      setSelectedId(newId);
      apiRef.current?.setSelectedId(newId);
      toast({ title: 'Combined', description: `${sources.length} objects merged into one.` });
    } catch (err) {
      toast({
        title: 'Union failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setCsgBusy(false);
    }
  };

  /** Keep only the overlapping volume of two selected solids. */
  const runCsgIntersect = async () => {
    if (selectedIds.length !== 2) {
      toast({
        title: 'Select exactly 2 objects',
        description: 'Shift+click two overlapping Hammer solids, then Intersect.',
        variant: 'destructive',
      });
      return;
    }
    const a = doc.entities.find((e) => e.id === selectedIds[0]);
    const b = doc.entities.find((e) => e.id === selectedIds[1]);
    if (!a || !b) return;
    if (!isCsgEligible(a) || !isCsgEligible(b)) {
      toast({
        title: 'Not supported',
        description: 'Intersect works on Hammer solids (Box, Cylinder, Wedge, …) and prior merge results.',
        variant: 'destructive',
      });
      return;
    }
    setCsgBusy(true);
    try {
      const result = await intersectEntities(a, b);
      if ('error' in result) {
        toast({ title: 'Intersect failed', description: result.error, variant: 'destructive' });
        return;
      }
      const deleted = isCsgDeleteResult(result);
      const newId = generateId('csg');
      const meshUrl = isCsgDeleteResult(result)
        ? ''
        : await persistCsgOrWarn(result.customModelUrl, 'csg-intersect.glb');
      mutateLiveDoc((d) => {
        const entities = d.entities.filter((e) => e.id !== a.id && e.id !== b.id);
        if (deleted) return { ...d, entities };
        const merged: EditorEntity = {
          id: newId,
          name: 'Intersect',
          kind: 'prop',
          layerId: a.layerId,
          position: result.position,
          rotation: result.rotation,
          scale: result.scale,
          color: a.color,
          customModelUrl: meshUrl,
          collisionSize: result.collisionSize,
          csgPads: result.csgPads,
          csgOp: result.csgOp,
          csgSources: result.csgSources,
          csgWarning: result.warning,
          solid: true,
          collideMaterial: 'solid',
        };
        return { ...d, entities: [...entities, merged] };
      });
      setSelectedIds([]);
      if (deleted) {
        setSelectedId(null);
        apiRef.current?.setSelectedId(null);
        toast({ title: 'Nothing left', description: 'The two solids did not overlap.' });
      } else {
        setSelectedId(newId);
        apiRef.current?.setSelectedId(newId);
        toast({
          title: 'Intersect applied',
          description: result.warning ?? 'Only the overlapping volume remains. Restore original brushes from Properties if you need to re-edit.',
        });
      }
    } catch (err) {
      toast({
        title: 'Intersect failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setCsgBusy(false);
    }
  };

  const restoreCsgSources = () => {
    if (!selected?.csgSources?.length) return;
    const sources = selected.csgSources.map((s) => ({
      ...structuredClone(s),
      id: generateId(),
      name: s.name || 'Brush',
    }));
    const keepId = selected.id;
    mutateLiveDoc((d) => ({
      ...d,
      entities: [...d.entities.filter((e) => e.id !== keepId), ...sources],
    }));
    setSelectedIds(sources.map((s) => s.id));
    setSelectedId(sources[0]?.id ?? null);
    apiRef.current?.setSelectedIds(sources.map((s) => s.id));
    toast({
      title: 'Brushes restored',
      description: `${sources.length} original solid${sources.length === 1 ? '' : 's'} put back. The baked mesh was removed.`,
    });
  };

  const selectionIds = useMemo(() => {
    const base = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    return expandIdsWithGroups(doc.entities, base);
  }, [doc.entities, selectedId, selectedIds]);

  const selectionMeta = useMemo(() => {
    const ents = doc.entities.filter((e) => selectionIds.includes(e.id));
    if (!ents.length) {
      return { count: 0, allVisible: true, allLocked: false, anyGrouped: false };
    }
    return {
      count: ents.length,
      allVisible: ents.every((e) => e.visible !== false),
      allLocked: ents.every((e) => Boolean(e.locked)),
      anyGrouped: ents.some((e) => Boolean(e.groupId)),
    };
  }, [doc.entities, selectionIds]);

  const patchEntityById = (id: string, patch: Partial<EditorEntity>) => {
    // For the selected entity `updateSelected` is the complete path: it applies
    // the patch to the live doc, fills in defaults for a changed kind, rebuilds
    // the object, and reports back through onDocChange. Going through
    // mutateLiveDoc as well applied and synced the same patch a second time.
    if (id === selectedId && apiRef.current) {
      scheduleHistory();
      apiRef.current.updateSelected(patch);
      return;
    }
    mutateLiveDoc((d) => ({
      ...d,
      entities: d.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const sortedLayers = useMemo(
    () => (doc.layers ?? []).slice().sort((a, b) => a.order - b.order),
    [doc.layers]
  );
  const activeLayer = doc.layers.find((l) => l.id === activeLayerId) ?? sortedLayers[0] ?? null;

  const applyDocLayers = (
    layersOrFn: typeof doc.layers | ((prev: typeof doc.layers) => typeof doc.layers)
  ) => {
    mutateLiveDoc((d) => {
      const layers = typeof layersOrFn === 'function' ? layersOrFn(d.layers) : layersOrFn;
      return { ...d, layers };
    });
  };

  const setLayerFlag = (
    id: string,
    patch: Partial<{ visible: boolean; locked: boolean; name: string }>
  ) => {
    applyDocLayers((layers) => layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  /** Hide every layer except this one — inspect a single build level. */
  const soloLayer = (id: string) => {
    applyDocLayers((layers) => layers.map((l) => ({ ...l, visible: l.id === id })));
    setActiveLayerId(id);
  };

  const showAllLayers = () => {
    applyDocLayers((layers) => layers.map((l) => ({ ...l, visible: true })));
  };

  const moveSelectionToLayer = (layerId: string) => {
    const selection = selectedIds.length ? selectedIds : selectedId ? [selectedId] : [];
    if (!selection.length) return;
    mutateLiveDoc((d) => {
      const ids = new Set(expandIdsWithGroups(d.entities, selection));
      return {
        ...d,
        entities: d.entities.map((e) => (ids.has(e.id) ? { ...e, layerId } : e)),
      };
    });
  };

  const addBuildLevel = () => {
    const layer = {
      id: generateId('layer'),
      name: '',
      visible: true,
      locked: false,
      order: 0,
    };
    applyDocLayers((layers) => {
      const order = layers.length ? Math.max(...layers.map((l) => l.order)) + 1 : 0;
      layer.name = `Level ${order}`;
      layer.order = order;
      return [...layers, layer];
    });
    setActiveLayerId(layer.id);
  };

  const deleteBuildLevel = async (id: string) => {
    const layers = docRef.current.layers ?? [];
    if (layers.length <= 1) {
      toast({
        title: 'Keep at least one level',
        description: 'A map always needs a Floor / Level 0 to paint onto.',
        variant: 'destructive',
      });
      return;
    }
    const sorted = [...layers].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const fallback = sorted[idx - 1] ?? sorted[idx + 1];
    if (!fallback) return;
    const count = docRef.current.entities.filter((e) => e.layerId === id).length;
    const label = sorted[idx].name || `Level ${idx}`;
    if (
      count > 0 &&
      typeof window !== 'undefined' &&
      !(await confirmDialog(
        `Delete “${label}”? ${count} object${count === 1 ? '' : 's'} will move to “${fallback.name}”.`
      ))
    ) {
      return;
    }
    mutateLiveDoc((d) => ({
      ...d,
      layers: d.layers.filter((l) => l.id !== id),
      entities: d.entities.map((e) => (e.layerId === id ? { ...e, layerId: fallback.id } : e)),
    }));
    if (activeLayerId === id) setActiveLayerId(fallback.id);
  };

  const armPlaceSpawn = (
    kind: Parameters<NonNullable<EditorViewportApi['placeSpawn']>>[0]
  ) => {
    setEditTool('select');
    apiRef.current?.placeSpawn(kind);
  };

  const armPlaceEntity = (kind: EditorEntity['kind'], model?: string) => {
    setEditTool('select');
    apiRef.current?.placeEntity(kind, model);
  };

  /**
   * Opens any studio panel. What used to be nine near-identical openX helpers is
   * now this one, driven by the plugin's declared `studio` options.
   */
  const openStudioTab = (id: SidebarTab, studio?: MapEditorStudioOptions) => {
    if (studio?.ensurePlayerEntity) {
      const ensured = ensureMapPlayerEntity(docRef.current);
      if (ensured.created) {
        scheduleHistory();
        setDoc(ensured.doc);
        docRef.current = ensured.doc;
        apiRef.current?.setDoc(ensured.doc);
      }
    }
    if (studio?.clearSelection) {
      // Studios edit platform settings, so nothing stays selected on the map.
      setSelectedId(null);
      apiRef.current?.setSelectedId(null);
      setSelectedIds([]);
    }
    playSound('ui_transition');
    setTab(id);
    setUiCollapsed(false);
    setPropsOpen(false);
    setSidebarOpen(true);
  };

  const openStudioPluginTab = (id: SidebarTab) => {
    openStudioTab(id, getSidebarPlugin(id)?.studio);
  };

  const openPlayerStudio = () => openStudioPluginTab('player');
  const openModelEditor = () => openStudioPluginTab('skins');

  const saveShopSettings = (settings: MapShopSettings) => {
    mutateLiveDoc((d) => ({ ...d, shopSettings: settings }));
    toast({
      title: 'Buy menu saved',
      description: `${settings.items.filter((i) => i.enabled).length} weapons · ${(settings.skins ?? []).filter((s) => s.enabled).length} skins.`,
    });
  };

  const saveCustomMoves = (moves: import('./map-document').CustomMoveDef[]) => {
    mutateLiveDoc((d) => ({ ...d, customMoves: moves }));
  };

  const saveWeaponDef = (def: Partial<import('./map-document').MapWeaponDef>) => {
    mutateLiveDoc((d) => ({ ...d, weaponDef: { ...d.weaponDef, ...def } }));
    toast({ title: 'Weapon saved', description: 'Weapon definition saved to map.' });
  };

  const saveCombatSettings = (settings: Partial<import('./map-document').CombatSettings>) => {
    mutateLiveDoc((d) => ({ ...d, combatSettings: { ...d.combatSettings, ...settings } }));
    toast({ title: 'Combat settings saved', description: 'Physics and combat applied to map.' });
  };

  const applySkinsToPlayer = (attachments: SkinAttachment[]) => {
    const player = findPlayerEntity(docRef.current);
    if (!player) return;
    mutateLiveDoc((d) => {
      const playerSkins = attachments.length > 0 ? attachments : undefined;
      return {
        ...d,
        entities: d.entities.map((e) => (e.id === player.id ? { ...e, playerSkins } : e)),
      };
    });
    toast({
      title: attachments.length > 0 ? 'Skins applied to player avatar' : 'Skins removed from player avatar',
    });
  };

  const playerAvatar =
    findPlayerEntity(doc) ??
    (playerStudioOpen || modelEditorOpen || tpsViewOpen
      ? findPlayerEntity(docRef.current)
      : null);

  const wireTrapToButton = (trapId: string, buttonId: string) => {
    mutateLiveDoc((d) => ({
      ...d,
      entities: d.entities.map((e) => {
        if (e.id !== trapId) return e;
        const anim = ensureAnimation(e);
        return {
          ...e,
          kind: e.kind === 'prop' ? ('trap' as const) : e.kind,
          animation: {
            ...anim,
            trigger: 'signal' as const,
            listenToEntityId: buttonId,
          },
        };
      }),
    }));
  };

  const patchEnv = (partial: Partial<typeof env>) => {
    const next = { ...env, ...partial };
    mutateLiveDoc((d) => ({ ...d, environment: next }));
    apiRef.current?.applyEnvironment(next);
  };

  const closeStudioPanels = () => {
    setTab((prev) => (isStudioSidebarTab(prev) ? 'assets' : prev));
  };
  /** For flows that have already asked about unsaved studio work. */
  const dropStudioPanels = () => {
    setTabRaw((prev) => (isStudioSidebarTab(prev) ? 'assets' : prev));
  };

  const selectLibraryTab = (id: SidebarTab) => {
    if (isStudioSidebarTab(id)) return;
    setTab(id);
    setSidebarOpen(true);
  };

  const saveTpsToMap = (settings: TpsViewSettings) => {
    const clean = sanitizeTpsView(settings);
    mutateLiveDoc((d) => ({ ...d, tpsView: clean }));
    toast({
      title: '3rd View saved to map',
      description:
        mapId === getActivePlayMapIdForMode('deathrun')
          ? 'This is the MAIN Deathrun map, so every map uses this camera. Press Save (top toolbar) to publish it.'
          : 'Saved on this map, but matches use the MAIN Deathrun map\'s camera. Change it there to affect play.',
    });
  };

  const startPlay = async (tpsOverride?: TpsViewSettings | null) => {
    if (freeFly) apiRef.current?.setFreeFly(false);
    // Snapshot camera so Exit restores the exact map view you left
    cameraBeforePlayRef.current = apiRef.current?.getCameraState() ?? null;
    apiRef.current?.setPaused(true);
    // Every Solid prop must have mesh-fit collision before Play Test builds
    // its pad list — a wall/prop marked Solid without a bake still falls
    // back to one bounding-box collider (blocks doorway openings/arches
    // solid). Users were relying on manually clicking "Bake"/"Fix Solid
    // Collision" first, which is easy to forget and left stale maps broken;
    // do it here automatically so entering Play Test always reflects the
    // real mesh shape with no extra step. Only stale/missing bakes are
    // recomputed — a prop baked before a voxelizer accuracy fix has a stale
    // meshCollisionBakeKey and is re-fit, while unchanged props are skipped
    // (see PLAY_TEST_MESH_BAKE_OPTS).
    // A prop that can't be fitted (its file is out of reach) collides as a box: the test starts all the same.
    await bakeAllSolidMeshCollision(PLAY_TEST_MESH_BAKE_OPTS);
    // Do NOT auto-insert Player Avatar into the map — Play Test uses default
    // mannequin / existing avatar, and invents Start on a floor if needed.
    // Kept on this computer only: a test has nothing to do with the website. Autosave uploads it later.
    writeLocalDraft();
    emitPlaytest('beforeStart', { live: false, mode: gameMode });
    setPlayTpsOverride(tpsOverride ?? null);
    setPlayTest(true);
  };

  const exitPlayTest = () => {
    setPlayTest(false);
    setPlayTpsOverride(null);
    setPlayTestRole(undefined);
    // Keep editor host mounted — resume WebGL and restore camera (fixes blank screen)
    requestAnimationFrame(() => {
      apiRef.current?.setPaused(false);
      apiRef.current?.resize();
      const saved = cameraBeforePlayRef.current;
      if (saved) apiRef.current?.setCameraState(saved);
      else apiRef.current?.resetCamera();
      cameraBeforePlayRef.current = null;
    });
  };

  /** Batch-fits mesh collision for every Solid prop that's still using the
   * default full-bounding-box collider (i.e. placed/marked Solid before
   * per-prop auto-bake existed, or baked entities from an older save).
   * Brings existing maps in line with newly-placed props without making
   * the user re-toggle the Material dropdown on each one by hand. */
  const bakeAllSolidMeshCollision = async (
    opts?: { silent?: boolean; force?: boolean }
  ): Promise<boolean> => {
    const targets = solidsToFit(apiRef.current?.getDoc() ?? docRef.current, opts?.force);
    if (!targets.length) {
      if (!opts?.silent) {
        toast({
          title: 'Nothing to fix',
          description: 'Every Solid prop already has mesh-fit collision.',
        });
      }
      return true;
    }
    setBakingAllMesh(true);
    let ok = 0;
    let fail = 0;
    let firstError = '';
    const results = (await apiRef.current?.bakeMeshCollisions(targets.map((e) => e.id))) ?? [];
    for (const [i, e] of targets.entries()) {
      const result = results[i];
      if (result && !result.error) ok++;
      else {
        fail++;
        if (!firstError) firstError = `${e.name || e.id}: ${result?.error ?? 'Editor is unavailable.'}`;
      }
    }
    setBakingAllMesh(false);
    if (fail) {
      toast({
        title: 'Some mesh collision could not be fitted',
        description: `${fail} prop${fail === 1 ? ' uses' : 's use'} a plain box as collision for now. ${firstError}`,
        variant: 'destructive',
      });
    } else if (!opts?.silent) {
      toast({
        title: 'Mesh collision fitted',
        description: `${ok} prop${ok === 1 ? '' : 's'} updated to match their real shape.`,
      });
    }
    return fail === 0;
  };

  const bakeMismatchedSolidCollision = async () => {
    const live = apiRef.current?.getDoc() ?? docRef.current;
    const ids = collisionMismatchIds(live);
    const targets = live.entities.filter((e) => ids.has(e.id));
    if (!targets.length) {
      toast({
        title: 'Nothing to bake',
        description: 'No amber-flagged solids left.',
      });
      return;
    }
    setBakingAllMesh(true);
    let ok = 0;
    let fail = 0;
    for (const result of (await apiRef.current?.bakeMeshCollisions(targets.map((e) => e.id))) ?? []) {
      if (result.error) fail++;
      else ok++;
    }
    setBakingAllMesh(false);
    toast({
      title: 'Flagged collision baked',
      description: `${ok} solid${ok === 1 ? '' : 's'} fitted${fail ? ` (${fail} failed)` : ''}.`,
      variant: fail && !ok ? 'destructive' : undefined,
    });
  };

  /** "Play Test (Live)" — same pre-play snapshot/pause/persist as startPlay,
   * but launches the real KilrunEngine against a private practice room
   * instead of the local MapPlayPreview renderer. */
  const startPlayLive = async () => {
    if (freeFly) apiRef.current?.setFreeFly(false);
    cameraBeforePlayRef.current = apiRef.current?.getCameraState() ?? null;
    apiRef.current?.setPaused(true);
    // Same auto-bake as startPlay — the live server reads whatever collision
    // is persisted, so it must be up to date before persist() runs.
    if (!(await bakeAllSolidMeshCollision(PLAY_TEST_MESH_BAKE_OPTS))) {
      apiRef.current?.setPaused(false);
      cameraBeforePlayRef.current = null;
      return;
    }
    saveWithoutGoingLive();
    emitPlaytest('beforeStart', { live: true, mode: gameMode });
    setPlayTestLive(true);
  };

  const requestPlayTest = (requested: 'preview' | 'live') => {
    const mode = getMapGameMode(docRef.current);
    const target = requested;
    if (mode === 'deathrun' || mode === 'competitive') {
      setPlayTestPromptTarget(target);
      setPlayTestRolePrompt(true);
      return;
    }
    setPlayTestRole(undefined);
    if (target === 'live') void startPlayLive();
    else void startPlay();
  };

  const exitPlayTestLive = () => {
    setPlayTestLive(false);
    setPlayTestRole(undefined);
    requestAnimationFrame(() => {
      apiRef.current?.setPaused(false);
      apiRef.current?.resize();
      const saved = cameraBeforePlayRef.current;
      if (saved) apiRef.current?.setCameraState(saved);
      else apiRef.current?.resetCamera();
      cameraBeforePlayRef.current = null;
    });
  };

  const brains: MapEditorBrains = {
    doc,
    mapId,
    isMobile,
    tab,
    selectedId,
    selectedIds,
    playerAvatar: playerAvatar ?? null,
    sortedLayers,
    activeLayerId,
    setActiveLayerId,
    closeStudioPanels,
    startPlay,
    saveTpsToMap,
    openPlayerStudio,
    openModelEditor,
    patchEntityById,
    saveCustomMoves,
    applySkinsToPlayer,
    saveWeaponDef,
    saveCombatSettings,
    saveShopSettings,
    showAllLayers,
    addBuildLevel,
    setLayerFlag,
    soloLayer,
    deleteBuildLevel,
    moveSelectionToLayer,
    apiRef,
    setSelectedId,
    setSelectedIds,
    setTutorialOpen,
    setSidebarOpen,
    setUiCollapsed,
    prefabs,
    setPrefabs,
    cloudPrefabs,
    setCloudPrefabs,
    prefabName,
    setPrefabName,
    prefabSnapBtnRef,
    snapFaceMenuOpen,
    setSnapFaceMenuOpen,
    snapFaceAnchorRect,
    setSnapFaceAnchorRect,
    selected,
    env,
    patchSelected,
    patchEnv,
    editTool,
    setEditTool,
    texFileRef,
    paintTextureUrl,
    setPaintTextureUrl,
    copiedTextureInfo,
    setCopiedTextureInfo,
    paintRepeat,
    setPaintRepeat,
    paintWorldScale,
    setPaintWorldScale,
    customTextures,
    setCustomTextures,
    mutateLiveDoc,
    toolsOpen,
    setToolsOpen,
    skyFileRef,
    editorPerf,
    setEditorPerf,
    query,
    setQuery,
    setUploadOpen,
    libraryCategories,
    libraryCategory,
    setLibraryCategory,
    brush,
    setBrush,
    freeFly,
    pendingPlaceKind,
    setPendingPlaceKind,
    filtered,
    filteredLibraryPrefabs,
    reloadPrefabLibrary,
    setTab,
    openStudioTab,
    toast: (opts) => {
      toast({
        title: typeof opts.title === 'string' ? opts.title : undefined,
        description: typeof opts.description === 'string' ? opts.description : undefined,
        variant: opts.variant,
      });
    },
  };

  const [pluginEpoch, setPluginEpoch] = useState(0);
  useEffect(() => {
    const bump = () => setPluginEpoch((n) => n + 1);
    window.addEventListener('kilrun-plugins-changed', bump);
    return () => window.removeEventListener('kilrun-plugins-changed', bump);
  }, []);
  const sidebarPlugin = getSidebarPlugin(tab);
  const railPlugins = getSidebarPlugins();
  void pluginEpoch;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('kilrun-engine-ui-state', {
        detail: {
          uiCollapsed,
          sidebarOpen,
          toolsOpen,
          propsOpen,
          gridVisible: env.gridVisible !== false,
          showAllCollisionGizmos,
          viewLayout,
          freeFly,
          editorPerf,
          showHelp,
        },
      })
    );
  }, [
    uiCollapsed,
    sidebarOpen,
    toolsOpen,
    propsOpen,
    env.gridVisible,
    showAllCollisionGizmos,
    viewLayout,
    freeFly,
    editorPerf,
    showHelp,
  ]);

  handleEngineCommandRef.current = async (type: string) => {
    if (type === 'save') handleManualSave();
    else if (type === 'upload-draft') uploadDraftToLive();
    else if (type === 'export') doExport();
    else if (type === 'import') fileRef.current?.click();
    else if (READY_MAPS.some((t) => t.command === type)) {
      const create = READY_MAPS.find((t) => t.command === type)!.create;
      if (!(await confirmLeaveStudio())) return;
      if (isDirty() && !(await confirmDialog('Loading a template replaces the current map in the editor.\n\nSave first if you need this map.'))) return;
      const tpl = withDeathrunDefaults(create(), { keepEnvironment: true });
      const withEnv = { ...tpl, name: uniqueMapName(tpl.name), environment: ensureEnvironment(tpl) };
      const id = generateId('map');
      saveMap(id, withEnv);
      dropStudioPanels();
      setMapListTick((t) => t + 1);
      apiRef.current?.setSelectedId(null);
      setMapId(id);
      setDoc(withEnv);
      docRef.current = withEnv;
      markClean(withEnv);
      clearHistory();
      apiRef.current?.setDoc(withEnv);
      toast({ title: 'Template loaded', description: `“${withEnv.name}” ready to edit and play-test.` });
    }
    else if (type === 'undo') undo();
    else if (type === 'redo') redo();
    else if (type === 'play') requestPlayTest('preview');
    else if (type === 'play-live') requestPlayTest('live');
    else if (type === 'publish') setPublishOpen(true);
    else if (type === 'hide-ui') collapseAllMenus();
    else if (type === 'show-ui') expandMenus();
    else if (type === 'toggle-ui') toggleEditorUi();
    else if (type === 'help') {
      openEditorTab('help');
      setShowHelp(true);
    }
    else if (type === 'tips') setShowHelp((v) => !v);
    else if (type === 'shortcuts') {
      setShowSettings(false);
      setShowShortcuts(true);
    }
    else if (type === 'tutorial') {
      resetTutorialFlag();
      expandMenus();
      setTutorialOpen(true);
    }
    else if (type === 'graphics') {
      expandMenus();
      openSettings('graphics');
    }
    else if (type === 'engine-settings') {
      expandMenus();
      openSettings('graphics');
    }
    else if (type === 'tab-settings') openEditorTab('settings');
    else if (type === 'tab-world') openEditorTab('world');
    else if (type === 'tab-assets') openEditorTab('assets');
    else if (type === 'tab-layers') openEditorTab('layers');
    else if (type === 'tab-outliner') openEditorTab('outliner');
    else if (type === 'tab-prefabs') openEditorTab('prefabs');
    else if (type === 'tab-textures') openEditorTab('textures');
    else if (type.startsWith('tab-')) {
      const id = type.slice(4);
      if (isStudioPluginTab(id)) openStudioPluginTab(id);
      else openEditorTab(id);
    }
    else if (type === 'reset-camera') apiRef.current?.resetCamera();
    else if (type === 'camera-top') apiRef.current?.setCameraPreset('top');
    else if (type === 'camera-side') apiRef.current?.setCameraPreset('side');
    else if (type === 'camera-front') apiRef.current?.setCameraPreset('front');
    else if (type === 'focus-selected') apiRef.current?.focusSelected();
    else if (type === 'layout-check') {
      expandMenus();
      setLayoutOpen(true);
    }
    else if (type === 'layout-single') setViewLayout('single');
    else if (type === 'layout-split') setViewLayout('split');
    else if (type === 'layout-triple') setViewLayout('triple');
    else if (type === 'toggle-sidebar') {
      setUiCollapsed(false);
      setSidebarOpen((v) => !v);
      setRailOpen(true);
    }
    else if (type === 'toggle-tools') {
      setUiCollapsed(false);
      setToolsOpen((v) => !v);
    }
    else if (type === 'toggle-props') {
      setUiCollapsed(false);
      setPropsOpen((v) => !v);
    }
    else if (type === 'toggle-grid') {
      const liveEnv = ensureEnvironment(apiRef.current?.getDoc() ?? docRef.current);
      patchEnv({ gridVisible: liveEnv.gridVisible === false });
    }
    else if (type === 'toggle-collision-gizmos') {
      setShowAllCollisionGizmos((prev) => {
        const next = !prev;
        apiRef.current?.setShowAllCollisionGizmos(next);
        return next;
      });
    }
    else if (type === 'toggle-free-fly') {
      apiRef.current?.setFreeFly(!freeFlyRef.current);
    }
    else if (type === 'duplicate') apiRef.current?.duplicateSelected('x');
    else if (type === 'duplicate-z') apiRef.current?.duplicateSelected('z');
    else if (type === 'delete') apiRef.current?.deleteSelected();
    else if (type === 'group') groupSelection();
    else if (type === 'ungroup') ungroupSelection();
    else if (type === 'copy') copySelection();
    else if (type === 'cut') cutSelection();
    else if (type === 'paste') pasteClipboard();
    else if (type === 'select-all') selectAll();
    else if (type === 'snap-floor') {
      scheduleHistory();
      apiRef.current?.snapSelectedToFloor();
    }
    else if (type === 'search') setPaletteOpen(true);
    else if (type === 'select-none') {
      apiRef.current?.setSelectedId(null);
      setSelectedId(null);
      setSelectedIds([]);
    }
    else if (type.startsWith('perf-')) {
      const key = type.slice(5) as keyof EditorPerfMode;
      setEditorPerf((prev) => (key in prev ? { ...prev, [key]: !prev[key] } : prev));
    }
    else if (type === 'validate') {
      const issues = validateMapForPublish(workingDoc());
      const errors = issues.filter((i) => i.level === 'error').length;
      toast({
        title: errors ? `Map has ${errors} error${errors === 1 ? '' : 's'}` : 'Validation passed',
        description: formatValidationSummary(issues) || 'No issues.',
        variant: errors ? 'destructive' : undefined,
      });
    }
  };

  useEffect(() => {
    if (variant !== 'engine' || typeof window === 'undefined') return;
    const onCommand = (event: Event) => {
      const type = (event as CustomEvent<{ type?: string }>).detail?.type;
      if (!type) return;
      if ((playTestRef.current || playTestLiveRef.current) && type !== 'save') return;
      handleEngineCommandRef.current(type);
    };
    window.addEventListener('kilrun-engine-command', onCommand);
    return () => window.removeEventListener('kilrun-engine-command', onCommand);
  }, [variant]);

  const editorShell = (
    <TooltipProvider delayDuration={350}>
    <MenuSfxRoot
      music={playTest || playTestLive ? 'none' : 'menu'}
      className={
        variant === 'engine'
          ? 'absolute inset-0 bg-[#0d121a] text-white flex flex-col'
          : 'fixed inset-0 z-[9999] bg-[#0d121a] text-white flex flex-col'
      }
    >
      {isTouch && (
        <>
          {/* Joystick layer stays under chrome (z-[120]+) so Tools / Levels stay clickable */}
          <div
            ref={touchLayerRef}
            className="fixed inset-0 z-[40] touch-none"
            style={{ pointerEvents: freeFly ? 'auto' : 'none' }}
          />
          <div className="fixed inset-0 z-[41] pointer-events-none">
            <JoystickOverlay joystickRef={joystickRef} enabled={freeFly} />
          </div>
          <div
            className={`fixed z-[120] flex flex-col gap-2 pointer-events-auto ${
              uiCollapsed ? 'bottom-6 right-3' : 'bottom-20 right-3'
            } ${isMobile && sidebarOpen && !uiCollapsed ? 'hidden' : ''}`}
          >
            <button
              type="button"
              className="w-14 h-14 rounded-full border-2 border-sky-400/70 bg-sky-500/35 text-white font-black text-[10px] uppercase tracking-wider active:scale-95"
              onTouchStart={(e) => {
                e.preventDefault();
                e.stopPropagation();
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
            <button
              type="button"
              className={`w-14 h-14 rounded-full border-2 text-white font-black text-[10px] uppercase tracking-wider active:scale-95 ${
                freeFly
                  ? 'border-amber-400/80 bg-amber-500/40'
                  : 'border-emerald-400/70 bg-emerald-500/35'
              }`}
              onClick={() => apiRef.current?.setFreeFly(!freeFly)}
            >
              {freeFly ? 'Edit' : 'Fly'}
            </button>
          </div>
        </>
      )}

      {/* Restored when chrome is hidden — below the Engine bar, above the touch layer */}
      {uiCollapsed && (
        <div
          className={`fixed left-3 z-[150] flex flex-col gap-2 pointer-events-auto ${
            variant === 'engine' ? 'top-14' : 'top-3'
          }`}
        >
          <button
            type="button"
            onClick={expandMenus}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-400/70 bg-cyan-500/40 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95"
            title={shortcutTitle('toggle-ui', 'Show editor UI')}
          >
            <Menu className="w-4 h-4" />
            Show UI
          </button>
          <button
            type="button"
            onClick={() => handleManualSave()}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 ${
              dirty
                ? 'border-amber-400/70 bg-amber-500/45'
                : 'border-white/25 bg-black/70'
            }`}
            title={dirty ? 'Unsaved changes — tap to save' : 'Saved'}
          >
            <Save className="w-4 h-4" />
            {dirty ? 'Save •' : 'Save'}
          </button>
          {isLiveHere && (
            <span
              className="flex items-center gap-1.5 rounded-xl border border-red-400/60 bg-red-500/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-red-200 shadow-lg"
              title="This document is the cloud Active/MAIN map live matches load."
            >
              <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
              Live map
            </span>
          )}
          <button
            type="button"
            onClick={() => setBuilderOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/35 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95"
            title="Add a room, stairs, platform run or Horde arena in one click"
          >
            <Blocks className="w-4 h-4" />
            Build
          </button>
          {(isMobile || isTouch) && (
            <>
              <button
                type="button"
                onClick={() => armPlaceSpawn('start')}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
              >
                <Flag className="w-4 h-4" />
                Start
              </button>
              {gameMode === 'deathrun' && (
                <button
                  type="button"
                  onClick={() => armPlaceSpawn('finish')}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
                >
                  <FlagTriangleRight className="w-4 h-4" />
                  Finish
                </button>
              )}
              {(gameMode === 'competitive' || gameMode === 'battleroyale') && (
                <>
                  <button
                    type="button"
                    onClick={() => armPlaceSpawn('spawn_team_a')}
                    className="flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-sky-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
                  >
                    <Flag className="w-4 h-4" />
                    Team A
                  </button>
                  <button
                    type="button"
                    onClick={() => armPlaceSpawn('spawn_team_b')}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-400/60 bg-rose-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
                  >
                    <Flag className="w-4 h-4" />
                    Team B
                  </button>
                  {gameMode === 'battleroyale' && (
                    <button
                      type="button"
                      onClick={() => armPlaceSpawn('spawn_team_c')}
                      className="flex items-center gap-1.5 rounded-xl border border-emerald-400/60 bg-emerald-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
                    >
                      <Flag className="w-4 h-4" />
                      Team C
                    </button>
                  )}
                </>
              )}
              {gameMode === 'horde' && (
                <button
                  type="button"
                  onClick={() => armPlaceSpawn('spawn_monster')}
                  className="flex items-center gap-1.5 rounded-xl border border-violet-400/60 bg-violet-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
                >
                  <Flag className="w-4 h-4" />
                  Monster
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  openPlayerStudio();
                }}
                className="flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-sky-500/35 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11"
              >
                <PersonStanding className="w-4 h-4" />
                Avatar
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={() => {
                    setUiCollapsed(false);
                    setPropsOpen(true);
                    setToolsOpen(false);
                    setSidebarOpen(false);
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-white/30 bg-black/75 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95 min-h-11 backdrop-blur"
                >
                  Props
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Mobile quick access while chrome is visible */}
      {!uiCollapsed && isMobile && !sidebarOpen && !(selected && !anyStudioOpen && (propsOpen || inspectorOpen)) && (
        <div className="fixed top-14 left-3 z-[140] flex flex-col gap-2 pointer-events-auto max-h-[50dvh] overflow-y-auto">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
                setRailOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-black/75 px-3 py-2.5 min-h-11 text-xs font-bold uppercase tracking-wide text-white/90 shadow-lg active:scale-95 backdrop-blur"
              title="Open library drawer"
            >
              <ChevronRight className="w-4 h-4" />
              Library
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              armPlaceSpawn('start');
              collapseAllMenus();
            }}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-400/50 bg-black/75 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-emerald-100 shadow-lg active:scale-95 min-h-11"
          >
            <Flag className="w-4 h-4" />
            Start
          </button>
          {gameMode === 'deathrun' && (
            <button
              type="button"
              onClick={() => {
                armPlaceSpawn('finish');
                collapseAllMenus();
              }}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-black/75 px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-amber-100 shadow-lg active:scale-95 min-h-11"
            >
              <FlagTriangleRight className="w-4 h-4" />
              Finish
            </button>
          )}
        </div>
      )}

      {/* Desktop: reopen library when collapsed (offset past the icon rail when it's showing) */}
      {!uiCollapsed && !isMobile && !sidebarOpen && (
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className={`fixed z-[140] flex h-12 w-7 items-center justify-center rounded-r-lg border border-l-0 border-white/20 bg-[#121a24] text-white/80 shadow-lg hover:bg-cyan-500/20 hover:text-cyan-200 ${
            // The Engine desktop app stacks a native title bar + menu bar +
            // the map name/mode toolbar row above the viewport — three rows
            // the plain website header doesn't have. A flat `top-16` (same
            // offset either way) landed this chevron overlapping that
            // toolbar row in the Engine app instead of sitting below it.
            variant === 'engine' ? 'top-28' : 'top-16'
          } ${railOpen ? 'left-10' : 'left-0'}`}
          title="Expand model library"
          aria-label="Expand model library"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      {/* Always-available camera home — find your edit view if you get lost */}
      {!playTest && (
        <button
          type="button"
          onClick={() => apiRef.current?.resetCamera()}
          className="fixed top-1/2 right-2 z-[130] -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/40 bg-black/70 text-emerald-200 shadow-lg hover:bg-emerald-500/25 active:scale-95"
          title="Reset camera to edit home (Start / spawn) — always available, even with toolbars hidden"
          aria-label="Reset camera to edit home (Start / spawn)"
        >
          <Home className="w-4 h-4" />
        </button>
      )}

      {/* Top bar */}
      {!uiCollapsed && (
        <MapEditorTopBar
          variant={variant}
          modeInfo={modeInfo}
          mapName={doc.name}
          onMapName={(name) => {
            const live = apiRef.current?.getDoc() ?? docRef.current;
            const next = { ...live, name };
            apiRef.current?.setMapName(name);
            docRef.current = next;
            setDoc(next);
            setDirty(true);
          }}
          mapId={mapId}
          maps={maps}
          gameMode={gameMode}
          onSwitchMap={async (id) => {
            const loaded = loadMapDetailed(id);
            if (!loaded.ok) {
              toast({
                title: 'Map is corrupted',
                description: `${loaded.error}. The original text was kept so you can recover it from local storage (key ends in .corrupt).`,
                variant: 'destructive',
              });
              return;
            }
            if (!(await confirmLeaveStudio())) return;
            if (isDirty()) {
              const ok = await confirmDialog(
                'You have unsaved changes on this map.\n\nConfirm discards them and switches maps.'
              );
              if (!ok) return;
            }
            const cleaned = stripLegacyBakedStairPads(loaded.doc);
            const withEnv = { ...cleaned, environment: ensureEnvironment(cleaned) };
            dropStudioPanels();
            setMapId(id);
            setDoc(withEnv);
            docRef.current = withEnv;
            markClean(withEnv);
            clearHistory();
            apiRef.current?.setDoc(withEnv);
            setActivePlayId(getActivePlayMapIdForMode(getMapGameMode(withEnv)));
            if (cleaned.entities.length !== loaded.doc.entities.length) {
              toast({
                title: 'Removed old baked stair pads',
                description: 'Stairs now collide automatically — no Bake button needed.',
              });
            }
          }}
          onPlayTest={() => requestPlayTest('preview')}
          onLiveTest={() => requestPlayTest('live')}
          isLiveHere={isLiveHere}
          cloudSyncFailed={cloudSyncFailed}
          cloudActive={Boolean(cloudActive)}
          liveMismatch={cloudActive ? liveCloudMismatchMessage(doc.name, cloudActive) : ''}
          onPublish={() => setPublishOpen(true)}
          dirty={dirty}
          bakingAllMesh={bakingAllMesh}
          onFixCollision={() => void bakeAllSolidMeshCollision({ force: true })}
          isMobile={isMobile}
          freeFly={freeFly}
          onToggleFreeFly={() => apiRef.current?.setFreeFly(!freeFly)}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          onToggleHelp={() => setShowHelp((v) => !v)}
          onHideUi={toggleEditorUi}
          onSave={() => handleManualSave()}
          onExport={doExport}
          onImportClick={() => fileRef.current?.click()}
          fileRef={fileRef}
          onImportFile={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              if (!(await confirmLeaveStudio())) {
                e.target.value = '';
                return;
              }
              if (isDirty()) {
                const ok = await confirmDialog(
                  'Import replaces the current map in the editor.\n\nSave first if you need this map.'
                );
                if (!ok) {
                  e.target.value = '';
                  return;
                }
              }
              const parsed = importJson(await f.text());
              const cleaned = stripLegacyBakedStairPads(parsed);
              const withEnv = {
                ...cleaned,
                name: uniqueMapName(cleaned.name),
                environment: ensureEnvironment(cleaned),
              };
              const id = generateId('map');
              saveMap(id, withEnv);
              dropStudioPanels();
              setMapListTick((t) => t + 1);
              apiRef.current?.setSelectedId(null);
              setMapId(id);
              setDoc(withEnv);
              docRef.current = withEnv;
              markClean(withEnv);
              clearHistory();
              apiRef.current?.setDoc(withEnv);
              toast({
                title: 'Map imported',
                description: `“${withEnv.name}” ready to edit.`,
              });
            } catch (err) {
              console.error(err);
              toast({
                title: 'Import failed',
                description: err instanceof Error ? err.message : 'Invalid map JSON',
                variant: 'destructive',
              });
            }
            e.target.value = '';
          }}
          onClose={requestClose}
        />
      )}

      {!uiCollapsed && cloudActive && !isCloudLive && (
        <div className={`shrink-0 flex items-center gap-2 px-3 py-1.5 bg-amber-950/90 border-b border-amber-500/35 text-[11px] text-amber-100 relative ${
          variant === 'engine' ? 'z-10' : 'z-[55]'
        }`}>
          <span className="min-w-0 truncate">
            {liveCloudMismatchMessage(doc.name, cloudActive)}
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 h-7 border border-amber-400/50 text-amber-50"
            onClick={publishToMatch}
          >
            Set as MAIN
          </Button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 relative">
        {!uiCollapsed && isMobile && sidebarOpen && (
          <button
            type="button"
            aria-label="Close library"
            className="absolute inset-0 z-[65] bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {!uiCollapsed && railOpen && (
        <div
          className={`border-r border-white/10 bg-[#0f1620] flex flex-col items-center py-2 gap-1 z-[70] overflow-y-auto overflow-x-hidden ${
            isMobile
              ? 'absolute left-0 top-0 bottom-0 w-10 shadow-xl'
              : 'w-10 relative'
          }`}
        >
          {railPlugins.map((plugin) => {
            const Icon = plugin.icon;
            return (
              <button
                key={plugin.id}
                type="button"
                title={plugin.label}
                className={`w-8 h-8 rounded flex items-center justify-center ${
                  tab === plugin.id ? 'bg-cyan-500/20 text-cyan-300' : 'text-white/50 hover:text-white'
                }`}
                onClick={() => {
                  if (plugin.onActivate) {
                    plugin.onActivate(brains);
                    return;
                  }
                  if (plugin.studio) {
                    // Second click on an open studio closes it.
                    if (tab === plugin.id) closeStudioPanels();
                    else openStudioTab(plugin.id, plugin.studio);
                    return;
                  }
                  selectLibraryTab(plugin.id);
                }}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
          <button
            type="button"
            title="Hide tool icons"
            className="mt-auto w-8 h-8 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10"
            onClick={() => {
              closeStudioPanels();
              setSidebarOpen(false);
              setRailOpen(false);
            }}
            aria-label="Hide tool icon rail"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
        )}

        {/* Reopen the icon rail once fully hidden */}
        {!uiCollapsed && !isMobile && !railOpen && (
          <button
            type="button"
            onClick={() => setRailOpen(true)}
            className="absolute top-1/2 left-0 z-[140] flex h-12 w-6 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-white/20 bg-[#121a24] text-white/80 shadow-lg hover:bg-cyan-500/20 hover:text-cyan-200"
            title="Show tool icons"
            aria-label="Show tool icon rail"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        {!uiCollapsed && sidebarOpen && (
        <div
          style={
            isMobile
              ? undefined
              : {
                  width: Math.max(
                    220,
                    Math.min(
                      // Studios need more room than the model list; the saved width still wins when wider.
                      Math.max(panelWidth, getSidebarPlugin(tab)?.minWidth ?? 0),
                      Math.round((typeof window !== 'undefined' ? window.innerWidth : 1280) * 0.7)
                    )
                  ),
                }
          }
          className={`border-r border-white/10 bg-[#121a24] flex flex-col min-h-0 z-[70] relative ${
            isMobile
              ? `absolute left-10 top-0 bottom-0 shadow-2xl ${
                  isStudioSidebarTab(tab)
                    ? 'w-[min(22rem,calc(100vw-2.5rem))]'
                    : 'w-[min(18rem,calc(100vw-2.5rem))]'
                }`
              : `relative ${panelResizing ? 'select-none' : ''}`
          }`}
        >
          {MAP1_STUDIOS.includes(tab) && mapId !== getActivePlayMapIdForMode('deathrun') && (
            <p role="note" className="shrink-0 border-b border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px] leading-snug text-amber-200">
              Matches take camera, character, weapons, combat and HUD from your MAIN Deathrun map. Change them there: edits here do not change play on this map.
            </p>
          )}

          {/* Edge arrow to collapse the model / library panel */}
          <button
            type="button"
            onClick={() => {
              closeStudioPanels();
              setSidebarOpen(false);
            }}
            className="absolute -right-3 top-1/2 z-[80] flex h-14 w-6 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-white/25 bg-[#1a2433] text-white/85 shadow-md hover:bg-cyan-500/25 hover:text-cyan-100 active:scale-95"
            title="Collapse model panel"
            aria-label="Collapse model panel"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Drag handle to resize the panel width (desktop only) */}
          {!isMobile && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize panel"
              title="Drag to resize"
              onMouseDown={(e) => {
                e.preventDefault();
                panelResizeRef.current = { startX: e.clientX, startWidth: panelWidth };
                setPanelResizing(true);
                const onMove = (ev: MouseEvent) => {
                  if (!panelResizeRef.current) return;
                  const delta = ev.clientX - panelResizeRef.current.startX;
                  const next = Math.max(
                    220,
                    Math.min(panelResizeRef.current.startWidth + delta, Math.round(window.innerWidth * 0.7))
                  );
                  setPanelWidth(next);
                };
                const onUp = () => {
                  panelResizeRef.current = null;
                  setPanelResizing(false);
                  window.removeEventListener('mousemove', onMove);
                  window.removeEventListener('mouseup', onUp);
                  setPanelWidth((w) => {
                    window.localStorage.setItem('kilrun.editorPanelWidth', String(w));
                    return w;
                  });
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
              }}
              className="absolute top-0 right-0 bottom-0 w-1.5 -mr-0.5 cursor-col-resize z-[75] hover:bg-cyan-400/40 active:bg-cyan-400/60"
            />
          )}

          {sidebarPlugin?.render(brains)}

        </div>
        )}

        {/* Viewport + optional Player Model studio */}
        <div className="flex-1 relative min-w-0 flex">
          <div className="flex-1 relative min-w-0">
          <div ref={hostRef} className="absolute inset-0" />

          {freeFly && !uiCollapsed && (
            <div className="absolute top-3 max-md:left-[7.5rem] max-md:right-3 max-md:rounded-2xl md:left-1/2 md:-translate-x-1/2 bg-amber-600/90 text-white text-xs font-bold px-3 py-1.5 rounded-full tracking-wide pointer-events-none text-center md:max-w-[90vw] z-[40]">
              {isTouch
                ? 'FREE FLY · Left look · Right move · Fly toward look · Edit to place'
                : 'FREE FLY · WASD toward look · Mouse · Space/C · Ctrl exit · placement off'}
            </div>
          )}

          {pendingPlaceKind && !freeFly && !uiCollapsed && (
            <div className="absolute top-3 max-md:left-[7.5rem] max-md:right-3 max-md:rounded-2xl md:left-1/2 md:-translate-x-1/2 z-[45] flex items-center gap-2 rounded-full border border-emerald-400/50 bg-emerald-600/90 px-3 py-1.5 text-xs font-bold text-white shadow-lg">
              <span>
                Placing {entityKindLabel(pendingPlaceKind)} — click once
                <span className="font-normal opacity-80"> · Shift+click for more · Esc / Select to cancel</span>
              </span>
              <button
                type="button"
                className="rounded-md bg-black/30 px-2 py-0.5 text-[10px] uppercase tracking-wide hover:bg-black/50"
                onClick={() => {
                  apiRef.current?.clearPendingPlace();
                  setPendingPlaceKind(null);
                  setEditTool('select');
                }}
              >
                Cancel
              </button>
            </div>
          )}

          {showHelp && !freeFly && !uiCollapsed && !pendingPlaceKind && (
            <div
              className={`absolute max-w-xs bg-black/75 border border-white/15 rounded-xl p-3 text-[11px] text-white/70 space-y-1 pointer-events-none z-[40] ${
                isMobile ? 'top-3 left-[7.5rem] right-3 max-w-none' : 'top-3 left-3'
              }`}
            >
              <p className="text-cyan-300 font-bold tracking-wide">QUICK TIPS</p>
              {isTouch || isMobile ? (
                <>
                  <p>· Tap <b className="text-white">Hide UI</b> for a clear place canvas</p>
                  <p>· <b className="text-white">Select</b> (arrow) picks objects · <b className="text-white">Brush</b> paints</p>
                  <p>· <b className="text-white">Level</b> strip: paint Floor (0) then Props (1); eye hides a level</p>
                  <p>· <b className="text-white">Library</b> picks a model then arm Brush · tap ground</p>
                  <p>· <b className="text-white">Fly</b> for joysticks · <b className="text-white">Edit</b> to place</p>
                  <p>· Set <b className="text-white">MAIN map</b> so Deathrun loads it</p>
                </>
              ) : (
                <>
                  <p>· <b className="text-white">Select (V)</b> picks · cancels spawn placement</p>
                  <p>· Flag / spawn tools: click once to place · Shift keeps placing</p>
                  <p>· <b className="text-white">Player Model</b> (left nav) = platform avatar (not map spawn)</p>
                  <p>· <b className="text-white">Hammer (H)</b> solids: Material + size in Properties</p>
                  <p>· <b className="text-white">Textures</b> tab: drag atlas region · paint brush</p>
                  <p>· Paint tool: <b className="text-white">right-click</b> a solid to copy its texture, <b className="text-white">left-click</b> another to paste it aligned exactly the same</p>
                  <p>· <b className="text-white">Ctrl</b> free fly · <b className="text-white">G</b> snap · <b className="text-white">W/E/R</b> gizmo · <b className="text-white">Shift</b> exact grid</p>
                  <p>· Set as <b className="text-white">MAIN map</b> for Deathrun Play</p>
                </>
              )}
            </div>
          )}

          {measureMode && !uiCollapsed && (
            <div className="absolute top-3 max-md:left-[7.5rem] max-md:right-3 max-md:rounded-2xl md:left-1/2 md:-translate-x-1/2 bg-cyan-700/90 text-white text-xs font-bold px-3 py-1.5 rounded-full tracking-wide pointer-events-none text-center">
              MEASURE · click two ground points
              {measureDist != null ? ` · ${measureDist.toFixed(2)} u` : ''}
            </div>
          )}

          <EditorTutorial
            open={tutorialOpen}
            onClose={() => setTutorialOpen(false)}
            onStep={onTutorialStep}
          />
          <KeyboardShortcutsOverlay open={showShortcuts} onClose={() => setShowShortcuts(false)} />
          {publishOpen && (
            <PublishDialog
              mapName={doc.name}
              modeTitle={modeInfo.shortTitle}
              issues={validateMapForPublish(workingDoc())}
              onFix={applyPublishFix}
              onPublish={() => void publishToMatch()}
              onClose={() => setPublishOpen(false)}
            />
          )}
          {layoutOpen && !uiCollapsed && (
            <MapLayoutPanel
              key={mapId}
              readDoc={() => apiRef.current?.getDoc() ?? docRef.current}
              selectedIds={selectedIds}
              onShow={(ids) => {
                setEditTool('select');
                selectIds(ids);
                apiRef.current?.focusSelected();
              }}
              onAreas={(areas) => mutateLiveDoc((d) => ({ ...d, areas }))}
              onClose={() => setLayoutOpen(false)}
            />
          )}
          {builderOpen && (
            <StructureBuilderDialog onBuild={addStructure} onClose={() => setBuilderOpen(false)} />
          )}
          {paletteOpen && (
            <CommandPalette items={paletteItems()} onClose={() => setPaletteOpen(false)} />
          )}
          <EditorSettingsDialog
            open={showSettings}
            initialTab={settingsTab}
            prefs={editorPrefs}
            matchSettings={matchSettings}
            onPrefsChange={updateEditorPrefs}
            onMatchSettingsChange={updateMatchSettings}
            onClose={() => setShowSettings(false)}
          />

          {!uiCollapsed && !(isMobile && sidebarOpen) && (
          <div className="absolute max-md:bottom-[7.25rem] md:bottom-28 left-3 text-[10px] text-white/45 bg-black/50 px-2 py-1 rounded pointer-events-none z-[40] max-w-[calc(100vw-6rem)] md:max-w-[55vw] truncate">
            {doc.entities.length} entities · grid {doc.gridSize}
            {gridSnap ? ' · snap' : ''}
            {snapY ? 'Y' : ''}
            {activeLayer
              ? ` · L${sortedLayers.findIndex((l) => l.id === activeLayer.id)}:${activeLayer.name}`
              : ''}
            {editTool === 'paint'
              ? ' · texture paint'
              : editTool === 'hammer'
                ? ' · Hammer++ solid'
              : editTool === 'bucket' && brush && brush !== HAMMER_SOLID_MODEL
              ? ` · bucket: ${brush}`
              : editTool === 'brush' && brush && brush !== HAMMER_SOLID_MODEL
                ? ` · brush: ${brush}`
                : editTool === 'brush' || editTool === 'bucket'
                  ? ' · pick a model'
                  : ' · select'}
            {selectedIds.length > 1
              ? ` · multi: ${selectedIds.length}`
              : selected
                ? ` · sel: ${selected.name}`
                : ''}
            {selected && entityExportsAsPlatform(selected) ? ' · green pad = solid' : ''}
          </div>
          )}

          {/* Quick level strip — switch / hide build levels without opening the sidebar */}
          {!uiCollapsed && sortedLayers.length > 0 && !(isMobile && sidebarOpen) && (
            <div
              className={`absolute z-[85] flex items-center gap-1 max-md:left-3 max-md:max-w-[calc(100vw-6rem)] md:left-1/2 md:top-3 md:max-w-[min(60%,40rem)] md:-translate-x-1/2 overflow-x-auto rounded-xl border border-white/15 bg-black/75 px-1.5 py-1 backdrop-blur ${
                toolsOpen ? 'max-md:bottom-[4.25rem]' : 'max-md:bottom-14'
              }`}
            >
              <span className="text-[9px] font-bold uppercase tracking-wide text-white/40 px-1 shrink-0">
                Level
              </span>
              {sortedLayers.map((layer, index) => {
                const isActive = activeLayerId === layer.id;
                return (
                  <div
                    key={layer.id}
                    className={`flex items-center rounded-lg border shrink-0 ${
                      isActive
                        ? 'border-cyan-400/60 bg-cyan-500/25'
                        : layer.visible
                          ? 'border-white/10 bg-white/5'
                          : 'border-white/5 bg-black/40 opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveLayerId(layer.id);
                        selectLibraryTab('layers');
                      }}
                      className="px-2 py-1 text-[10px] font-bold text-white/85"
                      title={`Build on ${layer.name} (level ${index})`}
                    >
                      {index}
                      <span className="ml-1 font-medium text-white/50 hidden sm:inline">
                        {layer.name}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayerFlag(layer.id, { visible: !layer.visible })}
                      className="w-7 h-7 flex items-center justify-center border-l border-white/10 text-white/50 hover:text-white/90"
                      title={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                    >
                      {layer.visible ? (
                        <Eye className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <EyeOff className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={addBuildLevel}
                className="w-7 h-7 shrink-0 rounded-lg border border-white/10 flex items-center justify-center text-white/50 hover:bg-white/10"
                title="Add build level"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!uiCollapsed && !(isMobile && sidebarOpen) && (
          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            className="absolute bottom-3 left-3 z-[90] flex items-center gap-1 rounded-xl border border-white/20 bg-black/75 px-2.5 py-2 text-[10px] font-bold uppercase tracking-wide text-white/90 backdrop-blur active:scale-95"
            title={toolsOpen ? 'Hide tool bar' : 'Show tool bar'}
          >
            {toolsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            Tools
          </button>
          )}

          {!uiCollapsed && toolsOpen && !(isMobile && sidebarOpen) && (
          <MapEditorToolstrip
            editTool={editTool}
            setEditTool={setEditTool}
            pendingPlaceKind={pendingPlaceKind}
            setPendingPlaceKind={setPendingPlaceKind}
            extensionToolId={extensionToolId}
            setExtensionToolId={setExtensionToolId}
            apiRef={apiRef}
            brush={brush}
            setBrush={setBrush}
            selected={selected}
            selectedIds={selectedIds}
            freeFly={freeFly}
            mode={mode}
            setMode={setMode}
            hammerShape={hammerShape}
            setHammerShape={setHammerShape}
            selectLibraryTab={selectLibraryTab}
            viewLayout={viewLayout}
            setViewLayout={setViewLayout}
            rotateMenuBtnRef={rotateMenuBtnRef}
            rotateMenuOpen={rotateMenuOpen}
            setRotateMenuOpen={setRotateMenuOpen}
            rotateMenuAnchorRect={rotateMenuAnchorRect}
            setRotateMenuAnchorRect={setRotateMenuAnchorRect}
            toast={toast}
            gridSnap={gridSnap}
            setGridSnap={setGridSnap}
            snapY={snapY}
            setSnapY={setSnapY}
            snapMagnetBtnRef={snapMagnetBtnRef}
            snapFaceMenuOpen={snapFaceMenuOpen}
            setSnapFaceMenuOpen={setSnapFaceMenuOpen}
            snapFaceAnchorRect={snapFaceAnchorRect}
            applyMagnetSnap={applyMagnetSnap}
            measureMode={measureMode}
            setMeasureMode={setMeasureMode}
            showAllCollisionGizmos={showAllCollisionGizmos}
            setShowAllCollisionGizmos={setShowAllCollisionGizmos}
            doc={doc}
            setDoc={setDoc}
            docRef={docRef}
            setDirty={setDirty}
            scheduleHistory={scheduleHistory}
            bakingAllMesh={bakingAllMesh}
            bakeMismatchedSolidCollision={bakeMismatchedSolidCollision}
            snapTarget={snapTarget}
            setSnapTarget={setSnapTarget}
            pivotMode={pivotMode}
            setPivotMode={setPivotMode}
            transformSpace={transformSpace}
            setTransformSpace={setTransformSpace}
            gameMode={gameMode}
            armPlaceSpawn={armPlaceSpawn}
            openBuilder={() => setBuilderOpen(true)}
            openLayout={() => setLayoutOpen((v) => !v)}
            armPlaceEntity={armPlaceEntity}
            allAnimStopped={allAnimStopped}
            setAllAnimStopped={setAllAnimStopped}
            setStoppedAnimIds={setStoppedAnimIds}
          />
          )}

          {!uiCollapsed && selected && !propsOpen && !anyStudioOpen && (
            <button
              type="button"
              onClick={() => setPropsOpen(true)}
              className="absolute top-3 right-3 z-[80] flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/30 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-lg active:scale-95"
            >
              Props
            </button>
          )}

          {!uiCollapsed &&
            selected &&
            !anyStudioOpen &&
            // Placing selects every new piece; effect panels would cover the map while painting.
            // Every click-to-place or click-to-paint tool; they are for the select tool.
            editTool === 'select' &&
            getInspectorPlugins().some((p) => !p.showWhen || p.showWhen(selected)) &&
            (!inspectorOpen ? (
              <button
                type="button"
                className={`absolute top-3 z-[80] rounded-lg border border-white/15 bg-black/80 px-3 py-1.5 text-[10px] uppercase tracking-widest text-white/70 hover:bg-white/10 ${
                  isMobile ? 'left-3' : propsOpen ? 'right-[19.5rem]' : 'right-3'
                }`}
                title="Solid FX and reaction materials for this object"
                onClick={() => setInspectorOpen(true)}
              >
                Effects
              </button>
            ) : (
            <div
              className={`absolute z-[80] bg-black/80 border border-white/15 rounded-xl p-3 backdrop-blur space-y-2 text-sm overflow-y-auto ${
                isMobile
                  ? 'left-3 right-3 top-3 max-h-[36vh] w-auto overscroll-contain'
                  : `top-3 w-72 max-h-[calc(100%-6rem)] ${propsOpen ? 'right-[19.5rem]' : 'right-3'}`
              }`}
            >
              {getInspectorPlugins()
                .filter((p) => !p.showWhen || p.showWhen(selected))
                .map((plugin) => {
                  const Icon = plugin.icon;
                  return (
                    <div key={plugin.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 text-[10px] tracking-widest text-white/50 uppercase">
                          <Icon className="h-3.5 w-3.5 text-cyan-300" />
                          {plugin.label}
                        </p>
                        <button
                          type="button"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-white/70 hover:bg-white/10"
                          title={`Close ${plugin.label}`}
                          onClick={() => setInspectorOpen(false)}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {plugin.render(brains)}
                    </div>
                  );
                })}
            </div>
          ))}

          {!uiCollapsed && selected && propsOpen && !anyStudioOpen && (
            <div
              className={`absolute z-[80] bg-black/80 border border-white/15 rounded-xl p-3 backdrop-blur space-y-2 text-sm overflow-y-auto ${
                isMobile
                  ? 'left-3 right-3 bottom-[max(4.5rem,calc(env(safe-area-inset-bottom)+3.5rem))] top-auto max-h-[42vh] w-auto overscroll-contain'
                  : 'top-3 right-3 w-72 max-h-[calc(100%-6rem)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <EditorTip content="Inspector for the selected object — transform, color, glow, solid, wiring.">
                  <p className="text-[10px] tracking-widest text-white/50 uppercase cursor-help">Properties</p>
                </EditorTip>
                <button
                  type="button"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white/70 hover:bg-white/10"
                  title="Collapse properties"
                  onClick={() => setPropsOpen(false)}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <label className="block text-xs text-white/60">
                Name
                <input
                  className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                  value={selected.name}
                  onChange={(e) => patchSelected({ name: e.target.value })}
                />
              </label>
              <label className="block text-xs text-white/60">
                Plugin script
                <input
                  className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1 font-mono text-[11px]"
                  placeholder="kilrun-example.pulse"
                  value={selected.pluginScript ?? ''}
                  onChange={(e) =>
                    patchSelected({ pluginScript: e.target.value.trim() || undefined })
                  }
                />
              </label>

              {getEntityWarnings(selected, doc.entities).map((msg, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100 leading-snug"
                >
                  ⚠ {msg}
                </div>
              ))}

              <div className="rounded-lg border border-white/10 bg-black/30 p-2 space-y-2">
                <EditorTip
                  content="Show, lock, or group the current selection. Multi-select with Shift+click."
                  shortcut={shortcutKeys('group')}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wide text-white/50 cursor-help">
                    Selection
                    {selectionMeta.count > 1 ? ` · ${selectionMeta.count}` : ''}
                    {selectionMeta.anyGrouped ? ' · grouped' : ''}
                  </p>
                </EditorTip>
                {selectionMeta.count > 1 && (
                  <p className="text-[10px] text-white/45 leading-snug">
                    Move / rotate / scale the gizmo to transform the whole selection as one.
                    Duplicate (Ctrl+D) keeps a new group.
                  </p>
                )}
                {modifySelection.length > 1 && (
                  <BatchTransformFields entities={modifySelection} onApply={applyBatchTransform} />
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => patchSelection({ visible: !selectionMeta.allVisible })}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${
                      selectionMeta.allVisible
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                        : 'border-white/15 bg-white/5 text-white/55'
                    }`}
                    title="Show / hide in viewport"
                  >
                    {selectionMeta.allVisible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5" />
                    )}
                    Visible
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextLocked = !selectionMeta.allLocked;
                      patchSelection({ locked: nextLocked });
                      toast({
                        title: nextLocked ? 'Locked' : 'Unlocked',
                        description: nextLocked
                          ? 'Cannot move, scale, rotate, or delete until unlocked.'
                          : 'Transforms enabled again.',
                      });
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${
                      selectionMeta.allLocked
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-100'
                        : 'border-white/15 bg-white/5 text-white/55'
                    }`}
                    title="Lock — no move / rotate / scale / delete"
                  >
                    {selectionMeta.allLocked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    {selectionMeta.allLocked ? 'Locked' : 'Lock'}
                  </button>
                  <button
                    type="button"
                    onClick={groupSelection}
                    disabled={selectionMeta.count < 2}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1.5 text-xs text-sky-100 disabled:opacity-35"
                    title="Group selected objects (selecting one picks all)"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Group
                  </button>
                  <button
                    type="button"
                    onClick={ungroupSelection}
                    disabled={!selectionMeta.anyGrouped}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-xs text-white/70 disabled:opacity-35"
                    title="Ungroup selection"
                  >
                    <Unlink2 className="w-3.5 h-3.5" />
                    Ungroup
                  </button>
                  <button
                    type="button"
                    onClick={runCsgSubtract}
                    disabled={csgBusy || selectedIds.length !== 2}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-xs text-rose-100 disabled:opacity-35"
                    title="Cut the 2nd (shift-clicked) object out of the 1st"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    Subtract
                  </button>
                  <button
                    type="button"
                    onClick={runCsgUnion}
                    disabled={csgBusy || selectedIds.length < 2}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2 py-1.5 text-xs text-violet-100 disabled:opacity-35"
                    title="Merge selected objects into one solid piece"
                  >
                    <Combine className="w-3.5 h-3.5" />
                    Union
                  </button>
                  <button
                    type="button"
                    onClick={runCsgIntersect}
                    disabled={csgBusy || selectedIds.length !== 2}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-1.5 text-xs text-sky-100 disabled:opacity-35"
                    title="Keep only the overlapping volume of two solids"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Intersect
                  </button>
                </div>
                <p className="text-[10px] text-white/40 leading-snug">
                  Subtract / Union / Intersect: Hammer solids only (Box, Cylinder, Wedge, …). Select order
                  matters for Subtract — first stays, second (shift+click) is cut off.
                </p>
                {selected.csgSources && selected.csgSources.length > 0 && (
                  <button
                    type="button"
                    onClick={restoreCsgSources}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-100"
                    title="Replace this baked mesh with the original solids"
                  >
                    Restore original brushes ({selected.csgSources.length})
                  </button>
                )}
                <ModifyPanel
                  selection={modifySelection}
                  onAdd={addBulkEntities}
                  onUpdate={updateBulkEntities}
                />
                {(selected.locked || isEntityEditLocked(selected, doc.layers)) && (
                  <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 text-amber-300 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-amber-200">
                        {selected.locked ? 'Object is locked' : 'Layer is locked'}
                      </p>
                      <p className="text-[10px] text-white/55 mt-0.5">
                        {selected.locked
                          ? 'This object cannot be moved or edited.'
                          : 'The build layer containing this object is locked.'}
                      </p>
                      {selected.locked && (
                        <button
                          className="mt-1.5 flex items-center gap-1 rounded bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-400/30 transition-colors"
                          onClick={() => patchEntityById(selected.id, { locked: false })}
                        >
                          <Unlock className="w-3 h-3" />
                          Unlock object
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {selected.csgWarning && (
                  <div className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 flex items-start gap-2">
                    <Scissors className="w-3.5 h-3.5 text-amber-300 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-amber-200">Collision approximated</p>
                      <p className="text-[10px] text-white/55 mt-0.5">{selected.csgWarning}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Type label — never a confusing Kind dropdown for hammer / markers / player */}
              {isHammerSolidEntity(selected) ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-amber-200">
                    Hammer solid
                  </p>
                  <p className="text-[10px] text-white/55 leading-snug">
                    Solid brush — pick a shape, material, and size. Shape also sticks for the Hammer
                    tool until you change it.
                  </p>
                  <label className="block text-xs text-white/60">
                    Shape
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-white"
                      value={(selected.primitive as HammerPrimitive) || 'box'}
                      onChange={(e) => {
                        const shape = e.target.value as HammerPrimitive;
                        const size =
                          selected.collisionSize ?? defaultSizeForHammer(shape);
                        setHammerShape(shape);
                        patchSelected({
                          primitive: shape,
                          model: HAMMER_SOLID_MODEL,
                          collisionSize: size,
                          solid: true,
                          meshCollisionPads: hollowHammerCollisionPads(shape, size),
                        });
                      }}
                    >
                      {HAMMER_PRIMITIVES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-[10px] text-white/40">
                    {HAMMER_PRIMITIVES.find((p) => p.id === (selected.primitive || 'box'))?.hint}
                  </p>
                </div>
              ) : selected.kind === 'player' ? (
                <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-sky-200">
                    Player model (platform)
                  </p>
                  <p className="text-[10px] text-white/60 leading-snug">
                    How players look in this map — not a spawn point. Configure in Player Model.
                  </p>
                  <Button
                    size="sm"
                    className="w-full bg-sky-600 hover:bg-sky-500"
                    onClick={() => openPlayerStudio()}
                  >
                    <User className="w-3.5 h-3.5 mr-1" />
                    Open Player Model
                  </Button>
                </div>
              ) : isInvisibleMarkerKind(selected.kind) ||
                selected.kind === 'finish' ||
                selected.kind === 'jump_pad' ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1.5 space-y-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-200">
                    {entityKindLabel(selected.kind)}
                  </p>
                  {entityKindHint(selected.kind) && (
                    <p className="text-[10px] text-white/55 leading-snug">
                      {entityKindHint(selected.kind)}
                    </p>
                  )}
                </div>
              ) : (
                <label className="block text-xs text-white/60">
                  Kind
                  <select
                    className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                    value={selected.kind}
                    onChange={(e) =>
                      patchSelected({ kind: e.target.value as EditorEntity['kind'] })
                    }
                  >
                    {/* Include current kind + mode palette so props/hammer stay valid */}
                    {Array.from(
                      new Set<EditorEntity['kind']>([
                        selected.kind,
                        'prop',
                        ...kindOptions,
                      ])
                    ).map((k) => (
                      <option key={k} value={k}>
                        {entityKindLabel(k)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!isHammerSolidEntity(selected) &&
                selected.kind !== 'player' &&
                !isInvisibleMarkerKind(selected.kind) &&
                selected.kind !== 'finish' &&
                selected.kind !== 'jump_pad' &&
                entityKindHint(selected.kind) && (
                  <p className="text-[10px] leading-snug text-cyan-200/80 -mt-1">
                    {entityKindHint(selected.kind)}
                  </p>
                )}

              {entityShowsModelPicker(selected) && (
                <>
                  <label className="block text-xs text-white/60">
                    Model
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={selected.model ?? ''}
                      onChange={(e) =>
                        patchSelected({
                          model: e.target.value || undefined,
                          customModelUrl: undefined,
                        })
                      }
                    >
                      <option value="">— none —</option>
                      {PROTOTYPE_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                  <CharacterAssetPicker
                    valueUrl={
                      selected.customModelUrl?.startsWith('/game/skins/')
                        ? selected.customModelUrl
                        : null
                    }
                    onPick={(entry, modelUrl) =>
                      patchSelected({
                        model: undefined,
                        customModelUrl: modelUrl,
                        name: selected.name || entry.displayName,
                      })
                    }
                    label="Character pack"
                  />
                  <label className="block text-xs text-white/60">
                    Upload animated GLB
                    <input
                      type="file"
                      accept=".glb,.gltf,.fbx,model/gltf-binary"
                      className="mt-0.5 w-full text-[10px]"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        void (async () => {
                          try {
                            const url = await persistEditorModelFile(f);
                            patchSelected({
                              customModelUrl: url,
                              model: undefined,
                              name: selected.name || f.name.replace(/\.(glb|gltf|fbx)$/i, ''),
                            });
                            toast({ title: 'Model uploaded' });
                          } catch (err) {
                            toast({
                              title: 'Model upload failed',
                              description: err instanceof Error ? err.message : 'Link live game, then try again.',
                              variant: 'destructive',
                            });
                          }
                        })();
                      }}
                    />
                  </label>
                </>
              )}

              {entityShowsModelPicker(selected) &&
                selected.kind !== 'finish' &&
                selected.kind !== 'jump_pad' && (
                <AnimationPropsPanel
                  entity={selected}
                  allEntities={doc.entities}
                  onChange={patchSelected}
                  onPreview={(which) => apiRef.current?.previewAnim(which)}
                  onStop={() => {
                    apiRef.current?.stopEntityAnim(selected.id);
                    setStoppedAnimIds((prev) => new Set(prev).add(selected.id));
                  }}
                  onResume={() => {
                    apiRef.current?.resumeEntityAnim(selected.id);
                    setStoppedAnimIds((prev) => {
                      const next = new Set(prev);
                      next.delete(selected.id);
                      return next;
                    });
                  }}
                  isStopped={allAnimStopped || stoppedAnimIds.has(selected.id)}
                  onWireTrap={wireTrapToButton}
                  onOpenPlayerStudio={openPlayerStudio}
                />
              )}

              {/* Interaction: anim / damage / push on props, traps, doors, hammer solids */}
              {(isHammerSolidEntity(selected) ||
                selected.kind === 'prop' ||
                selected.kind === 'trap' ||
                selected.kind === 'door' ||
                selected.kind === 'hazard') && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-white/50 uppercase">
                    Interaction
                  </p>
                  {(() => {
                    const ix = ensureInteract(selected);
                    return (
                      <>
                        <label className="flex items-center gap-2 text-xs text-white/70">
                          <input
                            type="checkbox"
                            checked={!!ix.playAnimationOnTouch || selected.animation?.trigger === 'collide'}
                            onChange={(e) => {
                              const on = e.target.checked;
                              patchSelected({
                                interact: { ...ix, playAnimationOnTouch: on },
                                animation: {
                                  ...ensureAnimation(selected),
                                  trigger: on ? 'collide' : selected.animation?.trigger === 'collide' ? 'none' : selected.animation?.trigger ?? 'none',
                                },
                              });
                            }}
                          />
                          Play animation on touch
                        </label>
                        <label className="flex items-center gap-2 text-xs text-white/70">
                          <input
                            type="checkbox"
                            checked={!!ix.damageOnTouch || !!selected.hazard?.enabled}
                            onChange={(e) => {
                              const on = e.target.checked;
                              patchSelected({
                                interact: { ...ix, damageOnTouch: on },
                                hazard: { ...ensureHazard(selected), enabled: on },
                                kind: on && selected.kind === 'prop' ? 'hazard' : selected.kind,
                              });
                            }}
                          />
                          Damages player on touch
                        </label>
                        <label className="flex items-center gap-2 text-xs text-white/70">
                          <input
                            type="checkbox"
                            checked={!!ix.pushPlayer || !!selected.surface?.conveyor}
                            onChange={(e) => {
                              const on = e.target.checked;
                              patchSelected({
                                interact: {
                                  ...ix,
                                  pushPlayer: on,
                                  pushStrength: ix.pushStrength ?? 8,
                                },
                                surface: {
                                  ...ensureSurface(selected),
                                  conveyor: on,
                                  conveyorSpeed: ix.pushStrength ?? 8,
                                },
                                solid: on ? true : selected.solid,
                              });
                            }}
                          />
                          Push player on touch
                        </label>
                        {(ix.pushPlayer || selected.surface?.conveyor) && (
                          <label className="block text-xs text-white/60">
                            Push strength ({ix.pushStrength ?? selected.surface?.conveyorSpeed ?? 8})
                            <input
                              type="range"
                              min={1}
                              max={24}
                              className="w-full"
                              value={ix.pushStrength ?? selected.surface?.conveyorSpeed ?? 8}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                patchSelected({
                                  interact: { ...ix, pushStrength: v, pushPlayer: true },
                                  surface: {
                                    ...ensureSurface(selected),
                                    conveyor: true,
                                    conveyorSpeed: v,
                                  },
                                });
                              }}
                            />
                          </label>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* Gameplay: material / jump pad / damage — hammer solids + props / pads */}
              {entityShowsGameplayMaterial(selected) && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-white/50 uppercase">
                    Gameplay
                  </p>
                  {selected.kind === 'finish' && (
                    <p className="text-[10px] text-amber-200/80">
                      Runners finish when they step on or touch this volume.
                    </p>
                  )}
                  <label className="block text-xs text-white/60">
                    Material
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-white"
                      value={resolveCollideMaterial(selected)}
                      onChange={(e) => {
                        const material = e.target.value as EntityCollideMaterial;
                        const target = selected;
                        patchSelected({
                          ...patchCollideMaterial(target, material),
                          ...(material === 'walkthrough'
                            ? { jumpPad: { ...ensureJumpPad(target), enabled: false } }
                            : {}),
                        });
                        // Picking Solid on a catalog prop used to leave collision as one
                        // box spanning the model's full bounding box — including any
                        // opening/hollow (a doorway's hole, an arch) — so the "Solid"
                        // dropdown alone couldn't make a doorway actually match its
                        // visible shape; that required a separate manual "Bake mesh
                        // collision" click most users never found. Auto-bake right away
                        // so every prefab's Solid collision matches its real mesh shape
                        // by default, with no extra step.
                        if (
                          material === 'solid' &&
                          !isHammerSolidEntity(target) &&
                          (target.model || target.customModelUrl) &&
                          !target.meshCollisionPads?.length
                        ) {
                          void apiRef.current?.bakeMeshCollision(target.id);
                        }
                      }}
                    >
                      <option value="solid">Solid — collide / stand on mesh</option>
                      <option value="water">Water — walk / swim when deep</option>
                      <option value="sand">Sand — slow walk</option>
                      <option value="ice">Ice — slippery</option>
                      <option value="walkthrough">Walkthrough — no collision</option>
                    </select>
                  </label>
                  <p className="text-[10px] text-white/40">
                    Solid scans the model size (stairs become climbable steps). Water / sand /
                    ice change how you move on top. Walkthrough disables collision.
                  </p>

                  {!isHammerSolidEntity(selected) &&
                    resolveCollideMaterial(selected) === 'solid' &&
                    (selected.model || selected.customModelUrl) && (
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-sky-200">
                          Mesh collision
                        </p>
                        <p className="text-[10px] text-white/50 leading-relaxed">
                          Solid props default to one box matching the model&apos;s bounding
                          box — wrong for anything with an opening or hollow (an arch, a
                          curved wall segment). Bake fits collision to the real mesh shape
                          instead, so openings stay walkable.
                          {selected.meshCollisionPads?.length
                            ? ` Currently baked: ${selected.meshCollisionPads.filter((p) => !p.slopeGradX).length} box${
                                selected.meshCollisionPads.filter((p) => !p.slopeGradX).length === 1 ? '' : 'es'
                              }${
                                selected.meshCollisionPads.some((p) => p.slopeGradX)
                                  ? ` + ${selected.meshCollisionPads.filter((p) => p.slopeGradX).length} smooth ramp${selected.meshCollisionPads.filter((p) => p.slopeGradX).length === 1 ? '' : 's'}`
                                  : ''
                              }.`
                            : ''}
                          {selected.meshCollisionPads &&
                          selected.meshCollisionPads.length >= MAX_MESH_COLLISION_PADS
                            ? ` At the ${MAX_MESH_COLLISION_PADS}-box cap — leftover volume is merged/dropped, so thin openings can fill in. Simplify the mesh or split the prop.`
                            : ''}
                        </p>
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            disabled={bakingMeshId === selected.id}
                            onClick={async () => {
                              setBakingMeshId(selected.id);
                              let result;
                              try {
                                result = await apiRef.current?.bakeMeshCollision(selected.id);
                              } catch (err) {
                                result = {
                                  ok: false as const,
                                  error: err instanceof Error ? err.message : String(err),
                                };
                              }
                              setBakingMeshId(null);
                              if (!result) {
                                toast({
                                  title: 'Bake failed',
                                  description: 'Editor viewport is not ready yet — try again in a moment.',
                                  variant: 'destructive',
                                });
                                return;
                              }
                              // eslint-disable-next-line no-console
                              console.log('[bake-mesh-collision] result:', result);
                              if (result.ok) {
                                toast({
                                  title: 'Mesh collision baked',
                                  description: `Fit to ${result.boxCount} box${
                                    result.boxCount === 1 ? '' : 'es'
                                  } from the real mesh shape.`,
                                });
                              } else {
                                toast({
                                  title: 'Bake failed',
                                  description: result.error,
                                  variant: 'destructive',
                                });
                              }
                            }}
                          >
                            {bakingMeshId === selected.id
                              ? 'Baking…'
                              : selected.meshCollisionPads?.length
                                ? 'Re-bake mesh collision'
                                : 'Bake mesh collision'}
                          </Button>
                          {!!selected.meshCollisionPads?.length && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => apiRef.current?.clearMeshCollision(selected.id)}
                            >
                              Clear
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                  {isHammerSolidEntity(selected) && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-amber-200">
                        Solid size
                      </p>
                      <p className="text-[10px] text-white/55">
                        Or use Scale (R) in the viewport. Enable Scale one side below so only the
                        pulled face grows. Collision matches these dimensions.
                      </p>
                      <div className="grid grid-cols-3 gap-1">
                        {(['W', 'H', 'D'] as const).map((axis, i) => {
                          const sizeFallback = defaultSizeForHammer(
                            (selected.primitive as HammerPrimitive) || 'box'
                          );
                          return (
                          <label key={axis} className="text-[9px] text-white/50">
                            {axis}
                            <input
                              type="number"
                              min={0.1}
                              step={0.1}
                              className="w-full bg-black/40 border border-white/10 rounded px-1 py-0.5 text-xs"
                              value={Number(
                                (selected.collisionSize?.[i] ?? sizeFallback[i]).toFixed(2)
                              )}
                              onChange={(e) => {
                                const next: [number, number, number] = [
                                  ...(selected.collisionSize ?? sizeFallback),
                                ] as [number, number, number];
                                next[i] = Math.max(0.1, Number(e.target.value) || 0.1);
                                const shape = (selected.primitive as HammerPrimitive) || 'box';
                                patchSelected({
                                  collisionSize: next,
                                  scale: [1, 1, 1],
                                  meshCollisionPads: hollowHammerCollisionPads(shape, next),
                                });
                              }}
                            />
                          </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={ensureJumpPad(selected).enabled}
                      onChange={(e) => {
                        const jp = ensureJumpPad(selected);
                        patchSelected({
                          jumpPad: { ...jp, enabled: e.target.checked },
                          ...(e.target.checked
                            ? patchCollideMaterial(selected, 'solid')
                            : {}),
                        });
                      }}
                    />
                    <Rocket className="w-3.5 h-3.5 text-sky-300" />
                    Jump pad
                  </label>
                  {ensureJumpPad(selected).enabled && (
                    <label className="block text-xs text-white/60">
                      Boost ({ensureJumpPad(selected).boost})
                      <input
                        type="range"
                        min={6}
                        max={28}
                        step={1}
                        className="w-full"
                        value={ensureJumpPad(selected).boost}
                        onChange={(e) =>
                          patchSelected({
                            jumpPad: {
                              enabled: true,
                              boost: Number(e.target.value),
                            },
                            ...patchCollideMaterial(selected, 'solid'),
                          })
                        }
                      />
                    </label>
                  )}

                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={!!ensureSurface(selected).conveyor}
                      onChange={(e) =>
                        patchSelected({
                          surface: { ...ensureSurface(selected), conveyor: e.target.checked },
                          ...(e.target.checked
                            ? patchCollideMaterial(selected, 'solid')
                            : {}),
                        })
                      }
                    />
                    Conveyor (push along facing)
                  </label>
                  {ensureSurface(selected).conveyor && (
                    <label className="block text-xs text-white/60">
                      Conveyor speed ({ensureSurface(selected).conveyorSpeed ?? 4})
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={0.5}
                        className="w-full"
                        value={ensureSurface(selected).conveyorSpeed ?? 4}
                        onChange={(e) =>
                          patchSelected({
                            surface: {
                              ...ensureSurface(selected),
                              conveyor: true,
                              conveyorSpeed: Number(e.target.value),
                            },
                            ...patchCollideMaterial(selected, 'solid'),
                          })
                        }
                      />
                    </label>
                  )}

                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={ensurePlatformMotion(selected).enabled}
                      onChange={(e) => {
                        const m = ensurePlatformMotion(selected);
                        patchSelected({
                          motion: { ...m, enabled: e.target.checked },
                          ...(e.target.checked
                            ? patchCollideMaterial(selected, 'solid')
                            : {}),
                        });
                      }}
                    />
                    Moving platform (ping-pong)
                  </label>
                  {ensurePlatformMotion(selected).enabled && (
                    <div className="space-y-2 pl-1 border-l border-sky-500/30 ml-1">
                      <p className="text-[10px] text-white/45 leading-snug">
                        Oscillates between rest pose and rest + offset (Y up). Players ride it.
                        Offset is in world units — same scale as Position/Scale in Properties. All
                        three at 0 means it won&apos;t move at all.
                      </p>
                      {([0, 1, 2] as const).map((i) => (
                        <label key={i} className="block text-[10px] text-white/55">
                          Offset {['X', 'Y', 'Z'][i]} (
                          {ensurePlatformMotion(selected).offset[i].toFixed(1)}u)
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            className="w-full"
                            value={ensurePlatformMotion(selected).offset[i]}
                            onChange={(e) => {
                              const m = ensurePlatformMotion(selected);
                              const offset: [number, number, number] = [...m.offset];
                              offset[i] = Number(e.target.value);
                              patchSelected({ motion: { ...m, offset } });
                            }}
                          />
                        </label>
                      ))}
                      <label className="block text-[10px] text-white/55">
                        Period ({(ensurePlatformMotion(selected).periodMs / 1000).toFixed(1)}s)
                        <input
                          type="range"
                          min={1000}
                          max={12000}
                          step={250}
                          className="w-full"
                          value={ensurePlatformMotion(selected).periodMs}
                          onChange={(e) =>
                            patchSelected({
                              motion: {
                                ...ensurePlatformMotion(selected),
                                periodMs: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block text-[10px] text-white/55">
                        Phase ({ensurePlatformMotion(selected).phaseMs}ms)
                        <input
                          type="range"
                          min={0}
                          max={8000}
                          step={100}
                          className="w-full"
                          value={ensurePlatformMotion(selected).phaseMs}
                          onChange={(e) =>
                            patchSelected({
                              motion: {
                                ...ensurePlatformMotion(selected),
                                phaseMs: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={!!ensureTeleport(selected).enabled}
                      onChange={(e) =>
                        patchSelected({
                          teleport: { ...ensureTeleport(selected), enabled: e.target.checked },
                        })
                      }
                    />
                    Teleporter
                  </label>
                  {ensureTeleport(selected).enabled && (
                    <>
                    <label className="block text-xs text-white/60">
                      Target entity
                      <select
                        className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                        value={ensureTeleport(selected).targetEntityId ?? ''}
                        onChange={(e) =>
                          patchSelected({
                            teleport: {
                              ...ensureTeleport(selected),
                              enabled: true,
                              targetEntityId: e.target.value || undefined,
                            },
                          })
                        }
                      >
                        <option value="">— pick exit —</option>
                        {doc.entities
                          .filter((e) => e.id !== selected.id)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name} ({e.kind})
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="block text-xs text-white/60">
                      Cooldown ({ensureTeleport(selected).cooldownMs ?? 800}ms)
                      <input
                        type="range"
                        min={200}
                        max={5000}
                        step={50}
                        className="w-full"
                        value={ensureTeleport(selected).cooldownMs ?? 800}
                        onChange={(e) =>
                          patchSelected({
                            teleport: {
                              ...ensureTeleport(selected),
                              enabled: true,
                              cooldownMs: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </label>
                    </>
                  )}
                </div>
              )}

              {selected.kind === 'spawn_monster' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-rose-300/80 uppercase">
                    Enemy Editor
                  </p>
                  <label className="block text-xs text-white/60">
                    Display name
                    <input
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).displayName ?? ''}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            displayName: e.target.value || undefined,
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Type
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).monsterType}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            monsterType: e.target.value as MonsterSpawnType,
                          },
                        })
                      }
                    >
                      <option value="mixed">Mixed (harder kinds as waves climb)</option>
                      <option value="basic">Grunt</option>
                      <option value="fast">Runner (small, quick)</option>
                      <option value="brute">Brute (big, tough)</option>
                      <option value="boss">Boss (huge)</option>
                      <option value="custom">Custom model</option>
                    </select>
                  </label>
                  <label className="block text-xs text-white/60">
                    Body size (
                    {ensureMonsterSpawn(selected).size
                      ? `${ensureMonsterSpawn(selected).size}× player`
                      : 'auto: grows with level and wave'}
                    )
                    <input
                      type="range"
                      min={0}
                      max={3.5}
                      step={0.1}
                      className="w-full accent-rose-400"
                      value={ensureMonsterSpawn(selected).size ?? 0}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            size: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Level
                    <input
                      type="number"
                      min={1}
                      max={50}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).level ?? 1}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            level: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['hp', 'HP (0=default)'],
                      ['damage', 'Dmg (0=default)'],
                      ['speed', 'Speed'],
                      ['radius', 'Radius'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="block text-[10px] text-white/55">
                        {label}
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-1 py-0.5 text-xs"
                          value={ensureMonsterSpawn(selected)[key] ?? 0}
                          onChange={(e) =>
                            patchSelected({
                              monsterSpawn: {
                                ...ensureMonsterSpawn(selected),
                                [key]: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <label className="block text-xs text-white/60">
                    Model upload URL
                    <input
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px]"
                      placeholder="/uploads/… or https://"
                      value={
                        ensureMonsterSpawn(selected).modelUrl ?? selected.customModelUrl ?? ''
                      }
                      onChange={(e) =>
                        patchSelected({
                          customModelUrl: e.target.value || undefined,
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            modelUrl: e.target.value || undefined,
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Wave min
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).waveMin}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            waveMin: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Wave max (0 = ∞)
                    <input
                      type="number"
                      min={0}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).waveMax}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            waveMax: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Count / wave
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).countPerWave}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            countPerWave: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Spawn interval (sec)
                    <input
                      type="number"
                      min={0.2}
                      step={0.1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureMonsterSpawn(selected).spawnIntervalSec}
                      onChange={(e) =>
                        patchSelected({
                          monsterSpawn: {
                            ...ensureMonsterSpawn(selected),
                            spawnIntervalSec: Math.max(0.2, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'red_zone' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-red-300/80 uppercase">Red zone</p>
                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={ensureRedZone(selected).instantKill}
                      onChange={(e) =>
                        patchSelected({
                          redZone: { ...ensureRedZone(selected), instantKill: e.target.checked },
                        })
                      }
                    />
                    Instant kill
                  </label>
                  <label className="block text-xs text-white/60">
                    Damage / tick
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureRedZone(selected).damagePerTick}
                      onChange={(e) =>
                        patchSelected({
                          redZone: {
                            ...ensureRedZone(selected),
                            damagePerTick: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Interval (ms)
                    <input
                      type="number"
                      min={100}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureRedZone(selected).intervalMs}
                      onChange={(e) =>
                        patchSelected({
                          redZone: {
                            ...ensureRedZone(selected),
                            intervalMs: Math.max(100, Number(e.target.value) || 500),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'health_floor' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-emerald-300/80 uppercase">
                    Health floor
                  </p>
                  <label className="block text-xs text-white/60">
                    Heal / tick
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureHealthFloor(selected).healPerTick}
                      onChange={(e) =>
                        patchSelected({
                          healthFloor: {
                            ...ensureHealthFloor(selected),
                            healPerTick: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Interval (ms)
                    <input
                      type="number"
                      min={100}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureHealthFloor(selected).intervalMs}
                      onChange={(e) =>
                        patchSelected({
                          healthFloor: {
                            ...ensureHealthFloor(selected),
                            intervalMs: Math.max(100, Number(e.target.value) || 500),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Max heal % (100 = full)
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureHealthFloor(selected).maxHealPercent}
                      onChange={(e) =>
                        patchSelected({
                          healthFloor: {
                            ...ensureHealthFloor(selected),
                            maxHealPercent: Math.min(
                              100,
                              Math.max(1, Number(e.target.value) || 100)
                            ),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'revive_pad' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-sky-300/80 uppercase">
                    Revive pad
                  </p>
                  <label className="block text-xs text-white/60">
                    Revive time (ms)
                    <input
                      type="number"
                      min={500}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureRevive(selected).reviveTimeMs}
                      onChange={(e) =>
                        patchSelected({
                          revive: {
                            ...ensureRevive(selected),
                            reviveTimeMs: Math.max(500, Number(e.target.value) || 4000),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Capacity
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureRevive(selected).capacity}
                      onChange={(e) =>
                        patchSelected({
                          revive: {
                            ...ensureRevive(selected),
                            capacity: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'wave_anchor' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-amber-300/80 uppercase">
                    Wave anchor
                  </p>
                  <label className="block text-xs text-white/60">
                    Wave number
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureWaveAnchor(selected).waveNumber}
                      onChange={(e) =>
                        patchSelected({
                          waveAnchor: {
                            ...ensureWaveAnchor(selected),
                            waveNumber: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Difficulty ×
                    <input
                      type="number"
                      min={0.1}
                      step={0.1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureWaveAnchor(selected).difficultyMultiplier}
                      onChange={(e) =>
                        patchSelected({
                          waveAnchor: {
                            ...ensureWaveAnchor(selected),
                            difficultyMultiplier: Math.max(0.1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Label
                    <input
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureWaveAnchor(selected).label ?? ''}
                      onChange={(e) =>
                        patchSelected({
                          waveAnchor: {
                            ...ensureWaveAnchor(selected),
                            label: e.target.value || undefined,
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'light' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-white/50 uppercase flex items-center gap-1">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-200" /> Light
                  </p>
                  <label className="block text-xs text-white/60">
                    Type
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1.5 text-white"
                      value={ensureLight(selected).type ?? 'point'}
                      onChange={(e) =>
                        patchSelected({
                          light: {
                            ...ensureLight(selected),
                            type: e.target.value as EntityLightType,
                          },
                        })
                      }
                    >
                      <option value="point">Point</option>
                      <option value="spot">Spotlight</option>
                      <option value="flashlight">Flashlight</option>
                      <option value="beam">Beam light</option>
                    </select>
                  </label>
                  <label className="block text-xs text-white/60">
                    Color
                    <input
                      type="color"
                      className="mt-0.5 w-full h-8 bg-transparent"
                      value={ensureLight(selected).color}
                      onChange={(e) =>
                        patchSelected({
                          color: e.target.value,
                          light: { ...ensureLight(selected), color: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Intensity ({ensureLight(selected).intensity.toFixed(1)})
                    <input
                      type="range"
                      min={0.1}
                      max={5}
                      step={0.1}
                      className="w-full"
                      value={ensureLight(selected).intensity}
                      onChange={(e) =>
                        patchSelected({
                          light: {
                            ...ensureLight(selected),
                            intensity: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Distance ({ensureLight(selected).distance})
                    <input
                      type="range"
                      min={2}
                      max={60}
                      step={1}
                      className="w-full"
                      value={ensureLight(selected).distance}
                      onChange={(e) =>
                        patchSelected({
                          light: {
                            ...ensureLight(selected),
                            distance: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/60">
                    <input
                      type="checkbox"
                      checked={!!ensureLight(selected).showFixture}
                      onChange={(e) =>
                        patchSelected({
                          light: {
                            ...ensureLight(selected),
                            showFixture: e.target.checked,
                          },
                        })
                      }
                    />
                    Show lamp fixture in game (off = invisible light source, only the editor shows a marker)
                  </label>
                  {(ensureLight(selected).type === 'spot' ||
                    ensureLight(selected).type === 'flashlight' ||
                    ensureLight(selected).type === 'beam') && (
                    <>
                      <label className="block text-xs text-white/60">
                        Cone angle ({ensureLight(selected).angleDeg ?? 40}°)
                        <input
                          type="range"
                          min={5}
                          max={90}
                          step={1}
                          className="w-full"
                          value={ensureLight(selected).angleDeg ?? 40}
                          onChange={(e) =>
                            patchSelected({
                              light: {
                                ...ensureLight(selected),
                                angleDeg: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block text-xs text-white/60">
                        Penumbra ({(ensureLight(selected).penumbra ?? 0.35).toFixed(2)})
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          className="w-full"
                          value={ensureLight(selected).penumbra ?? 0.35}
                          onChange={(e) =>
                            patchSelected({
                              light: {
                                ...ensureLight(selected),
                                penumbra: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block text-xs text-white/60">
                        Pitch ({ensureLight(selected).pitchDeg ?? -12}°)
                        <input
                          type="range"
                          min={-80}
                          max={40}
                          step={1}
                          className="w-full"
                          value={ensureLight(selected).pitchDeg ?? -12}
                          onChange={(e) =>
                            patchSelected({
                              light: {
                                ...ensureLight(selected),
                                pitchDeg: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                      <label className="block text-xs text-white/60">
                        Beam length ({ensureLight(selected).beamLength ?? ensureLight(selected).distance})
                        <input
                          type="range"
                          min={2}
                          max={80}
                          step={1}
                          className="w-full"
                          value={
                            ensureLight(selected).beamLength ?? ensureLight(selected).distance
                          }
                          onChange={(e) =>
                            patchSelected({
                              light: {
                                ...ensureLight(selected),
                                beamLength: Number(e.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    </>
                  )}
                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={!!ensureLight(selected).castShadow}
                      onChange={(e) =>
                        patchSelected({
                          light: {
                            ...ensureLight(selected),
                            castShadow: e.target.checked,
                          },
                        })
                      }
                    />
                    Cast shadow
                  </label>
                  <p className="text-[10px] text-white/40">
                    Lights are visual in editor + match overlay (client-side).
                  </p>
                </div>
              )}

              {selected.kind === 'spinner' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-orange-300/80 uppercase">
                    Rotating material
                  </p>
                  <label className="block text-xs text-white/60">
                    Shape
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureSpinHazard(selected).shape}
                      onChange={(e) =>
                        patchSelected({
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            shape: e.target.value as
                              | 'blade'
                              | 'bar'
                              | 'disc'
                              | 'cross'
                              | 'box',
                          },
                        })
                      }
                    >
                      <option value="blade">Blade</option>
                      <option value="bar">Bar</option>
                      <option value="disc">Disc</option>
                      <option value="cross">Cross</option>
                      <option value="box">Box</option>
                    </select>
                  </label>
                  <label className="block text-xs text-white/60">
                    Speed ({ensureSpinHazard(selected).speed.toFixed(2)} rps)
                    <input
                      type="range"
                      min={0.05}
                      max={4}
                      step={0.05}
                      className="w-full"
                      value={ensureSpinHazard(selected).speed}
                      onChange={(e) =>
                        patchSelected({
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            speed: Number(e.target.value),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Axis
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureSpinHazard(selected).axis}
                      onChange={(e) =>
                        patchSelected({
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            axis: e.target.value as 'x' | 'y' | 'z',
                          },
                        })
                      }
                    >
                      <option value="y">Y (yaw)</option>
                      <option value="x">X</option>
                      <option value="z">Z</option>
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['W', 'H', 'D'] as const).map((axis, i) => (
                      <label key={axis} className="text-[9px] text-white/50">
                        {axis}
                        <input
                          type="number"
                          min={0.1}
                          step={0.1}
                          className="w-full bg-black/40 border border-white/10 rounded px-1 py-0.5 text-xs"
                          value={Number(ensureSpinHazard(selected).size[i].toFixed(2))}
                          onChange={(e) => {
                            const size: [number, number, number] = [
                              ...ensureSpinHazard(selected).size,
                            ] as [number, number, number];
                            size[i] = Math.max(0.1, Number(e.target.value) || 0.1);
                            patchSelected({
                              spinHazard: { ...ensureSpinHazard(selected), size },
                            });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <label className="block text-xs text-white/60">
                    Texture / model URL
                    <input
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px]"
                      value={
                        ensureSpinHazard(selected).modelUrl ||
                        ensureSpinHazard(selected).textureUrl ||
                        selected.customModelUrl ||
                        selected.textureUrl ||
                        ''
                      }
                      onChange={(e) => {
                        const v = e.target.value || undefined;
                        const looksModel = !!v && /\.(glb|gltf)(\?|$)/i.test(v);
                        patchSelected({
                          customModelUrl: looksModel ? v : selected.customModelUrl,
                          textureUrl: !looksModel ? v : selected.textureUrl,
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            modelUrl: looksModel ? v : undefined,
                            textureUrl: !looksModel ? v : undefined,
                          },
                        });
                      }}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70">
                    <input
                      type="checkbox"
                      checked={ensureSpinHazard(selected).damageOnTouch}
                      onChange={(e) =>
                        patchSelected({
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            damageOnTouch: e.target.checked,
                            enabled: true,
                          },
                          hazard: {
                            ...ensureHazard(selected),
                            enabled: e.target.checked,
                            damage: ensureSpinHazard(selected).damage,
                          },
                        })
                      }
                    />
                    Causes damage
                  </label>
                  <label className="block text-xs text-white/60">
                    Damage amount
                    <input
                      type="number"
                      min={1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureSpinHazard(selected).damage}
                      onChange={(e) =>
                        patchSelected({
                          spinHazard: {
                            ...ensureSpinHazard(selected),
                            damage: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'push_rail' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-sky-300/80 uppercase">
                    Push rail
                  </p>
                  <p className="text-[10px] text-white/50">
                    Team A end is −length/2 along yaw; Team B is +length/2. Rotate the rail to aim
                    between spawns.
                  </p>
                  <label className="block text-xs text-white/60">
                    Length
                    <input
                      type="number"
                      min={4}
                      step={0.5}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushRail(selected).length}
                      onChange={(e) =>
                        patchSelected({
                          pushRail: {
                            ...ensurePushRail(selected),
                            length: Math.max(4, Number(e.target.value) || 4),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Width
                    <input
                      type="number"
                      min={1}
                      step={0.1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushRail(selected).width}
                      onChange={(e) =>
                        patchSelected({
                          pushRail: {
                            ...ensurePushRail(selected),
                            width: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Start T (0=A … 1=B)
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushRail(selected).startT}
                      onChange={(e) =>
                        patchSelected({
                          pushRail: {
                            ...ensurePushRail(selected),
                            startT: Math.min(1, Math.max(0, Number(e.target.value) || 0.5)),
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {selected.kind === 'trigger_zone' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-violet-300/80 uppercase">Trigger zone</p>
                  {(() => {
                    const z = ensureTriggerZone(selected);
                    const set = (partial: Partial<typeof z>) => patchSelected({ triggerZone: { ...z, ...partial } });
                    const mult = z.effect === 'speed' || z.effect === 'jump';
                    const num = (label: string, key: 'width' | 'depth' | 'height' | 'amount' | 'intervalMs' | 'durationMs', min: number, max: number, step: number) => (
                      <label key={key} className="block text-xs text-white/60">
                        {label}
                        <input type="number" min={min} max={max} step={step} className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1" value={z[key]}
                          onChange={(e) => set({ [key]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} />
                      </label>
                    );
                    return (
                      <>
                        <label className="block text-xs text-white/60">
                          Effect
                          <select className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1" value={z.effect}
                            onChange={(e) => set({ effect: e.target.value as typeof z.effect, amount: e.target.value === 'speed' || e.target.value === 'jump' ? 1.5 : 5 })}>
                            {['heal', 'damage', 'shield', 'energy', 'speed', 'jump', 'message'].map((k) => <option key={k} value={k}>{k}</option>)}
                          </select>
                        </label>
                        {z.effect === 'message' ? (
                          <label className="block text-xs text-white/60">
                            Message (shown once on entry)
                            <input maxLength={120} className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1" value={z.text} onChange={(e) => set({ text: e.target.value })} />
                          </label>
                        ) : (
                          <>
                            {num(mult ? 'Multiplier (1.1 to 3)' : 'Amount per tick', 'amount', mult ? 1.1 : 0, mult ? 3 : 200, mult ? 0.1 : 1)}
                            {mult ? num('Boost length (ms)', 'durationMs', 500, 60000, 500) : num('Tick every (ms)', 'intervalMs', 100, 10000, 100)}
                          </>
                        )}
                        <label className="block text-xs text-white/60">
                          Affects
                          <select className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1" value={z.team} onChange={(e) => set({ team: e.target.value as typeof z.team })}>
                            <option value="any">Everyone</option>
                            <option value="team_a">Team A only</option>
                            <option value="team_b">Team B only</option>
                          </select>
                        </label>
                        {num('Width (m)', 'width', 0.5, 200, 0.5)}
                        {num('Depth (m)', 'depth', 0.5, 200, 0.5)}
                        {num('Height (m)', 'height', 0.5, 100, 0.5)}
                      </>
                    );
                  })()}
                  <p className="text-[10px] text-white/45 leading-snug">The box sits on the entity position (its floor). Team filters match Competitive teams.</p>
                </div>
              )}

              {selected.kind === 'ctf_flag' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-pink-300/80 uppercase">CTF flag</p>
                  <label className="block text-xs text-white/60">
                    Team
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensureCtfFlag(selected).team}
                      onChange={(e) => patchSelected({ ctfFlag: { team: e.target.value === 'team_b' ? 'team_b' : 'team_a' } })}
                    >
                      <option value="team_a">Team A (blue)</option>
                      <option value="team_b">Team B (red)</option>
                    </select>
                  </label>
                  <p className="text-[10px] text-white/45 leading-snug">One flag per team. It is also the home base of that team. Set a Flag capture limit in Settings.</p>
                </div>
              )}

              {selected.kind === 'control_point' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-yellow-300/80 uppercase">Control point</p>
                  {(
                    [
                      ['radius', 'Radius (m)', 1, 30, 0.5],
                      ['captureSec', 'Capture time (s)', 1, 120, 1],
                      ['pointsPerSec', 'Points per second', 0.1, 20, 0.1],
                    ] as const
                  ).map(([key, label, min, max, step]) => (
                    <label key={key} className="block text-xs text-white/60">
                      {label}
                      <input
                        type="number"
                        min={min}
                        max={max}
                        step={step}
                        className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                        value={ensureControlPoint(selected)[key]}
                        onChange={(e) =>
                          patchSelected({
                            controlPoint: {
                              ...ensureControlPoint(selected),
                              [key]: Math.min(max, Math.max(min, Number(e.target.value) || min)),
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                  <p className="text-[10px] text-white/45 leading-snug">
                    Set a Hill score limit in Settings so the match has a winner. A team alone inside captures it; both teams inside = contested.
                  </p>
                </div>
              )}

              {selected.kind === 'push_block' && (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <p className="text-[10px] tracking-widest text-amber-300/80 uppercase">
                    Push block
                  </p>
                  <label className="block text-xs text-white/60">
                    Linked rail
                    <select
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushBlock(selected).railEntityId ?? ''}
                      onChange={(e) =>
                        patchSelected({
                          pushBlock: {
                            ...ensurePushBlock(selected),
                            railEntityId: e.target.value || undefined,
                          },
                        })
                      }
                    >
                      <option value="">— nearest rail —</option>
                      {doc.entities
                        .filter((e) => e.kind === 'push_rail')
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-xs text-white/60">
                    Push strength
                    <input
                      type="number"
                      min={0.5}
                      step={0.1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushBlock(selected).pushStrength}
                      onChange={(e) =>
                        patchSelected({
                          pushBlock: {
                            ...ensurePushBlock(selected),
                            pushStrength: Math.max(0.5, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Push radius
                    <input
                      type="number"
                      min={0.5}
                      step={0.1}
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                      value={ensurePushBlock(selected).pushRadius}
                      onChange={(e) =>
                        patchSelected({
                          pushBlock: {
                            ...ensurePushBlock(selected),
                            pushRadius: Math.max(0.5, Number(e.target.value) || 1),
                          },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Model URL (optional)
                    <input
                      className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1 text-[11px]"
                      value={
                        ensurePushBlock(selected).modelUrl ?? selected.customModelUrl ?? ''
                      }
                      onChange={(e) =>
                        patchSelected({
                          customModelUrl: e.target.value || undefined,
                          pushBlock: {
                            ...ensurePushBlock(selected),
                            modelUrl: e.target.value || undefined,
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {/* Death / trap damage — not for spawn markers, lights, player */}
              {!isInvisibleMarkerKind(selected.kind) &&
                !isPlatformPlayerKind(selected.kind) &&
                selected.kind !== 'light' &&
                selected.kind !== 'start' &&
                selected.kind !== 'finish' &&
                selected.kind !== 'spawn_runner' &&
                selected.kind !== 'spawn_trapper' &&
                selected.kind !== 'jump_pad' &&
                selected.kind !== 'button' &&
                selected.kind !== 'revive_pad' &&
                selected.kind !== 'health_floor' && (
              <div className="space-y-2 border-t border-white/10 pt-2">
                <p className="text-[10px] tracking-widest text-white/50 uppercase">
                  {selected.kind === 'trap' ? 'Trap / timed hazard' : 'Death zone'}
                </p>
                <label className="flex items-center gap-2 text-xs text-white/70">
                  <input
                    type="checkbox"
                    checked={
                      ensureHazard(selected).enabled ||
                      selected.kind === 'hazard' ||
                      selected.kind === 'trap'
                    }
                    onChange={(e) => {
                      const hz = ensureHazard(selected);
                      patchSelected({
                        kind:
                          e.target.checked && selected.kind === 'prop' ? 'hazard' : selected.kind,
                        hazard: { ...hz, enabled: e.target.checked },
                      });
                    }}
                  />
                  Damages player on touch
                </label>
                {(ensureHazard(selected).enabled ||
                  selected.kind === 'hazard' ||
                  selected.kind === 'trap') && (
                  <>
                    <label className="block text-xs text-white/60">
                      Mode
                      <select
                        className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                        value={
                          ensureHazard(selected).mode ??
                          (selected.kind === 'trap' ? 'timed' : 'always')
                        }
                        onChange={(e) =>
                          patchSelected({
                            hazard: {
                              ...ensureHazard(selected),
                              enabled: true,
                              mode: e.target.value as 'always' | 'timed' | 'button',
                            },
                          })
                        }
                      >
                        <option value="always">Always on</option>
                        <option value="timed">Timed pulse (auto)</option>
                        <option value="button">Button-armed (starts off)</option>
                      </select>
                    </label>
                    {ensureHazard(selected).mode === 'button' && (
                      <p className="text-[10px] text-amber-200/80 leading-snug">
                        Damage stays off until a Button targets this trap: select a Button, set its
                        &ldquo;Activates trap / door&rdquo; to this object. Pressing E on that button arms this
                        trap for damage (and plays its Active clip if one is set).
                      </p>
                    )}
                    <label className="block text-xs text-white/60">
                      Obstacle style
                      <select
                        className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                        value={ensureHazard(selected).obstacleKind ?? 'damage'}
                        onChange={(e) =>
                          patchSelected({
                            hazard: {
                              ...ensureHazard(selected),
                              enabled: true,
                              obstacleKind: e.target.value as
                                | 'spike'
                                | 'saw'
                                | 'laser'
                                | 'crusher'
                                | 'damage',
                            },
                          })
                        }
                      >
                        <option value="damage">Damage volume</option>
                        <option value="spike">Spike</option>
                        <option value="saw">Saw</option>
                        <option value="laser">Laser</option>
                        <option value="crusher">Crusher</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-white/70">
                      <input
                        type="checkbox"
                        checked={ensureHazard(selected).instantKill}
                        onChange={(e) =>
                          patchSelected({
                            hazard: {
                              ...ensureHazard(selected),
                              instantKill: e.target.checked,
                              enabled: true,
                            },
                          })
                        }
                      />
                      Instant kill
                    </label>
                    {!ensureHazard(selected).instantKill && (
                      <label className="block text-xs text-white/60">
                        Damage ({ensureHazard(selected).damage})
                        <input
                          type="range"
                          min={1}
                          max={100}
                          className="w-full"
                          value={ensureHazard(selected).damage}
                          onChange={(e) =>
                            patchSelected({
                              hazard: {
                                ...ensureHazard(selected),
                                damage: Number(e.target.value),
                                enabled: true,
                              },
                            })
                          }
                        />
                      </label>
                    )}
                    <label className="block text-xs text-white/60">
                      {(ensureHazard(selected).mode ?? 'always') === 'always'
                        ? `Tick cooldown ms (${ensureHazard(selected).intervalMs})`
                        : `Off time ms (${ensureHazard(selected).intervalMs})`}
                      <input
                        type="range"
                        min={100}
                        max={5000}
                        step={50}
                        className="w-full"
                        value={ensureHazard(selected).intervalMs}
                        onChange={(e) =>
                          patchSelected({
                            hazard: {
                              ...ensureHazard(selected),
                              intervalMs: Number(e.target.value),
                              enabled: true,
                            },
                          })
                        }
                      />
                    </label>
                    {(ensureHazard(selected).mode === 'timed' ||
                      ensureHazard(selected).mode === 'button' ||
                      (selected.kind === 'trap' && !ensureHazard(selected).mode)) && (
                      <label className="block text-xs text-white/60">
                        Active / on time ms ({ensureHazard(selected).activeMs ?? 900})
                        <input
                          type="range"
                          min={200}
                          max={5000}
                          step={50}
                          className="w-full"
                          value={ensureHazard(selected).activeMs ?? 900}
                          onChange={(e) =>
                            patchSelected({
                              hazard: {
                                ...ensureHazard(selected),
                                activeMs: Number(e.target.value),
                                enabled: true,
                              },
                            })
                          }
                        />
                      </label>
                    )}
                    <p className="text-[10px] text-white/40">
                      Timed = auto pulse. Button = wire Button → Activates this trap, press E in match.
                    </p>
                  </>
                )}
              </div>
              )}

              <div className="grid grid-cols-3 gap-1 border-t border-white/10 pt-2">
                <label className="col-span-3 flex items-start gap-2 rounded-md border border-white/10 bg-black/25 px-2 py-1.5 text-xs text-white/75">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={scaleFromSide}
                    onChange={(e) => setScaleFromSide(e.target.checked)}
                  />
                  <span>
                    <span className="font-medium text-white/90">Scale one side</span>
                    <span className="mt-0.5 block text-[10px] text-white/45">
                      Pull a Scale (R) handle — only that side grows. Opposite face stays put.
                      Off = expand both ways from center.
                    </span>
                  </span>
                </label>
                {(['position', 'rotation', 'scale'] as const).map((key) => (
                  <div key={key} className="col-span-3">
                    <p className="text-[10px] text-white/50 uppercase mb-0.5">{key}</p>
                    <div className="grid grid-cols-3 gap-1">
                      {([0, 1, 2] as const).map((i) => (
                        <input
                          key={i}
                          type="number"
                          step={key === 'rotation' ? 5 : 0.1}
                          className="bg-black/40 border border-white/10 rounded px-1 py-0.5 text-xs"
                          value={Number(selected[key][i].toFixed(2))}
                          onChange={(e) => {
                            const next = [...selected[key]] as [number, number, number];
                            next[i] = Number(e.target.value);
                            patchSelected({ [key]: next });
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {!isInvisibleMarkerKind(selected.kind) &&
                !isPlatformPlayerKind(selected.kind) && (
              <label className="block text-xs text-white/60">
                <EditorTip content="Mesh fade in the editor and in play. 0 is invisible. Reset restores the model's original material opacity.">
                  <span className="cursor-help">Opacity</span>
                </EditorTip>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    className="w-full"
                    value={selected.opacity ?? 1}
                    onChange={(e) => patchSelected({ opacity: Number(e.target.value) })}
                  />
                  {selected.opacity != null && selected.opacity < 0.999 ? (
                    <button
                      type="button"
                      className="shrink-0 text-[10px] uppercase tracking-wide text-white/50 hover:text-white px-1.5 py-1 rounded border border-white/10"
                      onClick={() => patchSelected({ opacity: undefined })}
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
              </label>
              )}
              <label className="block text-xs text-white/60">
                <EditorTip content="Tints the mesh. Works with Glow — each change replaces the tint instead of stacking darker. Reset restores the original model color.">
                  <span className="cursor-help">Color</span>
                </EditorTip>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <input
                    type="color"
                    className="flex-1 h-8 bg-transparent"
                    value={selected.color ?? '#ffffff'}
                    onChange={(e) => patchSelected({ color: e.target.value })}
                  />
                  {selected.color ? (
                    <button
                      type="button"
                      className="shrink-0 text-[10px] uppercase tracking-wide text-white/50 hover:text-white px-1.5 py-1 rounded border border-white/10"
                      onClick={() => patchSelected({ color: undefined })}
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
                <span className="mt-1 flex items-center gap-1.5 text-[11px] text-white/70">
                  <input
                    type="checkbox"
                    checked={selected.flatColor === true}
                    onChange={(e) => patchSelected({ flatColor: e.target.checked ? true : undefined })}
                  />
                  <EditorTip content="Removes the model's texture so Color paints it as one solid colour. Off = Color tints the texture.">
                    <span className="cursor-help">Flat colour (no texture)</span>
                  </EditorTip>
                </span>
              </label>
              {/* ── Glow / Emissive Effects ───────────────────────────── */}
              {!isInvisibleMarkerKind(selected.kind) &&
                !isPlatformPlayerKind(selected.kind) &&
                selected.kind !== 'light' && (() => {
                  const glow = ensureEntityGlow(selected);
                  const isGlowOn = selected.glow?.enabled === true;
                  const GLOW_PRESETS = [
                    { label: 'Cyan', color: '#00f0ff' },
                    { label: 'Pink', color: '#ff007f' },
                    { label: 'Green', color: '#00ff66' },
                    { label: 'Gold', color: '#ffaa00' },
                    { label: 'Purple', color: '#b026ff' },
                    { label: 'White', color: '#ffffff' },
                    { label: 'Red', color: '#ff2244' },
                    { label: 'Blue', color: '#3b82f6' },
                  ];
                  return (
                    <div className="rounded-xl border border-cyan-500/25 bg-gradient-to-b from-cyan-950/20 to-black/40 p-3 space-y-3 shadow-lg backdrop-blur-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className={`w-4 h-4 transition-colors ${isGlowOn ? 'text-cyan-400 animate-pulse' : 'text-white/40'}`} />
                          <EditorTip content="Self-lit surface plus optional bloom and a point light. Turn off to restore the base Color. Does not stack darker when you re-pick a color.">
                            <span className="text-xs font-semibold text-white/90 cursor-help">Glow & Emissive</span>
                          </EditorTip>
                        </div>
                        <button
                          type="button"
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                            isGlowOn
                              ? 'bg-cyan-500 text-black shadow-[0_0_12px_rgba(6,182,212,0.6)]'
                              : 'bg-white/10 text-white/50 hover:bg-white/15'
                          }`}
                          onClick={() => {
                            patchSelected({
                              glow: {
                                ...glow,
                                enabled: !isGlowOn,
                              },
                            });
                          }}
                        >
                          {isGlowOn ? 'Active' : 'Disabled'}
                        </button>
                      </div>

                      {isGlowOn && (
                        <div className="space-y-3 pt-1">
                          {/* Color & Quick Presets */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-white/60">
                              <span>Glow Color</span>
                              <span className="font-mono text-[10px] text-cyan-300">{glow.color}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                className="w-8 h-8 rounded border border-white/20 bg-transparent cursor-pointer"
                                value={glow.color || '#00f0ff'}
                                onChange={(e) =>
                                  patchSelected({
                                    glow: { ...glow, color: e.target.value },
                                  })
                                }
                              />
                              <div className="flex-1 flex flex-wrap gap-1">
                                {GLOW_PRESETS.map((p) => (
                                  <button
                                    key={p.label}
                                    type="button"
                                    title={p.label}
                                    className="w-5 h-5 rounded-full border border-white/20 transition-transform hover:scale-110 active:scale-95 shadow-sm"
                                    style={{ backgroundColor: p.color }}
                                    onClick={() =>
                                      patchSelected({
                                        glow: { ...glow, color: p.color },
                                      })
                                    }
                                  />
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Surface brightness vs halo — two sliders, linear mapping */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-white/60">
                              <span>Brightness</span>
                              <span className="font-mono text-cyan-300">{(glow.intensity ?? 1).toFixed(2)}x</span>
                            </div>
                            <input
                              type="range"
                              min={0.1}
                              max={3}
                              step={0.05}
                              className="w-full accent-cyan-400"
                              value={glow.intensity ?? 1}
                              onChange={(e) =>
                                patchSelected({
                                  glow: { ...glow, intensity: Number(e.target.value) },
                                })
                              }
                            />
                            <p className="text-[10px] text-white/35">How bright the object surface is.</p>
                          </div>
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-white/60">
                              <span>Glow Intensity</span>
                              <span className="font-mono text-cyan-300">{(glow.bloom ?? 0.35).toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              className="w-full accent-cyan-400"
                              value={glow.bloom ?? 0.35}
                              onChange={(e) =>
                                patchSelected({
                                  glow: { ...glow, bloom: Number(e.target.value) },
                                })
                              }
                            />
                            <p className="text-[10px] text-white/35">Halo around the object. 0 = no bloom.</p>
                          </div>

                          {/* Animation / Pulse Mode */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] text-white/60">
                              Animation Effect
                              <select
                                className="mt-1 w-full rounded-md border border-white/15 bg-black/60 px-2 py-1 text-xs text-white capitalize focus:border-cyan-500 focus:outline-none"
                                value={glow.pulse || 'none'}
                                onChange={(e) =>
                                  patchSelected({
                                    glow: {
                                      ...glow,
                                      pulse: e.target.value as GlowPulseMode,
                                    },
                                  })
                                }
                              >
                                <option value="none">✨ Constant Glow (Static)</option>
                                <option value="breathe">🌊 Smooth Breathe (Sine)</option>
                                <option value="pulse">💓 Heartbeat Pulse</option>
                                <option value="flicker">⚡ Neon Flicker (Electric)</option>
                                <option value="flash">🚨 Warning Flash (Strobe)</option>
                              </select>
                            </label>
                          </div>

                          {/* Pulse Speed */}
                          {glow.pulse && glow.pulse !== 'none' && (
                            <div className="space-y-1 pl-2 border-l-2 border-cyan-500/30">
                              <div className="flex justify-between text-[11px] text-white/60">
                                <span>Pulse Speed</span>
                                <span className="font-mono text-cyan-300">{(glow.pulseSpeed ?? 1.0).toFixed(1)} Hz</span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={4.0}
                                step={0.1}
                                className="w-full accent-cyan-400"
                                value={glow.pulseSpeed ?? 1.0}
                                onChange={(e) =>
                                  patchSelected({
                                    glow: { ...glow, pulseSpeed: Number(e.target.value) },
                                  })
                                }
                              />
                            </div>
                          )}

                          {/* Cast Surrounding Point Light */}
                          <div className="pt-1 border-t border-white/10 space-y-2">
                            <label className="flex items-center justify-between text-[11px] text-white/70 cursor-pointer">
                              <span>Cast Surrounding Light</span>
                              <span className="text-[10px] text-white/40 font-normal ml-1">
                                (lights the floor / walls)
                              </span>
                              <input
                                type="checkbox"
                                className="rounded border-white/20 bg-black/40 text-cyan-500 focus:ring-0"
                                checked={glow.castLight === true}
                                onChange={(e) =>
                                  patchSelected({
                                    glow: { ...glow, castLight: e.target.checked },
                                  })
                                }
                              />
                            </label>
                            {glow.castLight && (
                              <div className="space-y-2 pl-2 border-l-2 border-cyan-500/30 pt-1">
                                <div className="space-y-1">
                                  <div className="flex justify-between text-[10px] text-white/50">
                                    <span>Light Radius</span>
                                    <span className="font-mono text-cyan-300">{glow.lightDistance ?? 6}m</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={1}
                                    max={20}
                                    step={0.5}
                                    className="w-full accent-cyan-400"
                                    value={glow.lightDistance ?? 6}
                                    onChange={(e) =>
                                      patchSelected({
                                        glow: { ...glow, lightDistance: Number(e.target.value) },
                                      })
                                    }
                                  />
                                </div>
                                <div className="space-y-1">
                                  <div className="flex justify-between text-[10px] text-white/50">
                                    <span>Light Brightness</span>
                                    <span className="font-mono text-cyan-300">{(glow.lightIntensity ?? 1.0).toFixed(1)}</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0.1}
                                    max={4.0}
                                    step={0.1}
                                    className="w-full accent-cyan-400"
                                    value={glow.lightIntensity ?? 1.0}
                                    onChange={(e) =>
                                      patchSelected({
                                        glow: { ...glow, lightIntensity: Number(e.target.value) },
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              {!isInvisibleMarkerKind(selected.kind) && !isPlatformPlayerKind(selected.kind) && selected.kind !== 'light' && (
                <ObjectInkControls key={selected.id} ink={selected.ink} onChange={(ink) => patchSelected({ ink })} />
              )}
              {!isInvisibleMarkerKind(selected.kind) &&
                !isPlatformPlayerKind(selected.kind) &&
                selected.kind !== 'light' && (
              <div className="space-y-1.5">
                <p className="text-[10px] tracking-widest text-white/50 uppercase">Texture</p>
                <input
                  ref={propTexFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    void (async () => {
                      try {
                        const url = await persistEditorImageFile(f, 'misc');
                        saveCustomTexture(f.name, url);
                        setCustomTextures(listCustomTextures());
                        patchSelected({ textureUrl: url });
                        toast({ title: 'Texture applied to object' });
                      } catch (err) {
                        toast({
                          title: 'Texture upload failed',
                          description: err instanceof Error ? err.message : 'Link live game, then try again.',
                          variant: 'destructive',
                        });
                      }
                    })();
                  }}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => propTexFileRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5 mr-1" />
                  Upload / replace texture
                </Button>
                {selected.textureUrl && (
                  <div className="flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selected.textureUrl}
                      alt="Object texture"
                      className="w-10 h-10 rounded object-cover border border-white/15"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="flex-1 text-xs text-white/70"
                      onClick={() => patchSelected({ textureUrl: undefined })}
                    >
                      Clear texture
                    </Button>
                  </div>
                )}
                {(selected.textureUrl ||
                  paintTextureUrl ||
                  env.defaultTextureUrl) && (
                  <TextureAtlasPicker
                    imageUrl={
                      selected.textureUrl ||
                      paintTextureUrl ||
                      env.defaultTextureUrl ||
                      BUILTIN_TEXTURES[0].url
                    }
                    repeat={selected.textureRepeat}
                    offset={selected.textureOffset}
                    onChange={(uv) =>
                      patchSelected({
                        textureUrl:
                          selected.textureUrl ||
                          paintTextureUrl ||
                          env.defaultTextureUrl ||
                          undefined,
                        textureRepeat: uv.repeat,
                        textureOffset: uv.offset,
                      })
                    }
                  />
                )}
                <label className="block text-[10px] text-white/55">
                  Texture scale — world units / tile (
                  {(selected.textureWorldScale ?? paintWorldScale).toFixed(2)})
                  <input
                    type="range"
                    min={0.25}
                    max={16}
                    step={0.25}
                    className="w-full"
                    value={selected.textureWorldScale ?? paintWorldScale}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      const size = entityWorldSize(selected.collisionSize, selected.scale);
                      const repeat = worldScaleToUvRepeat(size, n);
                      setPaintWorldScale(n);
                      setPaintRepeat(repeat);
                      patchSelected({
                        textureWorldScale: n,
                        textureRepeat: repeat,
                      });
                    }}
                  />
                </label>
                <p className="text-[9px] text-white/40 leading-snug">
                  Shared world scale — looks the same on any block size. Also sets the paint brush
                  default.
                </p>
                <label className="block text-[10px] text-white/55">
                  Texture rotate ({(((selected.textureRotation ?? 0) * 180) / Math.PI).toFixed(0)}°)
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    className="w-full"
                    value={((selected.textureRotation ?? 0) * 180) / Math.PI}
                    onChange={(e) =>
                      patchSelected({
                        textureRotation: (Number(e.target.value) * Math.PI) / 180,
                      })
                    }
                  />
                </label>
                <p className="text-[10px] text-white/40">
                  Drag a region on the atlas above, or use the Textures tab paint brush.
                </p>
              </div>
              )}
              <label className="block text-xs text-white/60">
                Layer
                <select
                  className="mt-0.5 w-full bg-black/40 border border-white/10 rounded px-2 py-1"
                  value={selected.layerId}
                  onChange={(e) => patchSelected({ layerId: e.target.value })}
                >
                  {doc.layers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="border-t border-white/10 pt-2 mt-1 sticky bottom-0 bg-black/90 -mx-1 px-1 pb-1">
                <Button
                  size="sm"
                  variant="destructive"
                  className="w-full min-h-11 text-sm font-bold"
                  onClick={() => {
                    apiRef.current?.deleteSelected();
                    setPropsOpen(false);
                  }}
                >
                  <Trash2 className="w-4 h-4 mr-1.5" />
                  Delete
                </Button>
              </div>
            </div>
          )}
          </div>

        </div>
      </div>
      {playTestRolePrompt && (
        <MapEditorPlayTestRolePrompt
          gameMode={gameMode}
          onCancel={() => setPlayTestRolePrompt(false)}
          onPick={(role) => {
            setPlayTestRole(role);
            setPlayTestRolePrompt(false);
            if (playTestPromptTarget === 'live') void startPlayLive();
            else void startPlay();
          }}
        />
      )}
      {uploadOpen && (
        <MapEditorPrefabUploadDialog
          name={uploadForm.name}
          category={uploadForm.category}
          categories={libraryCategories}
          busy={uploadBusy}
          canSubmit={Boolean(uploadForm.file && uploadForm.name.trim() && uploadForm.category.trim())}
          onFile={(file) => setUploadForm((f) => ({ ...f, file }))}
          onName={(name) => setUploadForm((f) => ({ ...f, name }))}
          onCategory={(category) => setUploadForm((f) => ({ ...f, category }))}
          onCancel={() => setUploadOpen(false)}
          onSubmit={async () => {
            if (!uploadForm.file) return;
            setUploadBusy(true);
            try {
              const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(uploadForm.file!);
              });
              await adminUploadPrefabModel({
                name: uploadForm.name,
                category: uploadForm.category,
                modelDataUrl: dataUrl,
                originalFilename: uploadForm.file.name,
              });
              toast({ title: 'Prefab uploaded' });
              setUploadForm({ name: '', category: '', file: null });
              setUploadOpen(false);
              reloadPrefabLibrary();
            } catch (err) {
              toast({
                title: err instanceof Error ? err.message : 'Upload failed',
                variant: 'destructive',
              });
            } finally {
              setUploadBusy(false);
            }
          }}
        />
      )}
      {playTest && !playTpsOverride && (
        <div className="fixed inset-0 z-[10050]">
          <PlayTestEngine
            doc={playDoc}
            onClose={exitPlayTest}
            playTestRole={playTestRole}
            mode={gameMode}
            local
          />
        </div>
      )}
      {/* Trying unsaved 3rd-view camera settings needs the camera preview. */}
      {playTest && playTpsOverride && (
        <div className="fixed inset-0 z-[10050]">
          <MapPlayPreview
            doc={playDoc}
            mapId={mapId}
            tpsViewOverride={playTpsOverride}
            onClose={exitPlayTest}
            playTestRole={playTestRole}
          />
        </div>
      )}
      {playTestLive && (
        <div className="fixed inset-0 z-[10050]">
          <PlayTestEngine
            doc={playDoc}
            onClose={exitPlayTestLive}
            playTestRole={playTestRole}
            mode={gameMode}
          />
        </div>
      )}
    </MenuSfxRoot>
    </TooltipProvider>
  );

  if (variant === 'engine') return editorShell;
  return createPortal(editorShell, document.body);
}

export default MapEditor;
